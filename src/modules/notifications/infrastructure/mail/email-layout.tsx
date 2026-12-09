import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from '@react-email/components';
import type { ReactNode } from 'react';

/**
 * Shared frame for every email. Inline styles only: many mail clients ignore
 * <style> blocks. Brand colors live here.
 */
const colors = {
  background: '#f4f4f5',
  card: '#ffffff',
  text: '#18181b',
  muted: '#71717a',
  primary: '#18181b',
  primaryText: '#ffffff',
};

export function EmailLayout(props: { appName: string; preview: string; children: ReactNode }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{props.preview}</Preview>
      <Body
        style={{
          backgroundColor: colors.background,
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          margin: 0,
          padding: '32px 0',
        }}
      >
        <Container
          style={{
            backgroundColor: colors.card,
            borderRadius: 8,
            maxWidth: 480,
            padding: 32,
          }}
        >
          <Text style={{ color: colors.muted, fontSize: 14, fontWeight: 600, margin: 0 }}>
            {props.appName}
          </Text>
          {props.children}
          <Hr style={{ borderColor: colors.background, margin: '32px 0 16px' }} />
          <Text style={{ color: colors.muted, fontSize: 12, margin: 0 }}>
            You received this email because of an action on your {props.appName} account. If it
            wasn&apos;t you, you can ignore it.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export function EmailHeading({ children }: { children: ReactNode }) {
  return (
    <Heading as="h1" style={{ color: colors.text, fontSize: 22, margin: '24px 0 12px' }}>
      {children}
    </Heading>
  );
}

export function EmailText({ children }: { children: ReactNode }) {
  return <Text style={{ color: colors.text, fontSize: 15, lineHeight: '24px' }}>{children}</Text>;
}

export function EmailButton({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Section style={{ margin: '24px 0' }}>
      <Button
        href={href}
        style={{
          backgroundColor: colors.primary,
          borderRadius: 6,
          color: colors.primaryText,
          fontSize: 15,
          fontWeight: 600,
          padding: '12px 20px',
        }}
      >
        {children}
      </Button>
    </Section>
  );
}

export function EmailFallbackLink({ href }: { href: string }) {
  return (
    <Text style={{ color: colors.muted, fontSize: 12, wordBreak: 'break-all' }}>
      Or paste this link into your browser: {href}
    </Text>
  );
}
