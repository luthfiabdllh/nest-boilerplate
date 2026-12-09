import * as z from 'zod';
import { USER_STATUSES } from '@shared/contracts/users/user.dto.js';
import { ROLES } from '@shared/rbac/rbac.js';

/**
 * HTTP contract of the auth API — matches next-boilerplate
 * `src/features/auth/types` (password 8–128 chars, Zod v4 messages).
 */

const email = z.email({ error: 'Please enter a valid email address.' });
const newPassword = z
  .string()
  .min(8, { error: 'Password must be at least 8 characters.' })
  .max(128, { error: 'Password is too long.' });
const name = z.string().trim().min(2, { error: 'Name must be at least 2 characters.' }).max(100);
const token = z.string().min(16).max(200);

/** "Remember this device" token from a previous 2FA sign-in (kept by the BFF in a cookie). */
const trustedDeviceToken = z.string().min(16).max(200).optional();

export const loginBodySchema = z.object({
  email,
  // No length rules on sign-in: never hint at the password policy here.
  password: z.string().min(1).max(128),
  trustedDeviceToken,
});
export type LoginBody = z.infer<typeof loginBodySchema>;

export const registerBodySchema = z.object({ name, email, password: newPassword });
export type RegisterBody = z.infer<typeof registerBodySchema>;

export const acceptInvitationBodySchema = z.object({ token, name, password: newPassword });
export type AcceptInvitationBody = z.infer<typeof acceptInvitationBodySchema>;

export const emailBodySchema = z.object({ email });
export type EmailBody = z.infer<typeof emailBodySchema>;

export const resetPasswordBodySchema = z.object({ token, password: newPassword });
export type ResetPasswordBody = z.infer<typeof resetPasswordBodySchema>;

export const tokenBodySchema = z.object({ token });
export type TokenBody = z.infer<typeof tokenBodySchema>;

export const changePasswordBodySchema = z
  .object({ currentPassword: z.string().min(1).max(128), newPassword })
  .refine((body) => body.currentPassword !== body.newPassword, {
    error: 'The new password must be different from the current one.',
    path: ['newPassword'],
  });
export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;

export const updateMeBodySchema = z.object({
  name,
  // Optional in the schema so a missing version answers 428, not 422.
  version: z.number().int().positive().optional(),
});
export type UpdateMeBody = z.infer<typeof updateMeBodySchema>;

// ─── Responses ──────────────────────────────────────────────────────────────

export const meSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    name: z.string(),
    role: z.enum(ROLES),
    status: z.enum(USER_STATUSES),
    version: z.number().int(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'User' });

export const tokensSchema = z
  .object({
    accessToken: z.string(),
    refreshToken: z
      .string()
      .describe('Opaque; send it as `Authorization: Bearer` to /auth/refresh.'),
    expiresIn: z.number().int().describe('Access token lifetime in seconds.'),
  })
  .meta({ id: 'AuthTokens' });

/**
 * Result of every sign-in step: tokens, or the next step (2FA code, or a
 * forced 2FA setup) with a short-lived `mfaToken`.
 */
export const signInResultSchema = z
  .discriminatedUnion('status', [
    tokensSchema.extend({
      status: z.literal('authenticated'),
      user: meSchema,
      trustedDeviceToken: z
        .string()
        .optional()
        .describe(
          'Only when rememberDevice was requested: store it and send it with the next login.',
        ),
    }),
    z.object({
      status: z.enum(['mfa_required', 'mfa_setup_required']),
      mfaToken: z.string(),
      expiresIn: z.number().int().describe('Seconds left to complete this step.'),
    }),
  ])
  .meta({ id: 'SignInResult' });

// ─── Two-factor authentication ──────────────────────────────────────────────

const totpCode = z
  .string()
  .trim()
  .regex(/^\d{6}$/, { error: 'Enter the 6-digit code.' });
const recoveryCode = z.string().trim().min(8).max(30);
const mfaToken = z.string().min(16).max(200);

export const verifyMfaBodySchema = z
  .object({
    mfaToken,
    code: totpCode.optional(),
    recoveryCode: recoveryCode.optional(),
    rememberDevice: z.boolean().default(false),
  })
  .refine((body) => !!body.code !== !!body.recoveryCode, {
    error: 'Send either a code or a recovery code.',
  });
export type VerifyMfaBody = z.infer<typeof verifyMfaBodySchema>;

export const mfaTokenBodySchema = z.object({ mfaToken });
export type MfaTokenBody = z.infer<typeof mfaTokenBodySchema>;

export const confirmEnrolmentBodySchema = z.object({ mfaToken, code: totpCode });
export type ConfirmEnrolmentBody = z.infer<typeof confirmEnrolmentBodySchema>;

export const codeBodySchema = z.object({ code: totpCode });
export type CodeBody = z.infer<typeof codeBodySchema>;

export const disableMfaBodySchema = z
  .object({
    password: z.string().min(1).max(128).optional(),
    code: totpCode.optional(),
    recoveryCode: recoveryCode.optional(),
  })
  .refine((body) => !!body.code !== !!body.recoveryCode, {
    error: 'Send either a code or a recovery code.',
  });
export type DisableMfaBody = z.infer<typeof disableMfaBodySchema>;

export const mfaSetupSchema = z
  .object({
    secret: z.string().describe('Base32, for manual entry in the authenticator app.'),
    otpauthUrl: z.string().describe('Render as a QR code.'),
  })
  .meta({ id: 'MfaSetup' });

export const recoveryCodesSchema = z
  .object({ recoveryCodes: z.array(z.string()).describe('Shown once; each works once.') })
  .meta({ id: 'RecoveryCodes' });

export const enrolmentResultSchema = recoveryCodesSchema
  .extend({ signIn: signInResultSchema.optional() })
  .meta({ id: 'MfaEnrolmentResult' });

export const mfaStatusSchema = z
  .object({
    enabled: z.boolean(),
    enabledAt: z.iso.datetime().nullable(),
    required: z.boolean(),
    recoveryCodesRemaining: z.number().int(),
  })
  .meta({ id: 'MfaStatus' });

// ─── OAuth ──────────────────────────────────────────────────────────────────

export const oauthProviderParamSchema = z.enum(['google']);

export const oauthSignInBodySchema = z.object({
  code: z.string().min(1).max(2048),
  codeVerifier: z.string().min(43).max(128),
  redirectUri: z.url(),
  nonce: z.string().max(200).optional(),
  trustedDeviceToken,
});
export type OAuthSignInBody = z.infer<typeof oauthSignInBodySchema>;

export const oauthProvidersSchema = z
  .object({ providers: z.array(z.object({ name: z.string(), clientId: z.string() })) })
  .meta({ id: 'OAuthProviders' });

export const linkedAccountSchema = z
  .object({
    id: z.uuid(),
    provider: z.string(),
    email: z.email(),
    createdAt: z.iso.datetime(),
    lastUsedAt: z.iso.datetime(),
  })
  .meta({ id: 'LinkedAccount' });
