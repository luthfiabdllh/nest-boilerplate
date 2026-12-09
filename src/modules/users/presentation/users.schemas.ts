import * as z from 'zod';
import { offsetPaginationSchema, sortOrderSchema } from '@shared/application/pagination.js';
import { USER_STATUSES } from '@shared/contracts/users/user.dto.js';
import { ROLES } from '@shared/rbac/rbac.js';

/**
 * HTTP contract of the users API. Mirrors next-boilerplate
 * `src/features/users/types` (field names, filters, defaults).
 */

export const userIdParamSchema = z.uuid({ error: 'Invalid user id.' });

export const userSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    name: z.string(),
    role: z.enum(ROLES),
    status: z.enum(USER_STATUSES),
    version: z.number().int().describe('Send it back with updates (optimistic locking).'),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'User' });

export const listUsersQuerySchema = offsetPaginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  role: z.enum([...ROLES, 'all']).default('all'),
  status: z.enum([...USER_STATUSES, 'all']).default('all'),
  sortBy: z.enum(['name', 'email', 'createdAt']).default('createdAt'),
  sortOrder: sortOrderSchema,
});
export type ListUsersQueryDto = z.infer<typeof listUsersQuerySchema>;

const nameSchema = z
  .string()
  .trim()
  .min(2, { error: 'Name must be at least 2 characters.' })
  .max(100);

export const createUserBodySchema = z.object({
  name: nameSchema,
  email: z.email({ error: 'Please enter a valid email address.' }),
  role: z.enum(ROLES).default('user'),
  status: z.enum(USER_STATUSES).default('active'),
});
export type CreateUserBody = z.infer<typeof createUserBodySchema>;

export const updateUserBodySchema = z
  .object({
    name: nameSchema.optional(),
    role: z.enum(ROLES).optional(),
    status: z.enum(USER_STATUSES).optional(),
    // Optional in the schema so a missing version answers 428, not 422.
    version: z.number().int().positive().optional(),
  })
  .refine((body) => body.name ?? body.role ?? body.status, {
    error: 'Provide at least one of name, role or status.',
  });
export type UpdateUserBody = z.infer<typeof updateUserBodySchema>;

// ─── Invitations ────────────────────────────────────────────────────────────

export const invitationIdParamSchema = z.uuid({ error: 'Invalid invitation id.' });

export const createInvitationBodySchema = z.object({
  email: z.email({ error: 'Please enter a valid email address.' }),
  role: z.enum(ROLES).default('user'),
});
export type CreateInvitationBody = z.infer<typeof createInvitationBodySchema>;

export const createdInvitationSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    role: z.enum(ROLES),
    expiresAt: z.iso.datetime(),
  })
  .meta({ id: 'CreatedInvitation' });

export const invitationSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    role: z.enum(ROLES),
    invitedBy: z.uuid().nullable(),
    expiresAt: z.iso.datetime(),
    createdAt: z.iso.datetime(),
    status: z.enum(['pending', 'expired']),
  })
  .meta({ id: 'Invitation' });
