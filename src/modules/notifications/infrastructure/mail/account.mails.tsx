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

export interface TokenLinkMailData {
  name: string;
  token: string;
  expiresAt: string;
}

function ActionEmail(props: {
  appName: string;
  preview: string;
  heading: string;
  greeting: string;
  body: string;
  action: string;
  url: string;
  expiresAt: string;
}) {
  return (
    <EmailLayout appName={props.appName} preview={props.preview}>
      <EmailHeading>{props.heading}</EmailHeading>
      <EmailText>{props.greeting}</EmailText>
      <EmailText>{props.body}</EmailText>
      <EmailButton href={props.url}>{props.action}</EmailButton>
      <EmailText>This link expires on {props.expiresAt} and can be used once.</EmailText>
      <EmailFallbackLink href={props.url} />
    </EmailLayout>
  );
}

abstract class TokenLinkMail implements Mailable<TokenLinkMailData> {
  protected abstract readonly path: string;
  /** Extra query parameters on the link (besides `token`). */
  protected readonly linkQuery: Record<string, string> = {};
  protected abstract copy(appName: string): {
    subject: string;
    heading: string;
    body: string;
    action: string;
  };

  constructor(@Inject(NOTIFICATIONS_SETTINGS) protected readonly settings: NotificationsSettings) {}

  async render(data: TokenLinkMailData): Promise<MailContent> {
    const copy = this.copy(this.settings.appName);
    const { html, text } = await renderEmail(
      <ActionEmail
        appName={this.settings.appName}
        preview={copy.subject}
        heading={copy.heading}
        greeting={`Hi ${data.name},`}
        body={copy.body}
        action={copy.action}
        url={frontendUrl(this.settings, this.path, { ...this.linkQuery, token: data.token })}
        expiresAt={new Date(data.expiresAt).toUTCString()}
      />,
    );
    return { subject: copy.subject, html, text };
  }
}

/** Frontend page: `/reset-password?token=...` */
@Injectable()
export class PasswordResetMail extends TokenLinkMail {
  protected readonly path = '/reset-password';
  protected copy(appName: string) {
    return {
      subject: `Reset your ${appName} password`,
      heading: 'Reset your password',
      body: 'Someone asked to reset the password of your account. If it was you, choose a new password below. Otherwise you can ignore this email — your password stays the same.',
      action: 'Choose a new password',
    };
  }
}

/** Frontend page: `/reset-password?token=...&setup=1` (same page, different wording). */
@Injectable()
export class PasswordSetupMail extends TokenLinkMail {
  protected readonly path = '/reset-password';
  protected override readonly linkQuery = { setup: '1' };
  protected copy(appName: string) {
    return {
      subject: `Your ${appName} account is ready`,
      heading: 'Set your password',
      body: `An administrator created a ${appName} account for you. Choose a password to sign in.`,
      action: 'Set my password',
    };
  }
}

/** Frontend page: `/verify-email?token=...` */
@Injectable()
export class EmailVerificationMail extends TokenLinkMail {
  protected readonly path = '/verify-email';
  protected copy(appName: string) {
    return {
      subject: `Confirm your email for ${appName}`,
      heading: 'Confirm your email address',
      body: `Thanks for signing up to ${appName}. Confirm your email address to activate your account.`,
      action: 'Confirm email',
    };
  }
}
