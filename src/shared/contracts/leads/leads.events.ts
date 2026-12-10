/**
 * Outbox topics published by the `leads` module, with their payloads.
 * Plain data: other modules (and, after an extraction, other services)
 * consume them. Add fields, never rename or remove them.
 *
 * Payloads carry no personal data (name, email, message): events end up in
 * the outbox and the audit log.
 */
export const LeadEvents = {
  created: 'leads.lead-created',
  statusChanged: 'leads.lead-status-changed',
  deleted: 'leads.lead-deleted',
} as const;

export const LEAD_STATUSES = ['new', 'contacted', 'closed'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export interface LeadCreatedPayload {
  leadId: string;
  locale: string;
  source: string | null;
}

export interface LeadStatusChangedPayload {
  leadId: string;
  from: LeadStatus;
  to: LeadStatus;
}

export interface LeadDeletedPayload {
  leadId: string;
}
