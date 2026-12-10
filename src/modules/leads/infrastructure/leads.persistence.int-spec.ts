import type { INestApplicationContext } from '@nestjs/common';
import { PrismaService } from '@core/database/prisma.service.js';
import { LeadEvents } from '@shared/contracts/leads/leads.events.js';
import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { cleanDatabase } from '../../../../test/utils/database.js';
import { createTestContext, inTransaction } from '../../../../test/utils/test-context.js';
import { LEADS_READ_MODEL, type LeadsReadModel } from '../application/ports/leads-read-model.js';
import { Lead } from '../domain/lead.entity.js';
import { LEAD_REPOSITORY, type LeadRepository } from '../domain/lead.repository.js';

describe('leads persistence (Prisma)', () => {
  let app: INestApplicationContext;
  let leads: LeadRepository;
  let readModel: LeadsReadModel;
  let prisma: PrismaService;

  const create = (email = 'ann@example.com') =>
    Lead.create({
      name: 'Ann',
      email,
      message: 'We would like a demo.',
      locale: 'id',
      utm: { campaign: 'launch' },
    });
  const save = (lead: Lead) => inTransaction(app, () => leads.save(lead));

  beforeAll(async () => {
    app = await createTestContext();
    leads = app.get(LEAD_REPOSITORY);
    readModel = app.get(LEADS_READ_MODEL);
    prisma = app.get(PrismaService);
  });

  beforeEach(() => cleanDatabase(app));

  afterAll(() => app.close());

  it('round-trips a lead (UTM JSON included) and publishes its events', async () => {
    const lead = create();
    await save(lead);
    const found = await inTransaction(app, () => leads.findById(lead.id));
    expect(found?.snapshot).toMatchObject({
      email: 'ann@example.com',
      utm: { campaign: 'launch' },
    });
    const topics = await prisma.$queryRaw<
      { topic: string }[]
    >`SELECT topic FROM nest_outbox.messages ORDER BY id`;
    expect(topics.map((row) => row.topic)).toEqual([LeadEvents.created]);
  });

  it('rejects stale versions', async () => {
    const lead = create();
    await save(lead);
    const a = (await inTransaction(app, () => leads.findById(lead.id)))!;
    const b = (await inTransaction(app, () => leads.findById(lead.id)))!;
    a.changeStatus('contacted');
    await save(a);
    b.changeStatus('closed');
    await expect(save(b)).rejects.toThrow(ConcurrencyError);
  });

  it('hides soft-deleted leads and purges them after the cutoff', async () => {
    const kept = create('kept@example.com');
    const gone = create('gone@example.com');
    await save(kept);
    await save(gone);
    const loaded = (await inTransaction(app, () => leads.findById(gone.id)))!;
    loaded.delete(new Date('2026-01-01T00:00:00Z'));
    await save(loaded);

    const page = await inTransaction(app, () =>
      readModel.list({ page: 1, limit: 10, sortBy: 'createdAt', sortOrder: 'desc' }),
    );
    expect(page.items.map((l) => l.email)).toEqual(['kept@example.com']);

    const purged = await inTransaction(app, () =>
      leads.purgeDeletedBefore(new Date('2026-02-01T00:00:00Z')),
    );
    expect(purged).toBe(1);
    expect(await prisma.lead.count()).toBe(1);
  });
});
