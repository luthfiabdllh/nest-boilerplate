import * as z from 'zod';

const booleanString = z.stringbool();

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
    TRUST_PROXY: booleanString.default(false),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),

    DATABASE_URL: z.url(),

    SWAGGER_ENABLED: booleanString.optional(),

    THROTTLE_TTL_SECONDS: z.coerce.number().int().positive().default(60),
    THROTTLE_LIMIT: z.coerce.number().int().positive().default(100),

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
    MAIL_FROM: z.string().min(3).default('App <no-reply@example.com>'),

    // Invitations
    INVITATION_TTL_HOURS: z.coerce.number().int().positive().default(72),
  })
  .refine((env) => env.MAIL_TRANSPORT !== 'smtp' || !!env.SMTP_URL, {
    message: 'SMTP_URL is required when MAIL_TRANSPORT=smtp',
    path: ['SMTP_URL'],
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.MAIL_TRANSPORT === 'smtp', {
    message: 'MAIL_TRANSPORT must be smtp in production (log/memory never deliver email)',
    path: ['MAIL_TRANSPORT'],
  })
  .transform((env) => ({
    ...env,
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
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
