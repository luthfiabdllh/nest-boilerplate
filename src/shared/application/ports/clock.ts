/**
 * Source of the current time. Inject it instead of calling `new Date()` in
 * handlers that make time-based decisions (expiry, lockout), so tests can
 * control time.
 */
export interface Clock {
  now(): Date;
}

export const CLOCK = Symbol('Clock');

export const systemClock: Clock = { now: () => new Date() };
