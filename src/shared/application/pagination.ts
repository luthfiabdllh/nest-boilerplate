import * as z from 'zod';

// ─── Offset pagination (default for list endpoints) ─────────────────────────

export const MAX_PAGE_SIZE = 100;

export const offsetPaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(10),
});

export type OffsetPagination = z.infer<typeof offsetPaginationSchema>;

export const sortOrderSchema = z.enum(['asc', 'desc']).default('desc');

/** Same shape as `PaginationMeta` in next-boilerplate `src/lib/api-response.ts`. */
export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/**
 * A page of results. Returned by query handlers; the envelope interceptor
 * turns it into `{ success, data: items, meta }`.
 */
export class Paginated<T> {
  constructor(
    public readonly items: T[],
    public readonly meta: PaginationMeta,
  ) {}

  static of<T>(items: T[], total: number, { page, limit }: OffsetPagination): Paginated<T> {
    return new Paginated(items, {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    });
  }

  map<U>(fn: (item: T) => U): Paginated<U> {
    return new Paginated(this.items.map(fn), this.meta);
  }
}

export function toSkipTake({ page, limit }: OffsetPagination): { skip: number; take: number } {
  return { skip: (page - 1) * limit, take: limit };
}

// ─── Cursor pagination (feeds, large/append-only tables such as audit logs) ──

export const cursorPaginationSchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(20),
});

export type CursorPagination = z.infer<typeof cursorPaginationSchema>;

export interface CursorMeta {
  limit: number;
  nextCursor: string | null;
}

/** A slice of results; the envelope interceptor returns `{ data: items, meta }`. */
export class CursorPage<T> {
  constructor(
    public readonly items: T[],
    public readonly meta: CursorMeta,
  ) {}

  /**
   * Build a page from `limit + 1` fetched rows: the extra row only signals that
   * more data exists, and `cursorOf` derives the opaque cursor from the last
   * returned row.
   */
  static fromOverfetch<T>(
    rows: T[],
    limit: number,
    cursorOf: (row: T) => Record<string, string | number>,
  ): CursorPage<T> {
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);
    return new CursorPage(items, {
      limit,
      nextCursor: hasMore && last ? encodeCursor(cursorOf(last)) : null,
    });
  }
}

export function encodeCursor(value: Record<string, string | number>): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');
}

/** Returns null for malformed cursors so callers can answer 422 instead of 500. */
export function decodeCursor(cursor: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
