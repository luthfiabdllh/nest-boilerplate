import { UserEvents } from '@shared/contracts/users/users.events.js';
import { isUuidV7 } from '@shared/utils/id.js';
import { User } from './user.entity.js';
import { InvalidUserNameError, UserDeletedError } from './user.errors.js';

const newUser = () =>
  User.create(
    { email: '  Ada@Example.COM ', name: ' Ada Lovelace ', role: 'user', status: 'active' },
    'admin',
  );

describe('User', () => {
  it('is created with a v7 id, normalized fields and a user-created event', () => {
    const user = newUser();
    expect(isUuidV7(user.id)).toBe(true);
    expect(user.email).toBe('ada@example.com');
    expect(user.name).toBe('Ada Lovelace');
    expect(user.version).toBe(0);

    const [event] = user.pullEvents();
    expect(event).toMatchObject({
      type: UserEvents.created,
      aggregateId: user.id,
      payload: { email: 'ada@example.com', role: 'user', origin: 'admin' },
    });
  });

  it('rejects invalid names', () => {
    expect(() =>
      User.create({ email: 'a@b.co', name: ' A ', role: 'user', status: 'active' }, 'admin'),
    ).toThrow(InvalidUserNameError);
    expect(() => newUser().rename('x'.repeat(101))).toThrow(InvalidUserNameError);
  });

  it('records an event only when something actually changes', () => {
    const user = newUser();
    user.pullEvents();

    user.rename('Ada Lovelace');
    user.changeRole('user');
    user.changeStatus('active');
    expect(user.domainEvents).toHaveLength(0);

    user.rename('Ada King');
    user.changeRole('moderator');
    user.changeStatus('inactive');
    expect(user.pullEvents().map((e) => [e.type, e.payload])).toEqual([
      [
        UserEvents.profileUpdated,
        { userId: user.id, name: { from: 'Ada Lovelace', to: 'Ada King' } },
      ],
      [UserEvents.roleChanged, { userId: user.id, from: 'user', to: 'moderator' }],
      [UserEvents.statusChanged, { userId: user.id, from: 'active', to: 'inactive' }],
    ]);
  });

  it('cannot change after being deleted', () => {
    const user = newUser();
    user.delete();
    expect(user.isDeleted).toBe(true);
    expect(user.pullEvents().at(-1)?.type).toBe(UserEvents.deleted);
    expect(() => user.rename('New Name')).toThrow(UserDeletedError);
    expect(() => user.delete()).toThrow(UserDeletedError);
  });
});
