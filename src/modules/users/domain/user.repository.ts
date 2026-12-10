import type { Invitation } from './invitation.entity.js';
import type { User } from './user.entity.js';

/**
 * Write-side persistence ports. Implementations never return soft-deleted
 * users, persist with optimistic locking (`version`) and publish the
 * aggregate's pending events in the same transaction.
 */
export interface UserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  /** Insert (version 0) or update; throws ConcurrencyError when the version is stale. */
  save(user: User): Promise<void>;
  /**
   * Hard-deletes up to `limit` users soft-deleted before `cutoff` and publishes
   * `users.user-purged` for each. Returns their ids.
   */
  purgeDeletedBefore(cutoff: Date, limit: number): Promise<string[]>;
}

export const USER_REPOSITORY = Symbol('UserRepository');

export interface InvitationRepository {
  findById(id: string): Promise<Invitation | null>;
  findByTokenHash(tokenHash: string): Promise<Invitation | null>;
  /** The open (not accepted, not revoked) invitation for this email, if any — expired included. */
  findOpenByEmail(email: string): Promise<Invitation | null>;
  save(invitation: Invitation): Promise<void>;
  /** Hard-deletes invitations accepted, revoked or expired before `cutoff`. Returns the count. */
  purgeClosedBefore(cutoff: Date): Promise<number>;
}

export const INVITATION_REPOSITORY = Symbol('InvitationRepository');
