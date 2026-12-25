import { authkeyClient, AUTHKEY_CONSOLE_URL } from './client';
import { RESERVED_PARAMS } from './input';

async function list({
  apiKey,
  channel,
}: {
  apiKey: string;
  channel: AuthkeyChannel;
}): Promise<AuthkeyTemplate[]> {
  const response = await authkeyClient.postJson({
    apiKey,
    url: AUTHKEY_TEMPLATES_URL,
    body: { channel },
  });
  const templates = extractRows({ data: response })
    .map((row) => toTemplate({ row, channel }))
    .filter((template): template is AuthkeyTemplate => template !== undefined);
  return templates.filter(
    (template, index) => templates.findIndex((other) => other.key === template.key) === index
  );
}

async function find({
  apiKey,
  channel,
  key,
}: {
  apiKey: string;
  channel: AuthkeyChannel;
  key: string;
}): Promise<AuthkeyTemplate | undefined> {
  const templates = await list({ apiKey, channel });
  return templates.find((template) => template.key === key);
}

function variables({ body }: { body: string }): TemplateVariable[] {
  const matches = Array.from(body.matchAll(PLACEHOLDER_PATTERN)).map((match) => ({
    raw: match[0],
    name: (match[1] ?? match[2] ?? '').trim(),
  }));
  const named = matches.filter(
    ({ name }) =>
      name !== '' &&
      name.toLowerCase() !== OTP_PLACEHOLDER &&
      !RESERVED_PARAMS.includes(name.toLowerCase())
  );
  const withKeys = named.map(({ raw, name }, index) => {
    if (name.toLowerCase() !== POSITIONAL_PLACEHOLDER) {
      return { key: name, label: `Variable ${raw}` };
    }
    const position = named.slice(0, index + 1).filter((item) => item.name.toLowerCase() === POSITIONAL_PLACEHOLDER).length;
    return { key: `var${position}`, label: `Variable ${position} ({#var#})` };
  });
  return withKeys.filter((variable, index) => withKeys.findIndex((other) => other.key === variable.key) === index);
}

function hasOtpPlaceholder({ body }: { body: string }): boolean {
  return /\{#\s*2fa\s*#\}/i.test(body);
}

function collectVariables({ fields }: { fields: unknown }): Record<string, unknown> {
  if (!isRecord(fields)) {
    return {};
  }
  const manual = isRecord(fields[MANUAL_VARIABLES_KEY]) ? fields[MANUAL_VARIABLES_KEY] : {};
  const detected = Object.fromEntries(
    Object.entries(fields)
      .filter(([key]) => key.startsWith(VARIABLE_PREFIX))
      .map(([key, value]) => [key.slice(VARIABLE_PREFIX.length), value])
  );
  return { ...manual, ...detected };
}

function extractRows({ data }: { data: unknown }): Record<string, unknown>[] {
  if (Array.isArray(data)) {
    return data.filter(isRecord);
  }
  if (!isRecord(data)) {
    return [];
  }
  for (const key of LIST_KEYS) {
    const rows = extractRows({ data: data[key] });
    if (rows.length > 0) {
      return rows;
    }
  }
  return [];
}

function toTemplate({
  row,
  channel,
}: {
  row: Record<string, unknown>;
  channel: AuthkeyChannel;
}): AuthkeyTemplate | undefined {
  const id = firstText({ row, keys: [ID_KEY_BY_CHANNEL[channel], ...ID_KEYS] });
  if (!id) {
    return undefined;
  }
  const name = firstText({ row, keys: NAME_KEYS });
  return {
    key: id,
    label: name ? `${name} (${id})` : id,
    name: name || id,
    body: firstText({ row, keys: BODY_KEYS }),
  };
}

function firstText({ row, keys }: { row: Record<string, unknown>; keys: string[] }): string {
  const found = keys
    .map((key) => row[key])
    .find((value) => (typeof value === 'string' || typeof value === 'number') && String(value).trim() !== '');
  return found === undefined ? '' : String(found).trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const AUTHKEY_TEMPLATES_URL = `${AUTHKEY_CONSOLE_URL}/restapi/getAllTemplate.php`;
const PLACEHOLDER_PATTERN = /\{#\s*([^#{}]+?)\s*#\}|\{\{\s*([^{}]+?)\s*\}\}/g;
const POSITIONAL_PLACEHOLDER = 'var';
const OTP_PLACEHOLDER = '2fa';
const LIST_KEYS = ['templates', 'data', 'results', 'template', 'templatesData'];
const NAME_KEYS = ['temp_name', 'template_name', 'templateName', 'name', 'title', 'subject'];
const BODY_KEYS = ['temp_body', 'template_body', 'email_body', 'html', 'body', 'content', 'message'];
const ID_KEYS = ['template_id', 'templateId', 'wid', 'sid', 'mid', 'vid', 'id', '_id'];
const ID_KEY_BY_CHANNEL: Record<AuthkeyChannel, string> = {
  sms: 'sid',
  whatsapp: 'wid',
  voice: 'vid',
  email: 'mid',
};

export const authkeyTemplates = { list, find, variables, hasOtpPlaceholder, collectVariables };

export const VARIABLE_PREFIX = 'var_';
export const MANUAL_VARIABLES_KEY = 'manual';

export type AuthkeyChannel = 'sms' | 'whatsapp' | 'voice' | 'email';

export type AuthkeyTemplate = {
  key: string;
  label: string;
  name: string;
  body: string;
};

export type TemplateVariable = {
  key: string;
  label: string;
};
