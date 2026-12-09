import { SetMetadata } from '@nestjs/common';

/**
 * Stricter per-IP limits for sensitive endpoints, on top of the global
 * `THROTTLE_LIMIT`. Each policy's limit per minute comes from the environment:
 *
 * - `auth`    — credential and code entry (login, register, reset, 2FA codes, OAuth): `THROTTLE_AUTH_LIMIT`
 * - `email`   — endpoints that send an email: `THROTTLE_EMAIL_LIMIT`
 * - `refresh` — token refresh: `THROTTLE_REFRESH_LIMIT`
 *
 * Raise them only where many sign-ins come from one IP on purpose (E2E suites).
 */
export type ThrottlePolicyName = 'auth' | 'email' | 'refresh';

export const THROTTLE_POLICY_KEY = 'throttle:policy';

export const ThrottlePolicy = (policy: ThrottlePolicyName) =>
  SetMetadata(THROTTLE_POLICY_KEY, policy);
