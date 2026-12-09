import { Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  ThrottlerGuard,
  type ThrottlerModuleOptions,
  type ThrottlerRequest,
  type ThrottlerStorage,
} from '@nestjs/throttler';
import { AppConfig } from '@core/config/app-config.js';
import { THROTTLE_POLICY_KEY, type ThrottlePolicyName } from './throttle-policy.js';

const POLICY_WINDOW_MS = 60_000;

/** ThrottlerGuard that applies the configured limit of a route's `@ThrottlePolicy()`. */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  private readonly policyLimits: Record<ThrottlePolicyName, number>;

  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storageService: ThrottlerStorage,
    reflector: Reflector,
    config: AppConfig,
  ) {
    super(options, storageService, reflector);
    this.policyLimits = {
      auth: config.get('THROTTLE_AUTH_LIMIT', { infer: true }),
      email: config.get('THROTTLE_EMAIL_LIMIT', { infer: true }),
      refresh: config.get('THROTTLE_REFRESH_LIMIT', { infer: true }),
    };
  }

  protected override handleRequest(request: ThrottlerRequest): Promise<boolean> {
    const policy = this.reflector.getAllAndOverride<ThrottlePolicyName | undefined>(
      THROTTLE_POLICY_KEY,
      [request.context.getHandler(), request.context.getClass()],
    );
    if (!policy) return super.handleRequest(request);
    return super.handleRequest({
      ...request,
      limit: this.policyLimits[policy],
      ttl: POLICY_WINDOW_MS,
    });
  }
}
