import type { DomainEvent } from './domain-event.js';
import { Entity } from './entity.js';

/**
 * Consistency boundary that records domain events and carries a `version`
 * for optimistic locking.
 *
 * - `version` is the value loaded from the database; repositories update with
 *   `WHERE version = :version` and increment it.
 * - Events are drained with `pullEvents()` by the repository on save and
 *   written to the outbox in the same transaction.
 */
export abstract class AggregateRoot<TId extends string = string> extends Entity<TId> {
  private pendingEvents: DomainEvent[] = [];

  protected constructor(
    id: TId,
    private currentVersion = 0,
  ) {
    super(id);
  }

  get version(): number {
    return this.currentVersion;
  }

  /** Called by repositories after a successful write. */
  markPersisted(version: number): void {
    this.currentVersion = version;
  }

  protected recordEvent(event: DomainEvent): void {
    this.pendingEvents.push(event);
  }

  get domainEvents(): readonly DomainEvent[] {
    return this.pendingEvents;
  }

  pullEvents(): DomainEvent[] {
    const events = this.pendingEvents;
    this.pendingEvents = [];
    return events;
  }
}
