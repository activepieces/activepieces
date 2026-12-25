import { InputPropertyMap, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { authkeyAuth } from '../auth';
import {
  AuthkeyChannel,
  AuthkeyTemplate,
  authkeyTemplates,
  MANUAL_VARIABLES_KEY,
  VARIABLE_PREFIX,
} from './templates';

function dropdown<R extends boolean>({
  channel,
  displayName,
  description,
  required,
  otpOnly = false,
}: {
  channel: AuthkeyChannel;
  displayName: string;
  description: string;
  required: R;
  otpOnly?: boolean;
}) {
  return Property.Dropdown<string, R, typeof authkeyAuth>({
    auth: authkeyAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Connect your Authkey account first' };
      }
      const loaded = await loadTemplates({ apiKey: auth.secret_text, channel });
      if (loaded.error) {
        return { disabled: true, options: [], placeholder: loaded.error };
      }
      const otpTemplates = loaded.templates.filter((template) => authkeyTemplates.hasOtpPlaceholder({ body: template.body }));
      const templates = otpOnly && otpTemplates.length > 0 ? otpTemplates : loaded.templates;
      if (templates.length === 0) {
        return {
          disabled: true,
          options: [],
          placeholder: `No ${CHANNEL_LABELS[channel]} templates found in your Authkey account. Create one in the Authkey console first.`,
        };
      }
      return {
        disabled: false,
        options: templates.map((template) => ({ label: template.label, value: template.key })),
      };
    },
  });
}

function details({
  channel,
  refresher,
  displayName,
}: {
  channel: AuthkeyChannel;
  refresher: string;
  displayName: string;
}) {
  return Property.DynamicProperties({
    auth: authkeyAuth,
    displayName,
    required: false,
    refreshers: [refresher],
    props: async (propsValue) => {
      const auth = propsValue.auth;
      const key = propsValue[refresher];
      if (!auth || typeof key !== 'string' || !key) {
        return {};
      }
      const loaded = await loadTemplates({ apiKey: auth.secret_text, channel });
      const found = loaded.templates.find((template) => template.key === key);
      const variables = found ? authkeyTemplates.variables({ body: found.body }) : [];
      const variableProps: InputPropertyMap = Object.fromEntries(
        variables.map((variable) => [
          `${VARIABLE_PREFIX}${variable.key}`,
          Property.ShortText({ displayName: variable.label, required: true }),
        ])
      );
      const manualProps: InputPropertyMap =
        variables.length === 0
          ? {
              [MANUAL_VARIABLES_KEY]: Property.Object({
                displayName: 'Template Variables',
                description:
                  'Only if your template has variables that were not detected above. One entry per variable, named without the {# #} brackets, for example name = Rahul.',
                required: false,
              }),
            }
          : {};
      return {
        preview: Property.MarkDown({
          value: previewMarkdown({ channel, template: found, error: loaded.error }),
          variant: found ? MarkdownVariant.INFO : MarkdownVariant.WARNING,
        }),
        ...variableProps,
        ...manualProps,
      };
    },
  });
}

async function loadTemplates({
  apiKey,
  channel,
}: {
  apiKey: string;
  channel: AuthkeyChannel;
}): Promise<{ templates: AuthkeyTemplate[]; error?: string }> {
  try {
    return { templates: await authkeyTemplates.list({ apiKey, channel }) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { templates: [], error: `Could not load templates from Authkey. ${reason}` };
  }
}

function previewMarkdown({
  channel,
  template,
  error,
}: {
  channel: AuthkeyChannel;
  template: AuthkeyTemplate | undefined;
  error: string | undefined;
}): string {
  if (error) {
    return error;
  }
  if (!template) {
    return 'This template was not found in your Authkey account. Pick the template again.';
  }
  const text =
    channel === 'email'
      ? template.body.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
      : template.body;
  if (!text) {
    return '**Template Preview**\n\nNo preview is available for this template.';
  }
  const shortened = text.length > PREVIEW_LIMIT ? `${text.slice(0, PREVIEW_LIMIT)}…` : text;
  const escaped = shortened
    .replace(/[\\`*_[\]<>]/g, '\\$&')
    .replace(/{{/g, '{ {')
    .replace(/}}/g, '} }')
    .replace(/\r?\n/g, '  \n');
  return `**Template Preview**\n\n${escaped}`;
}

const PREVIEW_LIMIT = 1500;
const CHANNEL_LABELS: Record<AuthkeyChannel, string> = {
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  voice: 'voice',
  email: 'email',
};

export const authkeyTemplateProps = { dropdown, details };
