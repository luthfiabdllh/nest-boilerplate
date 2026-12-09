import { CursorPage, Paginated } from '@shared/application/pagination.js';
import { toEnvelope } from './envelope.interceptor.js';

describe('toEnvelope', () => {
  it('wraps plain data', () => {
    expect(toEnvelope({ id: 1 })).toEqual({ success: true, data: { id: 1 } });
  });

  it('turns empty results into data: null', () => {
    expect(toEnvelope(undefined)).toEqual({ success: true, data: null });
  });

  it('splits paginated results into data + meta', () => {
    expect(toEnvelope(Paginated.of(['a'], 1, { page: 1, limit: 10 }))).toEqual({
      success: true,
      data: ['a'],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    expect(toEnvelope(new CursorPage(['a'], { limit: 1, nextCursor: 'abc' }))).toEqual({
      success: true,
      data: ['a'],
      meta: { limit: 1, nextCursor: 'abc' },
    });
  });
});
