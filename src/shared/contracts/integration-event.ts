/**
 * What an outbox consumer receives: a domain event serialized as plain JSON,
 * plus who/where caused it. This is the wire format between modules (and,
 * after an extraction, between services) — keep it backwards compatible:
 * add fields, never rename or remove them.
 */
export interface IntegrationEvent<TPayload extends object = object> {
  eventId: string;
  /** Outbox topic, `<module>.<event>` (e.g. `users.user-created`). */
  type: string;
  aggregateId: string;
  /** ISO-8601 timestamp. */
  occurredAt: string;
  payload: TPayload;
  metadata: IntegrationEventMetadata;
}

export interface IntegrationEventMetadata {
  /** User who triggered the change, when it came from an authenticated request. */
  actorId?: string;
  requestId?: string;
  ip?: string;
  userAgent?: string;
}
