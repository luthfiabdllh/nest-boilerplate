import { DomainError } from '@shared/domain/domain-error.js';
import { ErrorCode } from '@shared/errors/error-codes.js';

export class LeadNotFoundError extends DomainError {
  constructor(id: string) {
    super('not_found', ErrorCode.LEAD_NOT_FOUND, `Lead ${id} not found`);
  }
}

export class LeadDeletedError extends DomainError {
  constructor(id: string) {
    super('conflict', ErrorCode.CONFLICT, `Lead ${id} has been deleted.`);
  }
}

/** `POST /v1/leads` without a valid `X-Api-Key` (or with no key configured). */
export class InvalidApiKeyError extends DomainError {
  constructor() {
    super('unauthorized', ErrorCode.API_KEY_INVALID, 'Missing or invalid API key.');
  }
}
