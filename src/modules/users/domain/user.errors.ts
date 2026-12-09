import { DomainError } from '@shared/domain/domain-error.js';
import { ErrorCode } from '@shared/errors/error-codes.js';

export class UserNotFoundError extends DomainError {
  constructor(userId: string) {
    super('not_found', ErrorCode.USER_NOT_FOUND, `User ${userId} not found`);
  }
}

export class UserEmailTakenError extends DomainError {
  constructor() {
    super('conflict', ErrorCode.USER_EMAIL_TAKEN, 'A user with this email already exists.');
  }
}

export class CannotModifySelfError extends DomainError {
  constructor(action: string) {
    super('forbidden', ErrorCode.USER_CANNOT_MODIFY_SELF, `You cannot ${action} your own account.`);
  }
}

export class UserDeletedError extends DomainError {
  constructor(userId: string) {
    super('conflict', ErrorCode.USER_DELETED, `User ${userId} has been deleted.`);
  }
}

export class InvalidUserNameError extends DomainError {
  constructor() {
    super('validation', ErrorCode.VALIDATION_FAILED, 'Name must be between 2 and 100 characters.');
  }
}

export class InvitationNotFoundError extends DomainError {
  constructor(invitationId: string) {
    super('not_found', ErrorCode.INVITATION_NOT_FOUND, `Invitation ${invitationId} not found`);
  }
}

/** Unknown, expired, revoked or used — deliberately indistinguishable to the caller. */
export class InvalidInvitationError extends DomainError {
  constructor() {
    super('not_found', ErrorCode.INVITATION_INVALID, 'This invitation is invalid or has expired.');
  }
}
