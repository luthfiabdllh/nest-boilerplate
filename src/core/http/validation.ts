import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { StandardSchemaV1 } from '@standard-schema/spec';
import { DomainError } from '@shared/domain/domain-error.js';
import { ErrorCode } from '@shared/errors/error-codes.js';

export interface ValidationIssue {
  path: string;
  message: string;
}

/** Request validation failed: 422 with one entry per invalid field. */
export class RequestValidationError extends DomainError {
  constructor(issues: ValidationIssue[]) {
    super('validation', ErrorCode.VALIDATION_FAILED, 'Validation failed', issues);
  }
}

export function toValidationIssues(issues: readonly StandardSchemaV1.Issue[]): ValidationIssue[] {
  return issues.map((issue) => ({
    path: (issue.path ?? [])
      .map((segment) => (typeof segment === 'object' ? segment.key : segment))
      .map(String)
      .join('.'),
    message: issue.message,
  }));
}

/**
 * Global pipe: validates every parameter declared with a schema, e.g.
 * `@Body({ schema: createUserSchema })`, `@Query({ schema })`,
 * `@Param('id', { schema })`. Parameters without a schema pass through.
 */
export function createValidationPipe(): StandardSchemaValidationPipe {
  return new StandardSchemaValidationPipe({
    exceptionFactory: (issues) => new RequestValidationError(toValidationIssues(issues)),
  });
}
