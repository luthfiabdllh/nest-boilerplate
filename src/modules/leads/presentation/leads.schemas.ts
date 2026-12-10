import * as z from 'zod';
import { offsetPaginationSchema, sortOrderSchema } from '@shared/application/pagination.js';
import { LEAD_STATUSES } from '@shared/contracts/leads/leads.events.js';

/** HTTP contract of the leads API. */

export const leadIdParamSchema = z.uuid({ error: 'Invalid id.' });

const utmSchema = z
  .object({
    source: z.string().max(100),
    medium: z.string().max(100),
    campaign: z.string().max(100),
    term: z.string().max(100),
    content: z.string().max(100),
  })
  .partial();

export const leadSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    email: z.email(),
    company: z.string().nullable(),
    message: z.string(),
    locale: z.string(),
    source: z.string().nullable().describe('Path of the page the form was sent from.'),
    utm: utmSchema,
    ip: z.string().nullable(),
    userAgent: z.string().nullable(),
    status: z.enum(LEAD_STATUSES),
    version: z.number().int().describe('Send it back with updates (optimistic locking).'),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .meta({ id: 'Lead' });

export const createdLeadSchema = z.object({ id: z.uuid() }).meta({ id: 'CreatedLead' });

/** What the website (astro-boilerplate's `nest` destination) posts. */
export const createLeadBodySchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().max(254),
  company: z.string().trim().max(120).optional(),
  message: z.string().trim().min(10).max(2000),
  locale: z.string().min(2).max(10),
  source: z.string().max(200).optional(),
  utm: utmSchema.optional(),
});
export type CreateLeadBody = z.infer<typeof createLeadBodySchema>;

export const listLeadsQuerySchema = offsetPaginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(LEAD_STATUSES).optional(),
  sortBy: z.enum(['createdAt', 'name', 'email']).default('createdAt'),
  sortOrder: sortOrderSchema,
});
export type ListLeadsQueryDto = z.infer<typeof listLeadsQuerySchema>;

export const updateLeadBodySchema = z.object({
  status: z.enum(LEAD_STATUSES),
  // Optional in the schema so a missing version answers 428, not 422.
  version: z.number().int().positive().optional(),
});
export type UpdateLeadBody = z.infer<typeof updateLeadBodySchema>;
