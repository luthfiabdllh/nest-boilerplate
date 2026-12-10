import { Inject } from '@nestjs/common';
import { Command, CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import { Transactional } from '@nestjs-cls/transactional';
import type { LeadStatus } from '@shared/contracts/leads/leads.events.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { Lead, type NewLead } from '../../domain/lead.entity.js';
import { LeadNotFoundError } from '../../domain/lead.errors.js';
import { LEAD_REPOSITORY, type LeadRepository } from '../../domain/lead.repository.js';
import { type LeadDto, toLeadDto } from '../lead-dto.js';

// ─── Create (from the website, authenticated by API key) ───────────────────

export class CreateLeadCommand extends Command<{ id: string }> {
  constructor(public readonly input: NewLead) {
    super();
  }
}

@CommandHandler(CreateLeadCommand)
export class CreateLeadHandler implements ICommandHandler<CreateLeadCommand> {
  constructor(@Inject(LEAD_REPOSITORY) private readonly repository: LeadRepository) {}

  @Transactional()
  async execute({ input }: CreateLeadCommand): Promise<{ id: string }> {
    const lead = Lead.create(input);
    await this.repository.save(lead);
    return { id: lead.id };
  }
}

// ─── Triage ─────────────────────────────────────────────────────────────────

export class ChangeLeadStatusCommand extends Command<LeadDto> {
  constructor(
    public readonly id: string,
    public readonly status: LeadStatus,
    public readonly version: number,
  ) {
    super();
  }
}

@CommandHandler(ChangeLeadStatusCommand)
export class ChangeLeadStatusHandler implements ICommandHandler<ChangeLeadStatusCommand> {
  constructor(@Inject(LEAD_REPOSITORY) private readonly repository: LeadRepository) {}

  @Transactional()
  async execute({ id, status, version }: ChangeLeadStatusCommand): Promise<LeadDto> {
    const lead = await this.repository.findById(id);
    if (!lead) throw new LeadNotFoundError(id);
    if (lead.version !== version) throw new ConcurrencyError('Lead', id);
    lead.changeStatus(status);
    if (lead.domainEvents.length > 0) await this.repository.save(lead);
    return toLeadDto(lead);
  }
}

// ─── Delete (soft) ──────────────────────────────────────────────────────────

export class DeleteLeadCommand extends Command<void> {
  constructor(public readonly id: string) {
    super();
  }
}

@CommandHandler(DeleteLeadCommand)
export class DeleteLeadHandler implements ICommandHandler<DeleteLeadCommand> {
  constructor(@Inject(LEAD_REPOSITORY) private readonly repository: LeadRepository) {}

  @Transactional()
  async execute({ id }: DeleteLeadCommand): Promise<void> {
    const lead = await this.repository.findById(id);
    if (!lead) throw new LeadNotFoundError(id);
    lead.delete();
    await this.repository.save(lead);
  }
}

// ─── Retention (ADR 0010) ──────────────────────────────────────────────────

export class PurgeDeletedLeadsCommand extends Command<number> {
  constructor(public readonly cutoff: Date) {
    super();
  }
}

@CommandHandler(PurgeDeletedLeadsCommand)
export class PurgeDeletedLeadsHandler implements ICommandHandler<PurgeDeletedLeadsCommand> {
  constructor(@Inject(LEAD_REPOSITORY) private readonly repository: LeadRepository) {}

  @Transactional()
  execute({ cutoff }: PurgeDeletedLeadsCommand): Promise<number> {
    return this.repository.purgeDeletedBefore(cutoff);
  }
}
