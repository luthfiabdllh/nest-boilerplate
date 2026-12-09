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

export const loginBodySchema = z.object({
  email,
  // No length rules on sign-in: never hint at the password policy here.
  password: z.string().min(1).max(128),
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

export const loginResponseSchema = tokensSchema
  .extend({ user: meSchema })
  .meta({ id: 'LoginResult' });
