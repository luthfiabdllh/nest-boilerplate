import { newId } from '../utils/id.js';

/**
 * Something that happened in the domain, recorded by an aggregate and
 * published through the transactional outbox after the transaction commits.
 *
 * `type` is the outbox topic: `<module>.<event>` in kebab-case
 * (e.g. `users.user-registered`). Keep payloads plain, serializable data —
 * other modules (and, after an extraction, other services) consume them.
 */
export interface DomainEvent<TPayload extends object = object> {
  readonly eventId: string;
  readonly type: string;
  readonly aggregateId: string;
  readonly occurredAt: Date;
  readonly payload: TPayload;
}

export function createDomainEvent<TPayload extends object>(
  type: string,
  aggregateId: string,
  payload: TPayload,
  occurredAt: Date = new Date(),
): DomainEvent<TPayload> {
  return { eventId: newId(), type, aggregateId, occurredAt, payload };
}
