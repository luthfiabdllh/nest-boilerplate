/** Provided from configuration in `notifications.module.ts`. */
export interface NotificationsSettings {
  appName: string;
  /** Frontend base URL: links in emails point to pages of the Next.js app. */
  appUrl: string;
}

export const NOTIFICATIONS_SETTINGS = Symbol('NotificationsSettings');

/** Builds a link to a frontend page, e.g. `frontendUrl(settings, '/accept-invite', { token })`. */
export function frontendUrl(
  settings: NotificationsSettings,
  path: string,
  query: Record<string, string> = {},
): string {
  const url = new URL(path, settings.appUrl);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  return url.toString();
}
