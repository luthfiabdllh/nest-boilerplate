import type { IncomingMessage } from 'node:http';
import { newId } from '@shared/utils/id.js';

export const REQUEST_ID_HEADER = 'x-request-id';

const SAFE_REQUEST_ID = /^[\w.:-]{1,128}$/;

/**
 * Reuses the caller's `X-Request-Id` (e.g. forwarded by the Next.js BFF or a
 * load balancer) when it is well-formed, otherwise generates a UUID v7.
 * The id ends up in logs, error responses and audit logs.
 */
export function resolveRequestId(req: Pick<IncomingMessage, 'headers'>): string {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const value = Array.isArray(incoming) ? incoming[0] : incoming;
  return value && SAFE_REQUEST_ID.test(value) ? value : newId();
}
