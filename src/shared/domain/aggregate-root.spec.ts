import { AggregateRoot } from './aggregate-root.js';
import { createDomainEvent } from './domain-event.js';

class Counter extends AggregateRoot {
  private constructor(
    id: string,
    public value: number,
    version: number,
  ) {
    super(id, version);
  }

  static start(id: string): Counter {
    const counter = new Counter(id, 0, 0);
    counter.recordEvent(createDomainEvent('test.counter-started', id, { value: 0 }));
    return counter;
  }

  static restore(id: string, value: number, version: number): Counter {
    return new Counter(id, value, version);
  }

  increment(): void {
    this.value += 1;
    this.recordEvent(createDomainEvent('test.counter-incremented', this.id, { value: this.value }));
  }
}

describe('AggregateRoot', () => {
  it('records events and drains them exactly once', () => {
    const counter = Counter.start('c-1');
    counter.increment();

    expect(counter.domainEvents.map((e) => e.type)).toEqual([
      'test.counter-started',
      'test.counter-incremented',
    ]);

    const events = counter.pullEvents();
    expect(events).toHaveLength(2);
    expect(events[1]).toMatchObject({ aggregateId: 'c-1', payload: { value: 1 } });
    expect(counter.pullEvents()).toEqual([]);
  });

  it('gives every event a unique id', () => {
    const counter = Counter.start('c-1');
    counter.increment();
    const [a, b] = counter.pullEvents();
    expect(a?.eventId).not.toEqual(b?.eventId);
  });

  it('tracks the persisted version', () => {
    const counter = Counter.restore('c-1', 5, 3);
    expect(counter.version).toBe(3);
    counter.markPersisted(4);
    expect(counter.version).toBe(4);
  });

  it('compares entities by identity', () => {
    expect(Counter.restore('c-1', 1, 1).equals(Counter.restore('c-1', 9, 9))).toBe(true);
    expect(Counter.restore('c-1', 1, 1).equals(Counter.restore('c-2', 1, 1))).toBe(false);
    expect(Counter.restore('c-1', 1, 1).equals(null)).toBe(false);
  });
});
