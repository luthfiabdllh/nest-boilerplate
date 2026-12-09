import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map, type Observable } from 'rxjs';
import { CursorPage, Paginated } from '@shared/application/pagination.js';
import type { ApiResponse } from './api-response.js';
import { RawResponse } from './raw-response.decorator.js';

/**
 * Wraps every successful HTTP response in `{ success: true, data, meta? }`.
 * `Paginated` / `CursorPage` results become `data: items` + `meta`.
 */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const raw = this.reflector.getAllAndOverride(RawResponse, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (context.getType() !== 'http' || raw) return next.handle();

    return next.handle().pipe(map((result: unknown) => toEnvelope(result)));
  }
}

export function toEnvelope(result: unknown): ApiResponse {
  if (result instanceof Paginated || result instanceof CursorPage) {
    return { success: true, data: result.items, meta: result.meta };
  }
  return { success: true, data: result ?? null };
}
