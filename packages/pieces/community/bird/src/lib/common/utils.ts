import { z } from 'zod';
import type { BirdTag } from './types';

function text(value: string | null | undefined): string | undefined {
  return value === null || value === undefined || value === ''
    ? undefined
    : value;
}

function requiredText({
  value,
  label,
}: {
  value: string | null | undefined;
  label: string;
}): string {
  const result = text(value);
  if (result === undefined) {
    throw new Error(`${label} is required.`);
  }
  return result;
}

function object(
  value: Record<string, unknown> | null | undefined
): Record<string, unknown> | undefined {
  return value && Object.keys(value).length > 0 ? value : undefined;
}

function rows<T>({
  value,
  schema,
  label,
}: {
  value: unknown[] | null | undefined;
  schema: z.ZodType<T>;
  label: string;
}): T[] | undefined {
  if (!value || value.length === 0) {
    return undefined;
  }
  const parsed = z.array(schema).safeParse(value);
  if (!parsed.success) {
    throw new Error(`${label}: fill in the required fields in each row.`);
  }
  return parsed.data;
}

function tags({
  value,
}: {
  value: unknown[] | null | undefined;
}): BirdTag[] | undefined {
  return rows({
    value,
    schema: z.object({ name: z.string().min(1), value: z.string().min(1) }),
    label: 'Tags',
  });
}

function textList({
  value,
}: {
  value: unknown[] | null | undefined;
}): string[] | undefined {
  const items = (value ?? []).filter(
    (item) => item !== null && item !== undefined && item !== ''
  );
  if (items.length === 0) {
    return undefined;
  }
  const parsed = z.array(z.string()).safeParse(items);
  if (!parsed.success) {
    throw new Error('Filters must contain text values.');
  }
  return parsed.data;
}

function templateReference({
  templateId,
  language,
}: {
  templateId: string | undefined;
  language: string | null | undefined;
}): { id: string; language?: string } {
  const lang = text(language);
  return {
    id: requiredText({ value: templateId, label: 'Template' }),
    ...(lang ? { language: lang } : {}),
  };
}

function templateValues({
  value,
}: {
  value: Record<string, unknown> | null | undefined;
}): Record<string, string> | undefined {
  const entries = Object.entries(value ?? {}).flatMap(([key, item]) => {
    if (item === null || item === undefined || item === '') {
      return [];
    }
    return [[key, typeof item === 'string' ? item : JSON.stringify(item)]];
  });
  return entries.length ? Object.fromEntries(entries) : undefined;
}

function emailEnvelope({
  props,
}: {
  props: EmailEnvelopeProps;
}): Record<string, unknown> {
  return {
    from: props.from,
    to: emailRecipients({ value: props.to, label: 'To' }),
    cc: emailRecipients({ value: props.cc, label: 'CC' }),
    bcc: emailRecipients({ value: props.bcc, label: 'BCC' }),
    reply_to: emailRecipients({ value: props.replyTo, label: 'Reply to' }),
    attachments: emailAttachments({ value: props.attachments }),
    category: text(props.category),
    scheduled_at: text(props.scheduledAt),
    track_opens: props.trackOpens ?? undefined,
    track_clicks: props.trackClicks ?? undefined,
    tags: tags({ value: props.tags }),
    metadata: object(props.metadata),
    headers: object(props.headers),
    ip_pool_id: text(props.ipPoolId),
  };
}

function emailRecipients({
  value,
  label,
}: {
  value: unknown[] | undefined;
  label: string;
}): { email: string; name?: string }[] | undefined {
  return rows({
    value,
    label,
    schema: z.object({
      email: z.string().min(1),
      name: z.string().nullish(),
    }),
  })?.map(({ email, name }) => ({ email, ...(name ? { name } : {}) }));
}

function emailAttachments({
  value,
}: {
  value: unknown[] | undefined;
}): Record<string, string>[] | undefined {
  return rows({
    value,
    label: 'Attachments',
    schema: z.object({
      file: z.object({ filename: z.string(), base64: z.string() }),
      filename: z.string().nullish(),
      contentType: z.string().nullish(),
      contentId: z.string().nullish(),
    }),
  })?.map(({ file, filename, contentType, contentId }) => ({
    content: file.base64,
    filename: filename || file.filename,
    ...(contentType ? { content_type: contentType } : {}),
    ...(contentId ? { content_id: contentId } : {}),
  }));
}

function jsonArray({
  value,
  label,
}: {
  value: unknown;
  label: string;
}): unknown[] | undefined {
  if (Array.isArray(value)) {
    return value.length ? value : undefined;
  }
  if (
    value === undefined ||
    value === null ||
    value === '' ||
    (typeof value === 'object' && Object.keys(value).length === 0)
  ) {
    return undefined;
  }
  throw new Error(`${label} must be a JSON array.`);
}

function verificationRecipient({
  email,
  phoneNumber,
}: {
  email: string | undefined;
  phoneNumber: string | undefined;
}): { email?: string; phone_number?: string } {
  const recipient = {
    email: text(email),
    phone_number: text(phoneNumber),
  };
  if (!recipient.email && !recipient.phone_number) {
    throw new Error('Enter an email address, a phone number, or both.');
  }
  return recipient;
}

function idempotencyHeaders({
  key,
}: {
  key: string | null | undefined;
}): Record<string, string> {
  const value = text(key);
  return value === undefined ? {} : { 'Idempotency-Key': value };
}

export const birdUtils = {
  text,
  requiredText,
  object,
  rows,
  tags,
  textList,
  templateReference,
  templateValues,
  emailEnvelope,
  jsonArray,
  verificationRecipient,
  idempotencyHeaders,
};

type EmailEnvelopeProps = {
  from: string;
  to?: unknown[];
  cc?: unknown[];
  bcc?: unknown[];
  replyTo?: unknown[];
  attachments?: unknown[];
  category?: string;
  scheduledAt?: string;
  trackOpens?: boolean;
  trackClicks?: boolean;
  tags?: unknown[];
  metadata?: Record<string, unknown>;
  headers?: Record<string, unknown>;
  ipPoolId?: string;
};
