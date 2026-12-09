import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@generated/prisma/client.js';
import { DomainError, type DomainErrorKind } from '@shared/domain/domain-error.js';
import { ErrorCode } from '@shared/errors/error-codes.js';
import { RequestContext } from '../context/request-context.js';
import { reportError } from '../observability/tracing.js';
import type { ApiErrorPayload, ApiResponse } from './api-response.js';

const STATUS_BY_KIND: Record<DomainErrorKind, number> = {
  validation: HttpStatus.UNPROCESSABLE_ENTITY,
  unauthorized: HttpStatus.UNAUTHORIZED,
  forbidden: HttpStatus.FORBIDDEN,
  not_found: HttpStatus.NOT_FOUND,
  conflict: HttpStatus.CONFLICT,
  precondition_required: HttpStatus.PRECONDITION_REQUIRED,
  locked: HttpStatus.LOCKED,
  unavailable: HttpStatus.SERVICE_UNAVAILABLE,
};

const CODE_BY_STATUS: Partial<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.BAD_REQUEST,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.UNAUTHORIZED,
  [HttpStatus.FORBIDDEN]: ErrorCode.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND,
  [HttpStatus.METHOD_NOT_ALLOWED]: ErrorCode.METHOD_NOT_ALLOWED,
  [HttpStatus.CONFLICT]: ErrorCode.CONFLICT,
  [HttpStatus.PAYLOAD_TOO_LARGE]: ErrorCode.PAYLOAD_TOO_LARGE,
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: ErrorCode.UNSUPPORTED_MEDIA_TYPE,
  [HttpStatus.UNPROCESSABLE_ENTITY]: ErrorCode.VALIDATION_FAILED,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.RATE_LIMITED,
  [HttpStatus.SERVICE_UNAVAILABLE]: ErrorCode.SERVICE_UNAVAILABLE,
};

interface MappedError {
  status: number;
  error: ApiErrorPayload;
}

/**
 * Turns every exception into the standard error envelope
 * `{ success: false, error: { code, message, details?, requestId } }`.
 *
 * - DomainError        → status from its kind, its own code/message/details
 * - HttpException      → its status, a generic code for that status
 * - Prisma P2002/P2025 → 409 / 404 (safety net; repositories should map these)
 * - anything else      → 500 INTERNAL_ERROR, logged, message never leaked
 */
@Catch()
@Injectable()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly requestContext: RequestContext,
  ) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') throw exception;

    const { status, error } = mapException(exception);
    if (status >= 500) {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
      reportError(exception, { requestId: this.requestContext.requestId });
    }

    const body: ApiResponse<never> = {
      success: false,
      error: { ...error, requestId: this.requestContext.requestId },
    };
    const { httpAdapter } = this.adapterHost;
    httpAdapter.reply(host.switchToHttp().getResponse(), body, status);
  }
}

export function mapException(exception: unknown): MappedError {
  if (exception instanceof DomainError) {
    return {
      status: STATUS_BY_KIND[exception.kind],
      error: {
        code: exception.code,
        message: exception.message,
        ...(exception.details === undefined ? {} : { details: exception.details }),
      },
    };
  }

  if (exception instanceof ThrottlerException) {
    return {
      status: HttpStatus.TOO_MANY_REQUESTS,
      error: { code: ErrorCode.RATE_LIMITED, message: 'Too many requests. Try again later.' },
    };
  }

  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    return {
      status,
      error: {
        code: codeForHttpException(exception, status),
        message: status >= 500 ? 'Internal server error' : messageOf(exception),
      },
    };
  }

  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    if (exception.code === 'P2002') {
      return {
        status: HttpStatus.CONFLICT,
        error: { code: ErrorCode.CONFLICT, message: 'The resource already exists.' },
      };
    }
    if (exception.code === 'P2025') {
      return {
        status: HttpStatus.NOT_FOUND,
        error: { code: ErrorCode.NOT_FOUND, message: 'The resource was not found.' },
      };
    }
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    error: { code: ErrorCode.INTERNAL_ERROR, message: 'Internal server error' },
  };
}

function codeForHttpException(exception: HttpException, status: number): string {
  // Unmatched routes come from the router, not from a controller.
  if (status === 404 && /^Cannot [A-Z]+ /.test(exception.message)) {
    return ErrorCode.ROUTE_NOT_FOUND;
  }
  return (
    CODE_BY_STATUS[status] ?? (status >= 500 ? ErrorCode.INTERNAL_ERROR : ErrorCode.BAD_REQUEST)
  );
}

function messageOf(exception: HttpException): string {
  const response = exception.getResponse();
  if (typeof response === 'string') return response;
  if (response && typeof response === 'object' && 'message' in response) {
    const { message } = response;
    if (Array.isArray(message)) return message.map(String).join('; ');
    if (typeof message === 'string') return message;
  }
  return exception.message;
}
