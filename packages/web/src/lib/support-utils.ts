function mailHref({ subject }: { subject: string }): string {
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
}

const SUPPORT_EMAIL = 'support@activepieces.com';

export const supportUtils = { mailHref };
