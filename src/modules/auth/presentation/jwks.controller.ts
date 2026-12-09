import { Controller, Get, Header, Inject, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { RawResponse } from '@core/http/raw-response.decorator.js';
import { Public } from '@core/security/decorators.js';
import { PUBLIC_KEY_SET, type PublicKeySet } from '../application/ports.js';

/**
 * Public keys that verify access tokens (RFC 7517). next-boilerplate reads
 * it through JWT_JWKS_URL. Standard format: no envelope, no version prefix.
 */
@ApiTags('auth')
@Public()
@RawResponse()
@SkipThrottle()
@Controller({ path: '.well-known', version: VERSION_NEUTRAL })
export class JwksController {
  constructor(@Inject(PUBLIC_KEY_SET) private readonly keys: PublicKeySet) {}

  @Get('jwks.json')
  @Header('Cache-Control', 'public, max-age=300')
  @ApiOperation({ summary: 'JSON Web Key Set for access-token verification' })
  jwks(): PublicKeySet['jwks'] {
    return this.keys.jwks;
  }
}
