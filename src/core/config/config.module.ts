import { Global, Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import { parseEnv } from './env.js';

export { AppConfig } from './app-config.js';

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
