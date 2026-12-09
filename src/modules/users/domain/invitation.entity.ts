import {
  type InvitationAcceptedPayload,
  type InvitationCreatedPayload,
  type InvitationRevokedPayload,
  UserEvents,
} from '@shared/contracts/users/users.events.js';
import { AggregateRoot } from '@shared/domain/aggregate-root.js';
import { createDomainEvent } from '@shared/domain/domain-event.js';
import type { Role } from '@shared/rbac/rbac.js';
import { newId } from '@shared/utils/id.js';
import { generateSecureToken, hashToken } from '@shared/utils/secure-token.js';
import { InvalidInvitationError } from './user.errors.js';
import { normalizeEmail } from './user.entity.js';

export interface InvitationProps {
  email: string;
  role: Role;
  tokenHash: string;
  invitedBy: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  userId: string | null;
  createdAt: Date;
}

/**
 * Invitation to join with a given role. Only the token's hash is stored; the
 * raw token travels once, in the `invitation-created` event, to the email.
 */
export class Invitation extends AggregateRoot {
  private constructor(
    id: string,
    private props: InvitationProps,
    version: number,
  ) {
    super(id, version);
  }

  static issue(
    input: { email: string; role: Role; invitedBy: string | null; ttlHours: number },
    now: Date = new Date(),
  ): { invitation: Invitation; token: string } {
    const token = generateSecureToken();
    const invitation = new Invitation(
      newId(),
      {
        email: normalizeEmail(input.email),
        role: input.role,
        tokenHash: hashToken(token),
        invitedBy: input.invitedBy,
        expiresAt: new Date(now.getTime() + input.ttlHours * 3_600_000),
        acceptedAt: null,
        revokedAt: null,
        userId: null,
        createdAt: now,
      },
      0,
    );
    invitation.recordEvent(
      createDomainEvent<InvitationCreatedPayload>(UserEvents.invitationCreated, invitation.id, {
        invitationId: invitation.id,
        email: invitation.email,
        role: invitation.role,
        invitedBy: input.invitedBy,
        expiresAt: invitation.expiresAt.toISOString(),
        token,
      }),
    );
    return { invitation, token };
  }

  static restore(id: string, props: InvitationProps, version: number): Invitation {
    return new Invitation(id, { ...props }, version);
  }

  get email(): string {
    return this.props.email;
  }
  get role(): Role {
    return this.props.role;
  }
  get tokenHash(): string {
    return this.props.tokenHash;
  }
  get invitedBy(): string | null {
    return this.props.invitedBy;
  }
  get expiresAt(): Date {
    return this.props.expiresAt;
  }
  get acceptedAt(): Date | null {
    return this.props.acceptedAt;
  }
  get revokedAt(): Date | null {
    return this.props.revokedAt;
  }
  get userId(): string | null {
    return this.props.userId;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }

  isPending(now: Date = new Date()): boolean {
    return (
      this.props.acceptedAt === null && this.props.revokedAt === null && now < this.props.expiresAt
    );
  }

  accept(userId: string, now: Date = new Date()): void {
    if (!this.isPending(now)) throw new InvalidInvitationError();
    this.props = { ...this.props, acceptedAt: now, userId };
    this.recordEvent(
      createDomainEvent<InvitationAcceptedPayload>(UserEvents.invitationAccepted, this.id, {
        invitationId: this.id,
        email: this.email,
        userId,
      }),
    );
  }

  /** Idempotent: revoking a closed invitation does nothing. */
  revoke(now: Date = new Date()): void {
    if (this.props.acceptedAt !== null || this.props.revokedAt !== null) return;
    this.props = { ...this.props, revokedAt: now };
    this.recordEvent(
      createDomainEvent<InvitationRevokedPayload>(UserEvents.invitationRevoked, this.id, {
        invitationId: this.id,
        email: this.email,
      }),
    );
  }
}
