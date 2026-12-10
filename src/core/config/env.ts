import * as z from 'zod';

const booleanString = z.stringbool();

/**
 * Which proxies may set X-Forwarded-For (Fastify `trustProxy`):
 * `false` (default), `true` (any — only if nothing else can reach the API),
 * or IPs / CIDRs (`10.0.0.0/8,127.0.0.1`) — the safest.
 */
const trustProxy = z
  .string()
  .trim()
  .transform((value, ctx): boolean | string[] => {
    if (value === '' || value === 'false') return false;
    if (value === 'true') return true;
    const addresses = value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const invalid = addresses.filter((item) => !/^[0-9a-fA-F:.]+(\/\d{1,3})?$/.test(item));
    if (invalid.length > 0) {
      ctx.addIssue({
        code: 'custom',
        message: `Expected true, false or IPs/CIDRs; got: ${invalid.join(', ')}`,
      });
      return z.NEVER;
    }
    return addresses;
  });

const commaList = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
);

/**
 * Every environment variable the app reads. Validated once at startup —
 * the process exits with a readable error when something is missing.
 *
 * Add new variables here AND in `.env.example`.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    /** Product name shown in emails. */
    APP_NAME: z.string().min(1).default('App'),
    APP_URL: z.url(),
    CORS_ORIGINS: commaList.default([]),
    TRUST_PROXY: trustProxy.default(false),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    DATABASE_URL: z.url(),

    SWAGGER_ENABLED: booleanString.optional(),

    THROTTLE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),
    // Per minute and IP, for `@ThrottlePolicy()` routes (src/core/security/throttle-policy.ts)
    THROTTLE_AUTH_LIMIT: z.coerce.number().int().positive().default(10),
    THROTTLE_EMAIL_LIMIT: z.coerce.number().int().positive().default(5),
    THROTTLE_REFRESH_LIMIT: z.coerce.number().int().positive().default(30),

    // Outbox relay (publishes domain events after commit)
    OUTBOX_RELAY_ENABLED: booleanString.default(true),
    OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(1000),
    OUTBOX_MAX_ATTEMPTS: z.coerce.number().int().positive().default(20),
    OUTBOX_INBOX_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
    OUTBOX_DEAD_LETTER_RETENTION_DAYS: z.coerce.number().int().positive().default(14),
    // /health/ready fails when the oldest pending event waited longer than this
    OUTBOX_MAX_LAG_SECONDS: z.coerce.number().int().positive().default(300),

    // Email
    MAIL_TRANSPORT: z.enum(['smtp', 'log', 'memory']).default('log'),
    SMTP_URL: z.string().optional(),
    // STARTTLS: `required` by default (except localhost: opportunistic). Set
    // `opportunistic` only for a mail catcher without TLS on another host
    // (Mailpit in an E2E stack or staging) — never for a real provider.
    SMTP_STARTTLS: z.enum(['required', 'opportunistic']).optional(),
    MAIL_FROM: z.string().min(3).default('App <no-reply@example.com>'),

    // Invitations
    // Retention (unset = keep forever). Soft-deleted users and closed invitations
    // are hard-deleted after this many days, with their auth data (ADR 0010).
    PURGE_DELETED_AFTER_DAYS: z.coerce.number().int().positive().optional(),
    // Audit log entries older than this many days are deleted.
    AUDIT_RETENTION_DAYS: z.coerce.number().int().positive().optional(),
    // Website → POST /v1/leads: accepted X-Api-Key values (comma-separated, for rotation)
    LEADS_API_KEYS: commaList.optional(),
    INVITATION_TTL_HOURS: z.coerce.number().int().positive().default(72),

    // Auth — tokens (ADR 0005). JWT_PRIVATE_KEY: base64 of a PKCS#8 PEM
    // (`npm run keys:generate`). Optional outside production: a throwaway key
    // is generated at startup (tokens stop working after a restart).
    JWT_PRIVATE_KEY: z.string().min(1).optional(),
    JWT_KID: z.string().min(1).default('dev'),
    /** JSON array of `{ "kid": "...", "publicKey": "<base64 PEM>" }` still accepted after a rotation. */
    JWT_PREVIOUS_PUBLIC_KEYS: z.string().optional(),
    JWT_ISSUER: z.string().min(1).default('http://localhost:4000'),
    JWT_AUDIENCE: z.string().min(1).default('web'),
    ACCESS_TOKEN_TTL: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL: z.coerce.number().int().positive().default(604_800),
    REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().int().min(0).default(30),

    // Auth — policies
    REGISTRATION_MODE: z.enum(['open', 'invite', 'closed']).default('open'),
    EMAIL_VERIFICATION_REQUIRED: booleanString.default(true),
    LOGIN_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
    LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(60),
    EMAIL_VERIFICATION_TTL_HOURS: z.coerce.number().int().positive().default(24),

    // Field encryption (MFA secrets): base64 of 32 random bytes
    // (`npm run keys:generate`). Optional outside production (an insecure
    // fixed development key is used). ENCRYPTION_PREVIOUS_KEYS: comma list,
    // still accepted for decryption after a rotation.
    ENCRYPTION_KEY: z.string().optional(),
    ENCRYPTION_PREVIOUS_KEYS: commaList.default([]),

    // Two-factor authentication (TOTP)
    /** Roles that must use 2FA, e.g. `admin,moderator`. Empty: optional for everyone. */
    MFA_REQUIRED_ROLES: commaList.default([]),
    /** "Remember this device" lifetime; 0 disables the feature. */
    MFA_TRUSTED_DEVICE_DAYS: z.coerce.number().int().min(0).default(30),
    MFA_CHALLENGE_TTL_MINUTES: z.coerce.number().int().positive().default(10),

    // OAuth (Google). Unset client id: Google sign-in is disabled.
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    /** Redirect URIs the frontend may use (must also be registered at Google). */
    OAUTH_REDIRECT_URIS: commaList.optional(),

    // Observability. Tracing starts in `src/instrumentation.ts` (loaded with
    // `node --import`) and reads these with the standard OTEL_* variables.
    /** OTLP/HTTP collector, e.g. http://localhost:4318 (Jaeger, Tempo, Grafana Cloud). Unset: tracing off. */
    OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),
    OTEL_SERVICE_NAME: z.string().min(1).default('nest-boilerplate'),
    /** Prometheus metrics on a separate, internal port. 0 disables it. */
    METRICS_PORT: z.coerce.number().int().min(0).max(65_535).default(9464),
    /** Error tracking (Sentry). Unset: off. */
    SENTRY_DSN: z.url().optional(),
    /** Release name reported to Sentry and traces (CI sets the version). */
    APP_VERSION: z.string().default('dev'),

    // `npm run db:seed`
    SEED_ADMIN_EMAIL: z.email().optional(),
    SEED_ADMIN_PASSWORD: z.string().min(8).optional(),
    SEED_ADMIN_NAME: z.string().min(2).default('Administrator'),
  })
  .refine((env) => env.MAIL_TRANSPORT !== 'smtp' || !!env.SMTP_URL, {
    message: 'SMTP_URL is required when MAIL_TRANSPORT=smtp',
    path: ['SMTP_URL'],
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.MAIL_TRANSPORT === 'smtp', {
    message: 'MAIL_TRANSPORT must be smtp in production (log/memory never deliver email)',
    path: ['MAIL_TRANSPORT'],
  })
  .refine((env) => env.NODE_ENV !== 'production' || !!env.ENCRYPTION_KEY, {
    message: 'ENCRYPTION_KEY is required in production (npm run keys:generate)',
    path: ['ENCRYPTION_KEY'],
  })
  .refine((env) => !env.GOOGLE_CLIENT_ID || !!env.GOOGLE_CLIENT_SECRET, {
    message: 'GOOGLE_CLIENT_SECRET is required with GOOGLE_CLIENT_ID',
    path: ['GOOGLE_CLIENT_SECRET'],
  })
  .refine((env) => env.NODE_ENV !== 'production' || !!env.JWT_PRIVATE_KEY, {
    message: 'JWT_PRIVATE_KEY is required in production (npm run keys:generate)',
    path: ['JWT_PRIVATE_KEY'],
  })
  .transform((env) => ({
    ...env,
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
    OAUTH_REDIRECT_URIS: env.OAUTH_REDIRECT_URIS ?? [
      new URL('/api/auth/oauth/google/callback', env.APP_URL).toString(),
    ],
  }));

export type Env = z.infer<typeof envSchema>;

export class InvalidEnvironmentError extends Error {
  constructor(issues: z.core.$ZodIssue[]) {
    const lines = issues.map(
      (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    super(`Invalid environment variables:\n${lines.join('\n')}`);
    this.name = 'InvalidEnvironmentError';
  }
}

export function parseEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) throw new InvalidEnvironmentError(result.error.issues);
  return result.data;
}
