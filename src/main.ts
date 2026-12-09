import './load-env.js';
import { InvalidEnvironmentError, parseEnv } from '@core/config/env.js';
import { createApp } from './app.factory.js';

try {
  const env = parseEnv(process.env);
  const app = await createApp({ trustProxy: env.TRUST_PROXY });
  await app.listen(env.PORT, '0.0.0.0');
} catch (error) {
  if (error instanceof InvalidEnvironmentError) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
