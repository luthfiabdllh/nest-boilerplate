import { UserEvents } from '@shared/contracts/users/users.events.js';
import { toAuditEntry } from './audit-entry.js';

describe('toAuditEntry', () => {
  it('maps the event and its request metadata', () => {
    const entry = toAuditEntry({
      eventId: 'e-1',
      type: UserEvents.roleChanged,
      aggregateId: 'u-1',
      occurredAt: '2026-12-01T10:00:00.000Z',
      payload: { userId: 'u-1', from: 'user', to: 'admin' },
      metadata: { actorId: 'a-1', requestId: 'r-1', ip: '10.0.0.1', userAgent: 'curl' },
    });
    expect(entry).toEqual({
      id: 'e-1',
      occurredAt: new Date('2026-12-01T10:00:00.000Z'),
      action: 'users.user-role-changed',
      entityType: 'user',
      entityId: 'u-1',
      actorId: 'a-1',
      metadata: { userId: 'u-1', from: 'user', to: 'admin' },
      ip: '10.0.0.1',
      userAgent: 'curl',
      requestId: 'r-1',
    });
  });

  it('never copies secrets into the audit trail', () => {
    const entry = toAuditEntry({
      eventId: 'e-2',
      type: UserEvents.invitationCreated,
      aggregateId: 'i-1',
      occurredAt: '2026-12-01T10:00:00.000Z',
      payload: { invitationId: 'i-1', email: 'x@y.z', token: 'SECRET', resetCode: '123' },
      metadata: {},
    });
    expect(entry.entityType).toBe('invitation');
    expect(entry.metadata).toEqual({ invitationId: 'i-1', email: 'x@y.z' });
    expect(entry.actorId).toBeNull();
  });
});
