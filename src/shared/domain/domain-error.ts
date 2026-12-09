import { ErrorCode } from '../errors/error-codes.js';

/**
 * What kind of failure a domain error is. The HTTP layer maps kinds to status
 * codes, so the domain never knows about HTTP.
 */
export type DomainErrorKind =
  | 'validation' // 422
  | 'unauthorized' // 401
  | 'forbidden' // 403
  | 'not_found' // 404
  | 'conflict' // 409
  | 'precondition_required' // 428
  | 'locked' // 423
  | 'unavailable'; // 503

/**
 * Expected business failure (as opposed to a bug). Throw it from entities,
 * handlers and repositories; the global exception filter turns it into the
 * standard error envelope.
 */
export class DomainError extends Error {
  constructor(
    public readonly kind: DomainErrorKind,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class NotFoundError extends DomainError {
  constructor(entity: string, id?: string, code: string = ErrorCode.NOT_FOUND) {
    super('not_found', code, id ? `${entity} ${id} not found` : `${entity} not found`);
  }
}

/** The aggregate was changed by someone else since it was read. */
export class ConcurrencyError extends DomainError {
  constructor(entity: string, id: string) {
    super(
      'conflict',
      ErrorCode.CONCURRENCY_CONFLICT,
      `${entity} ${id} was modified by another request. Reload it and try again.`,
    );
  }
}

/** An update was sent without the `version` it was based on. */
export class VersionRequiredError extends DomainError {
  constructor() {
    super(
      'precondition_required',
      ErrorCode.VERSION_REQUIRED,
      'The current `version` of the resource is required for this update.',
    );
  }
}
