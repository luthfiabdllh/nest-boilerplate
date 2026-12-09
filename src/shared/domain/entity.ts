/**
 * Base class for domain entities: identity-based equality.
 * Entities are plain TypeScript — no Nest, no Prisma.
 */
export abstract class Entity<TId extends string = string> {
  protected constructor(public readonly id: TId) {}

  equals(other: Entity<TId> | null | undefined): boolean {
    if (!other) return false;
    if (other === this) return true;
    return other.constructor === this.constructor && other.id === this.id;
  }
}
