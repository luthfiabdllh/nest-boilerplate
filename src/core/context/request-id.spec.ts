import { isUuidV7 } from '@shared/utils/id.js';
import { resolveRequestId } from './request-id.js';

describe('resolveRequestId', () => {
  it('reuses a well-formed incoming id', () => {
    expect(resolveRequestId({ headers: { 'x-request-id': 'bff-123:abc' } })).toBe('bff-123:abc');
  });

  it('generates a UUID v7 when missing or unsafe', () => {
    expect(isUuidV7(resolveRequestId({ headers: {} }))).toBe(true);
    expect(isUuidV7(resolveRequestId({ headers: { 'x-request-id': 'bad id\n' } }))).toBe(true);
    expect(isUuidV7(resolveRequestId({ headers: { 'x-request-id': 'x'.repeat(200) } }))).toBe(true);
  });
});
