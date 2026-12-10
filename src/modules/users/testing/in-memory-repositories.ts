import { ConcurrencyError } from '@shared/domain/domain-error.js';
import { UserEvents } from '@shared/contracts/users/users.events.js';
import { createDomainEvent, type DomainEvent } from '@shared/domain/domain-event.js';
import type {
  InvitationDto,
  UserListCriteria,
  UsersReadModel,
} from '../application/ports/users-read-model.js';
import { toUserDto } from '../application/user-dto.mapper.js';
import { Invitation } from '../domain/invitation.entity.js';
import { normalizeEmail, User } from '../domain/user.entity.js';
import { UserEmailTakenError } from '../domain/user.errors.js';
import type { InvitationRepository, UserRepository } from '../domain/user.repository.js';
import { Paginated } from '@shared/application/pagination.js';

/**
 * In-memory adapters for unit tests: same contract as the Prisma ones
 * (version checks, soft delete, unique active email), no database. Events
 * "published" on save are collected in `published`.
 */
export class InMemoryUserRepository implements UserRepository {
  readonly published: DomainEvent[] = [];
  private readonly rows = new Map<string, User>();

  async findById(id: string): Promise<User | null> {
    const user = this.rows.get(id);
    return user && !user.isDeleted ? this.clone(user) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const wanted = normalizeEmail(email);
    const user = [...this.rows.values()].find((u) => u.email === wanted && !u.isDeleted);
    return user ? this.clone(user) : null;
  }

  async save(user: User): Promise<void> {
    const stored = this.rows.get(user.id);
    if (user.version === 0) {
      if (await this.findByEmail(user.email)) throw new UserEmailTakenError();
    } else if (!stored || stored.isDeleted || stored.version !== user.version) {
      throw new ConcurrencyError('User', user.id);
    }
    user.markPersisted(user.version + 1);
    this.published.push(...user.pullEvents());
    this.rows.set(user.id, this.clone(user));
  }

  /** Test helper: persist a user as if it already existed. */
  async seed(user: User): Promise<User> {
    await this.save(user);
    this.published.length = 0;
    return (await this.findById(user.id))!;
  }

  async purgeDeletedBefore(cutoff: Date, limit: number): Promise<string[]> {
    const ids = [...this.rows.values()]
      .filter((u) => u.deletedAt !== null && u.deletedAt < cutoff)
      .sort((a, b) => a.deletedAt!.getTime() - b.deletedAt!.getTime())
      .slice(0, limit)
      .map((u) => u.id);
    for (const userId of ids) {
      this.rows.delete(userId);
      this.published.push(createDomainEvent(UserEvents.purged, userId, { userId }));
    }
    return ids;
  }

  all(): User[] {
    return [...this.rows.values()];
  }

  private clone(user: User): User {
    return User.restore(
      user.id,
      {
        email: user.email,
        name: user.name,
        role: user.role,
        status: user.status,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        deletedAt: user.deletedAt,
      },
      user.version,
    );
  }
}

export class InMemoryInvitationRepository implements InvitationRepository {
  readonly published: DomainEvent[] = [];
  private readonly rows = new Map<string, Invitation>();

  async findById(id: string): Promise<Invitation | null> {
    const row = this.rows.get(id);
    return row ? this.clone(row) : null;
  }

  async findByTokenHash(tokenHash: string): Promise<Invitation | null> {
    const row = [...this.rows.values()].find((i) => i.tokenHash === tokenHash);
    return row ? this.clone(row) : null;
  }

  async findOpenByEmail(email: string): Promise<Invitation | null> {
    const wanted = normalizeEmail(email);
    const row = [...this.rows.values()].find(
      (i) => i.email === wanted && !i.acceptedAt && !i.revokedAt,
    );
    return row ? this.clone(row) : null;
  }

  async save(invitation: Invitation): Promise<void> {
    const stored = this.rows.get(invitation.id);
    if (invitation.version !== 0 && stored?.version !== invitation.version) {
      throw new ConcurrencyError('Invitation', invitation.id);
    }
    invitation.markPersisted(invitation.version + 1);
    this.published.push(...invitation.pullEvents());
    this.rows.set(invitation.id, this.clone(invitation));
  }

  async purgeClosedBefore(cutoff: Date): Promise<number> {
    const closed = [...this.rows.values()].filter((i) => {
      const closedAt = i.acceptedAt ?? i.revokedAt ?? (i.expiresAt < cutoff ? i.expiresAt : null);
      return closedAt !== null && closedAt < cutoff;
    });
    for (const invitation of closed) this.rows.delete(invitation.id);
    return closed.length;
  }

  all(): Invitation[] {
    return [...this.rows.values()];
  }

  private clone(invitation: Invitation): Invitation {
    return Invitation.restore(
      invitation.id,
      {
        email: invitation.email,
        role: invitation.role,
        tokenHash: invitation.tokenHash,
        invitedBy: invitation.invitedBy,
        expiresAt: invitation.expiresAt,
        acceptedAt: invitation.acceptedAt,
        revokedAt: invitation.revokedAt,
        userId: invitation.userId,
        createdAt: invitation.createdAt,
      },
      invitation.version,
    );
  }
}

/** Read model over the in-memory repositories (filters are not reimplemented). */
export class InMemoryUsersReadModel implements UsersReadModel {
  constructor(private readonly users: InMemoryUserRepository) {}

  async list(criteria: UserListCriteria) {
    const items = this.users
      .all()
      .filter((u) => !u.isDeleted)
      .map(toUserDto);
    return Paginated.of(items, items.length, criteria);
  }

  async findById(id: string) {
    const user = await this.users.findById(id);
    return user ? toUserDto(user) : null;
  }

  async findByEmail(email: string) {
    const user = await this.users.findByEmail(email);
    return user ? toUserDto(user) : null;
  }

  async listOpenInvitations(page: { page: number; limit: number }) {
    return Paginated.of<InvitationDto>([], 0, page);
  }
}
