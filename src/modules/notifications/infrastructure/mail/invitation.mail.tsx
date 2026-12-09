import { Inject, Injectable } from '@nestjs/common';
import type { Mailable, MailContent } from '@nestjs/mail';
import {
  frontendUrl,
  NOTIFICATIONS_SETTINGS,
  type NotificationsSettings,
} from '../../application/notifications-settings.js';
import {
  EmailButton,
  EmailFallbackLink,
  EmailHeading,
  EmailLayout,
  EmailText,
} from './email-layout.js';
import { renderEmail } from './render-email.js';

export interface InvitationMailData {
  token: string;
  role: string;
  expiresAt: string;
}

export function InvitationEmail(props: {
  appName: string;
  acceptUrl: string;
  role: string;
  expiresAt: string;
}) {
  return (
    <EmailLayout appName={props.appName} preview={`You've been invited to ${props.appName}`}>
      <EmailHeading>You&apos;re invited</EmailHeading>
      <EmailText>
        You&apos;ve been invited to join {props.appName} as <strong>{props.role}</strong>. Accept
        the invitation to create your account.
      </EmailText>
      <EmailButton href={props.acceptUrl}>Accept invitation</EmailButton>
      <EmailText>This invitation expires on {props.expiresAt}.</EmailText>
      <EmailFallbackLink href={props.acceptUrl} />
    </EmailLayout>
  );
}

/** Links to the frontend page `/accept-invite?token=...`. */
@Injectable()
export class InvitationMail implements Mailable<InvitationMailData> {
  constructor(@Inject(NOTIFICATIONS_SETTINGS) private readonly settings: NotificationsSettings) {}

  async render(data: InvitationMailData): Promise<MailContent> {
    const { html, text } = await renderEmail(
      <InvitationEmail
        appName={this.settings.appName}
        acceptUrl={frontendUrl(this.settings, '/accept-invite', { token: data.token })}
        role={data.role}
        expiresAt={new Date(data.expiresAt).toUTCString()}
      />,
    );
    return { subject: `You've been invited to ${this.settings.appName}`, html, text };
  }
}
