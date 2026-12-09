import { type InvitationCreatedPayload, UserEvents } from '@shared/contracts/users/users.events.js';
import { hashToken } from '@shared/utils/secure-token.js';
import { Invitation } from './invitation.entity.js';
import { InvalidInvitationError } from './user.errors.js';

const now = new Date('2026-12-01T00:00:00Z');
const issue = () =>
  Invitation.issue(
    { email: 'New@Example.com', role: 'moderator', invitedBy: 'admin-1', ttlHours: 72 },
    now,
  );

describe('Invitation', () => {
  it('stores only the token hash and sends the raw token in its event', () => {
    const { invitation, token } = issue();
    expect(invitation.tokenHash).toBe(hashToken(token));
    expect(invitation.tokenHash).not.toContain(token);
    expect(invitation.email).toBe('new@example.com');
    expect(invitation.expiresAt.toISOString()).toBe('2026-12-04T00:00:00.000Z');

    const [event] = invitation.pullEvents();
    expect(event?.type).toBe(UserEvents.invitationCreated);
    expect((event?.payload as InvitationCreatedPayload).token).toBe(token);
  });

  it('can be accepted once while pending', () => {
    const { invitation } = issue();
    invitation.accept('user-1', new Date('2026-12-02T00:00:00Z'));
    expect(invitation.userId).toBe('user-1');
    expect(invitation.isPending(now)).toBe(false);
    expect(() => invitation.accept('user-2', now)).toThrow(InvalidInvitationError);
  });

  it('cannot be accepted after expiry or revocation', () => {
    const expired = issue().invitation;
    expect(() => expired.accept('u', new Date('2026-12-05T00:00:00Z'))).toThrow(
      InvalidInvitationError,
    );

    const revoked = issue().invitation;
    revoked.revoke(now);
    expect(() => revoked.accept('u', now)).toThrow(InvalidInvitationError);
  });

  it('revokes idempotently', () => {
    const { invitation } = issue();
    invitation.pullEvents();
    invitation.revoke(now);
    invitation.revoke(now);
    expect(invitation.pullEvents().map((e) => e.type)).toEqual([UserEvents.invitationRevoked]);
  });
});
