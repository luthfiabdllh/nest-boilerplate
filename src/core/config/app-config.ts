import { ConfigService } from '@nestjs/config';
import type { Env } from './env.js';

/**
 * Typed configuration. Inject `AppConfig` and read values with
 * `config.get('PORT', { infer: true })`.
 *
 * Lives apart from `config.module.ts` so importing it has no side effects
 * (the module validates the environment when it is imported).
 */
export type AppConfig = ConfigService<Env, true>;
export const AppConfig = ConfigService;
