import {
  CursorPage,
  decodeCursor,
  encodeCursor,
  offsetPaginationSchema,
  Paginated,
  toSkipTake,
} from './pagination.js';

describe('offset pagination', () => {
  it('coerces query strings and applies defaults', () => {
    expect(offsetPaginationSchema.parse({})).toEqual({ page: 1, limit: 10 });
    expect(offsetPaginationSchema.parse({ page: '3', limit: '25' })).toEqual({
      page: 3,
      limit: 25,
    });
  });

  it('rejects out-of-range values', () => {
    expect(offsetPaginationSchema.safeParse({ page: '0' }).success).toBe(false);
    expect(offsetPaginationSchema.safeParse({ limit: '101' }).success).toBe(false);
  });

  it('builds meta with totalPages', () => {
    const page = Paginated.of(['a', 'b'], 21, { page: 2, limit: 10 });
    expect(page.meta).toEqual({ page: 2, limit: 10, total: 21, totalPages: 3 });
    expect(Paginated.of([], 0, { page: 1, limit: 10 }).meta.totalPages).toBe(0);
  });

  it('maps items and keeps meta', () => {
    const page = Paginated.of([1, 2], 2, { page: 1, limit: 10 }).map((n) => n * 10);
    expect(page.items).toEqual([10, 20]);
    expect(page.meta.total).toBe(2);
  });

  it('converts to skip/take', () => {
    expect(toSkipTake({ page: 3, limit: 20 })).toEqual({ skip: 40, take: 20 });
  });
});

describe('cursor pagination', () => {
  const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('returns a next cursor when more rows exist', () => {
    const page = CursorPage.fromOverfetch(rows, 2, (row) => ({ id: row.id }));
    expect(page.items).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(page.meta.nextCursor).not.toBeNull();
    expect(decodeCursor(page.meta.nextCursor!)).toEqual({ id: 'b' });
  });

  it('returns no cursor on the last page', () => {
    const page = CursorPage.fromOverfetch(rows, 5, (row) => ({ id: row.id }));
    expect(page.items).toHaveLength(3);
    expect(page.meta.nextCursor).toBeNull();
  });

  it('round-trips cursors and rejects garbage', () => {
    expect(decodeCursor(encodeCursor({ createdAt: '2026-01-01', id: 'x' }))).toEqual({
      createdAt: '2026-01-01',
      id: 'x',
    });
    expect(decodeCursor('not-a-cursor')).toBeNull();
    expect(decodeCursor(Buffer.from('[1,2]').toString('base64url'))).toBeNull();
  });
});
