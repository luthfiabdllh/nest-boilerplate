import { Global, Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule, ConfigService } from '@nestjs/config';
import { type Env, parseEnv } from './env.js';

/**
 * Typed configuration. Inject `AppConfig` and read values with
 * `config.get('PORT', { infer: true })`.
 */
export type AppConfig = ConfigService<Env, true>;
export const AppConfig = ConfigService;

@Global()
@Module({
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      // main.ts loads `.env` with process.loadEnvFile() before anything else.
      ignoreEnvFile: true,
      validate: parseEnv,
    }),
  ],
})
export class ConfigModule {}
