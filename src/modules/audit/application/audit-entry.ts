import type { IntegrationEvent } from '@shared/contracts/integration-event.js';
import { AuthEvents } from '@shared/contracts/auth/auth.events.js';
import { LeadEvents } from '@shared/contracts/leads/leads.events.js';
import { UserEvents } from '@shared/contracts/users/users.events.js';

/** One row of the audit trail. */
export interface AuditEntry {
  /** The event id: recording the same event twice is impossible. */
  id: string;
  occurredAt: Date;
  /** The event type, e.g. `users.user-role-changed`. */
  action: string;
  entityType: string;
  entityId: string | null;
  actorId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

/**
 * Topics recorded in the audit trail and the entity each one is about.
 * Add a module's events here to audit them.
 */
export const AUDITED_TOPICS: Record<string, string> = {
  [UserEvents.created]: 'user',
  [UserEvents.profileUpdated]: 'user',
  [UserEvents.roleChanged]: 'user',
  [UserEvents.statusChanged]: 'user',
  [UserEvents.deleted]: 'user',
  [UserEvents.purged]: 'user',
  [LeadEvents.created]: 'lead',
  [LeadEvents.statusChanged]: 'lead',
  [LeadEvents.deleted]: 'lead',
  [UserEvents.invitationCreated]: 'invitation',
  [UserEvents.invitationRevoked]: 'invitation',
  [UserEvents.invitationAccepted]: 'invitation',
  [AuthEvents.loginSucceeded]: 'user',
  [AuthEvents.loginFailed]: 'user',
  [AuthEvents.accountLocked]: 'user',
  [AuthEvents.passwordChanged]: 'user',
  [AuthEvents.passwordResetRequested]: 'user',
  [AuthEvents.emailVerified]: 'user',
  [AuthEvents.sessionsRevoked]: 'user',
  [AuthEvents.refreshTokenReused]: 'user',
  [AuthEvents.mfaEnabled]: 'user',
  [AuthEvents.mfaDisabled]: 'user',
  [AuthEvents.mfaVerificationFailed]: 'user',
  [AuthEvents.mfaRecoveryCodeUsed]: 'user',
  [AuthEvents.oauthLinked]: 'user',
  [AuthEvents.oauthUnlinked]: 'user',
};

/** Payload keys never copied into the audit trail. */
const SECRET_KEY = /token|password|secret|code/i;

export function toAuditEntry(event: IntegrationEvent): AuditEntry {
  return {
    id: event.eventId,
    occurredAt: new Date(event.occurredAt),
    action: event.type,
    entityType: AUDITED_TOPICS[event.type] ?? event.type.split('.')[0] ?? 'unknown',
    entityId: event.aggregateId,
    actorId: event.metadata.actorId ?? null,
    metadata: redact(event.payload),
    ip: event.metadata.ip ?? null,
    userAgent: event.metadata.userAgent ?? null,
    requestId: event.metadata.requestId ?? null,
  };
}

function redact(payload: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(payload).filter(([key]) => !SECRET_KEY.test(key)));
}
