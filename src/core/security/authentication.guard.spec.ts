import { extractBearerToken } from './authentication.guard.js';

describe('extractBearerToken', () => {
  it('reads Bearer tokens case-insensitively', () => {
    expect(extractBearerToken('Bearer abc.def')).toBe('abc.def');
    expect(extractBearerToken('bearer abc')).toBe('abc');
    expect(extractBearerToken(['Bearer first', 'Bearer second'])).toBe('first');
  });

  it('rejects anything else', () => {
    expect(extractBearerToken(undefined)).toBeNull();
    expect(extractBearerToken('Basic dXNlcjpwYXNz')).toBeNull();
    expect(extractBearerToken('Bearer')).toBeNull();
    expect(extractBearerToken('Bearer a b')).toBeNull();
  });
});
