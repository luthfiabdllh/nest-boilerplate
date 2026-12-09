import { existsSync } from 'node:fs';

// Imported first by main.ts: ES modules evaluate imports before the importing
// module's body, and ConfigModule validates the environment at import time.
// Local development reads `.env`; containers get real environment variables.
if (existsSync('.env')) process.loadEnvFile('.env');
