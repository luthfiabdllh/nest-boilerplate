import { LeadEvents } from '@shared/contracts/leads/leads.events.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { LeadDeletedError, LeadNotFoundError } from '../domain/lead.errors.js';
import { Lead } from '../domain/lead.entity.js';
import { InMemoryLeadRepository } from '../testing/in-memory-lead.repository.js';
import {
  ChangeLeadStatusCommand,
  ChangeLeadStatusHandler,
  CreateLeadCommand,
  CreateLeadHandler,
  DeleteLeadCommand,
  DeleteLeadHandler,
  PurgeDeletedLeadsCommand,
  PurgeDeletedLeadsHandler,
} from './commands/lead.commands.js';
import { toLeadDto } from './lead-dto.js';

const input = {
  name: '  Ann Example ',
  email: ' Ann@Example.COM ',
  company: ' ',
  message: 'We would like a demo for our team.',
  locale: 'en',
  source: '/en/pricing',
  utm: { source: 'newsletter', campaign: 'launch' },
  ip: '203.0.113.7',
  userAgent: 'x'.repeat(500),
};

describe('leads handlers', () => {
  let repository: InMemoryLeadRepository;

  beforeEach(() => {
    repository = new InMemoryLeadRepository();
  });

  const create = () => new CreateLeadHandler(repository).execute(new CreateLeadCommand(input));

  it('creates a normalized lead with status "new" and a PII-free event', async () => {
    const { id } = await create();
    const lead = await repository.findById(id);
    expect(toLeadDto(lead!)).toMatchObject({
      name: 'Ann Example',
      email: 'ann@example.com',
      company: null,
      status: 'new',
      utm: { source: 'newsletter', campaign: 'launch' },
      version: 1,
    });
    expect(lead!.snapshot.userAgent).toHaveLength(300);
    expect(repository.published).toHaveLength(1);
    expect(repository.published[0]).toMatchObject({
      type: LeadEvents.created,
      payload: { leadId: id, locale: 'en', source: '/en/pricing' },
    });
    expect(JSON.stringify(repository.published[0]!.payload)).not.toContain('example.com');
  });

  it('changes the status with optimistic locking', async () => {
    const { id } = await create();
    const handler = new ChangeLeadStatusHandler(repository);

    const dto = await handler.execute(new ChangeLeadStatusCommand(id, 'contacted', 1));
    expect(dto).toMatchObject({ status: 'contacted', version: 2 });
    expect(repository.published.at(-1)).toMatchObject({
      type: LeadEvents.statusChanged,
      payload: { from: 'new', to: 'contacted' },
    });

    await expect(handler.execute(new ChangeLeadStatusCommand(id, 'closed', 1))).rejects.toThrow(
      ConcurrencyError,
    );
  });

  it('does not save or publish when the status is unchanged', async () => {
    const { id } = await create();
    const dto = await new ChangeLeadStatusHandler(repository).execute(
      new ChangeLeadStatusCommand(id, 'new', 1),
    );
    expect(dto.version).toBe(1);
    expect(repository.published).toHaveLength(1);
  });

  it('soft-deletes, then hides the lead', async () => {
    const { id } = await create();
    await new DeleteLeadHandler(repository).execute(new DeleteLeadCommand(id));
    expect(await repository.findById(id)).toBeNull();
    expect(repository.published.at(-1)?.type).toBe(LeadEvents.deleted);
    await expect(
      new DeleteLeadHandler(repository).execute(new DeleteLeadCommand(id)),
    ).rejects.toThrow(LeadNotFoundError);
  });

  it('purges only leads deleted before the cutoff', async () => {
    const now = new Date('2026-12-01T00:00:00Z');
    const old = Lead.create(input);
    old.delete(new Date('2026-10-01T00:00:00Z'));
    const recent = Lead.create(input);
    recent.delete(new Date('2026-11-25T00:00:00Z'));
    const active = Lead.create(input);
    for (const lead of [old, recent, active]) await repository.save(lead);

    const purged = await new PurgeDeletedLeadsHandler(repository).execute(
      new PurgeDeletedLeadsCommand(new Date(now.getTime() - 30 * 86_400_000)),
    );
    expect(purged).toBe(1);
    expect(repository.size).toBe(2);
  });
});

describe('Lead', () => {
  it('rejects changes after deletion', () => {
    const lead = Lead.create(input);
    lead.delete();
    expect(() => lead.changeStatus('closed')).toThrow(LeadDeletedError);
  });
});
