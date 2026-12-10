import {
  type LeadCreatedPayload,
  type LeadDeletedPayload,
  LeadEvents,
  type LeadStatus,
  type LeadStatusChangedPayload,
} from '@shared/contracts/leads/leads.events.js';
import { AggregateRoot } from '@shared/domain/aggregate-root.js';
import { createDomainEvent } from '@shared/domain/domain-event.js';
import { newId } from '@shared/utils/id.js';
import { LeadDeletedError } from './lead.errors.js';

export type LeadUtm = Partial<
  Record<'source' | 'medium' | 'campaign' | 'term' | 'content', string>
>;

export interface LeadProps {
  name: string;
  email: string;
  company: string | null;
  message: string;
  locale: string;
  /** Path of the page the form was sent from. */
  source: string | null;
  utm: LeadUtm;
  /** The visitor's IP and browser, as forwarded by the website (spam checks). */
  ip: string | null;
  userAgent: string | null;
  status: LeadStatus;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export type NewLead = Pick<LeadProps, 'name' | 'email' | 'message' | 'locale'> &
  Partial<Pick<LeadProps, 'company' | 'source' | 'utm' | 'ip' | 'userAgent'>>;

/**
 * An enquiry from the website's contact form, triaged by the team
 * (`new` → `contacted` → `closed`). Plain TypeScript: no Nest, no Prisma.
 */
export class Lead extends AggregateRoot {
  private constructor(
    id: string,
    private props: LeadProps,
    version: number,
  ) {
    super(id, version);
  }

  static create(input: NewLead, now: Date = new Date()): Lead {
    const lead = new Lead(
      newId(),
      {
        name: input.name.trim(),
        email: input.email.trim().toLowerCase(),
        company: input.company?.trim() || null,
        message: input.message.trim(),
        locale: input.locale,
        source: input.source ?? null,
        utm: input.utm ?? {},
        ip: input.ip ?? null,
        userAgent: input.userAgent?.slice(0, 300) ?? null,
        status: 'new',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      0,
    );
    lead.recordEvent(
      createDomainEvent<LeadCreatedPayload>(LeadEvents.created, lead.id, {
        leadId: lead.id,
        locale: lead.props.locale,
        source: lead.props.source,
      }),
    );
    return lead;
  }

  /** Rebuilds a persisted aggregate; records no events. */
  static restore(id: string, props: LeadProps, version: number): Lead {
    return new Lead(id, { ...props, utm: { ...props.utm } }, version);
  }

  /** A copy of the state, for mappers and DTOs. */
  get snapshot(): Readonly<LeadProps> {
    return { ...this.props, utm: { ...this.props.utm } };
  }
  get status(): LeadStatus {
    return this.props.status;
  }
  get deletedAt(): Date | null {
    return this.props.deletedAt;
  }
  get isDeleted(): boolean {
    return this.props.deletedAt !== null;
  }

  changeStatus(status: LeadStatus, now: Date = new Date()): void {
    this.assertNotDeleted();
    if (status === this.props.status) return;
    const from = this.props.status;
    this.props = { ...this.props, status, updatedAt: now };
    this.recordEvent(
      createDomainEvent<LeadStatusChangedPayload>(LeadEvents.statusChanged, this.id, {
        leadId: this.id,
        from,
        to: status,
      }),
    );
  }

  /** Soft delete; purged later (PURGE_DELETED_AFTER_DAYS, ADR 0010). */
  delete(now: Date = new Date()): void {
    this.assertNotDeleted();
    this.props = { ...this.props, deletedAt: now, updatedAt: now };
    this.recordEvent(
      createDomainEvent<LeadDeletedPayload>(LeadEvents.deleted, this.id, { leadId: this.id }),
    );
  }

  private assertNotDeleted(): void {
    if (this.isDeleted) throw new LeadDeletedError(this.id);
  }
}
