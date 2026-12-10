import { Module } from '@nestjs/common';
import {
  ChangeLeadStatusHandler,
  CreateLeadHandler,
  DeleteLeadHandler,
  PurgeDeletedLeadsHandler,
} from './application/commands/lead.commands.js';
import { LEADS_READ_MODEL } from './application/ports/leads-read-model.js';
import { GetLeadHandler, ListLeadsHandler } from './application/queries/leads.queries.js';
import { LEAD_REPOSITORY } from './domain/lead.repository.js';
import { LeadsRetention } from './infrastructure/leads-retention.js';
import { PrismaLeadRepository } from './infrastructure/prisma-lead.repository.js';
import { PrismaLeadsReadModel } from './infrastructure/prisma-leads.read-model.js';
import { LeadsApiKeyGuard } from './presentation/leads-api-key.guard.js';
import { LeadsController } from './presentation/leads.controller.js';

/**
 * Leads bounded context: enquiries from the website's contact form
 * (astro-boilerplate → `POST /v1/leads` with an API key), triaged by admins.
 * Owns the `leads` PostgreSQL schema. Events: `src/shared/contracts/leads/`.
 */
@Module({
  controllers: [LeadsController],
  providers: [
    // Commands
    CreateLeadHandler,
    ChangeLeadStatusHandler,
    DeleteLeadHandler,
    PurgeDeletedLeadsHandler,
    // Queries
    ListLeadsHandler,
    GetLeadHandler,
    // Scheduled jobs
    LeadsRetention,
    // Adapters
    LeadsApiKeyGuard,
    { provide: LEAD_REPOSITORY, useClass: PrismaLeadRepository },
    { provide: LEADS_READ_MODEL, useClass: PrismaLeadsReadModel },
  ],
})
export class LeadsModule {}
