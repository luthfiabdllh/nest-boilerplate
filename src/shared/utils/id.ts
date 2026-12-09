import { v7 as uuidv7, validate, version } from 'uuid';

/**
 * Generates a new UUID v7 (time-ordered, index-friendly).
 * Entities get their id in the domain, before they are persisted.
 */
export function newId(): string {
  return uuidv7();
}

export function isUuidV7(value: string): boolean {
  return validate(value) && version(value) === 7;
}
