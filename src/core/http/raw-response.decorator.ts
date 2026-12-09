import { Reflector } from '@nestjs/core';

/**
 * Opts a controller or route out of the response envelope, for endpoints
 * whose format is fixed by a standard (JWKS, health checks, metrics).
 */
export const RawResponse = Reflector.createDecorator<boolean>({ transform: () => true });
