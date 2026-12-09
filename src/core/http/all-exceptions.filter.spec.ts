import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@generated/prisma/client.js';
import {
  ConcurrencyError,
  DomainError,
  NotFoundError,
  VersionRequiredError,
} from '@shared/domain/domain-error.js';
import { mapException } from './all-exceptions.filter.js';
import { RequestValidationError } from './validation.js';

describe('mapException', () => {
  it('maps domain errors by kind', () => {
    expect(mapException(new NotFoundError('User', 'u-1'))).toEqual({
      status: 404,
      error: { code: 'NOT_FOUND', message: 'User u-1 not found' },
    });
    expect(mapException(new ConcurrencyError('User', 'u-1')).status).toBe(409);
    expect(mapException(new VersionRequiredError())).toMatchObject({
      status: 428,
      error: { code: 'VERSION_REQUIRED' },
    });
    expect(mapException(new DomainError('locked', 'AUTH_ACCOUNT_LOCKED', 'Locked')).status).toBe(
      423,
    );
  });

  it('keeps validation details', () => {
    const mapped = mapException(
      new RequestValidationError([{ path: 'email', message: 'Invalid' }]),
    );
    expect(mapped).toEqual({
      status: 422,
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Validation failed',
        details: [{ path: 'email', message: 'Invalid' }],
      },
    });
  });

  it('maps HTTP exceptions to generic codes', () => {
    expect(mapException(new BadRequestException('Nope'))).toEqual({
      status: 400,
      error: { code: 'BAD_REQUEST', message: 'Nope' },
    });
    expect(mapException(new NotFoundException('Cannot GET /v1/x')).error.code).toBe(
      'ROUTE_NOT_FOUND',
    );
    expect(mapException(new NotFoundException('Thing missing')).error.code).toBe('NOT_FOUND');
    expect(mapException(new ThrottlerException()).error.code).toBe('RATE_LIMITED');
  });

  it('never leaks messages of 5xx errors', () => {
    expect(
      mapException(new ServiceUnavailableException('db password is hunter2')).error.message,
    ).toBe('Internal server error');
    expect(mapException(new Error('secret stack detail'))).toEqual({
      status: 500,
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
  });

  it('maps Prisma unique and not-found errors', () => {
    const known = (code: string) =>
      new Prisma.PrismaClientKnownRequestError('x', { code, clientVersion: '7' });
    expect(mapException(known('P2002')).status).toBe(409);
    expect(mapException(known('P2025')).status).toBe(404);
    expect(mapException(known('P1001')).status).toBe(500);
  });
});
