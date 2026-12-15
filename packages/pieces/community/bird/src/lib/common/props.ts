import { HttpMethod } from '@activepieces/pieces-common';
import {
  DropdownState,
  DynamicPropsValue,
  Property,
} from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from './client';
import type {
  BirdAuthValue,
  BirdPage,
  BirdTemplate,
  BirdTemplateVersion,
} from './types';

function templateId<R extends boolean>({
  required,
  channel,
  displayName = 'Template',
  description = 'Choose a published template.',
}: PropParams<R> & { channel: BirdChannel }) {
  return Property.Dropdown({
    auth: birdAuth,
    displayName,
    description,
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Connect your Bird workspace first.',
        });
      }
      try {
        const templates: { label: string; value: string }[] = [];
        const seenCursors = new Set<string>();
        let cursor: string | undefined;
        for (let page = 0; page < 3; page++) {
          const response = await birdClient.request<BirdPage<BirdTemplate>>({
            auth,
            method: HttpMethod.GET,
            path: `/v1/${channel}/templates`,
            query: { limit: '100', starting_after: cursor },
          });
          for (const template of response.data ?? []) {
            if (!template.id || template.status !== 'active') {
              continue;
            }
            const name = template.name ?? template.id;
            const slug =
              template.slug && template.slug !== name ? ` (${template.slug})` : '';
            templates.push({
              label: `${name}${slug}`,
              value: template.id,
            });
          }
          cursor = response.next_cursor || undefined;
          if (!cursor || seenCursors.has(cursor)) {
            break;
          }
          seenCursors.add(cursor);
        }
        return {
          disabled: false,
          options: templates,
          placeholder: cursor
            ? 'Enter a template ID if it is not in this list.'
            : templates.length
            ? 'Choose a template'
            : 'No active templates found. Publish a template in Bird.',
        };
      } catch {
        return {
          disabled: false,
          options: [],
          placeholder:
            'Templates could not be loaded. Switch to a dynamic value to enter or map a template ID.',
        };
      }
    },
  });
}

function templateLanguage({
  channel,
}: {
  channel: BirdChannel;
}) {
  return Property.Dropdown({
    auth: birdAuth,
    displayName: 'Language',
    description: "Leave empty to send in the template's default language.",
    required: false,
    refreshers: ['templateId'],
    options: async ({ auth, templateId }) => {
      if (!auth) {
        return disabledOptions({ placeholder: 'Connect your Bird workspace first.' });
      }
      if (typeof templateId !== 'string' || templateId === '') {
        return disabledOptions({ placeholder: 'Choose a template first.' });
      }
      try {
        const template = await getTemplate({ auth, channel, templateId });
        return {
          disabled: false,
          options: (template.available_languages ?? []).map((language) => ({
            label:
              language === template.default_language
                ? `${language} (default)`
                : language,
            value: language,
          })),
          placeholder: 'Template default',
        };
      } catch {
        return disabledOptions({
          placeholder: 'Languages could not be loaded. The template default is used.',
        });
      }
    },
  });
}

function templateVariables({
  channel,
}: {
  channel: BirdChannel;
}) {
  return Property.DynamicProperties({
    auth: birdAuth,
    displayName: 'Template Variables',
    description: "Fill in the values for the template's placeholders.",
    required: true,
    refreshers: ['templateId'],
    props: async ({ auth, templateId }) => {
      if (!auth || typeof templateId !== 'string' || templateId === '') {
        return {};
      }
      const template = await getTemplate({ auth, channel, templateId });
      if (!template.live_version_id) {
        return {};
      }
      const version = await birdClient.request<BirdTemplateVersion>({
        auth,
        method: HttpMethod.GET,
        path: `/v1/${channel}/templates/${encodeURIComponent(templateId)}/versions/${encodeURIComponent(template.live_version_id)}`,
      });
      const fields: DynamicPropsValue = {};
      for (const variable of version.variables ?? []) {
        if (variable.system) {
          continue;
        }
        fields[variable.key] = Property.ShortText({
          displayName: variable.key,
          description:
            variable.constraint && variable.constraint !== 'Any value.'
              ? variable.constraint
              : undefined,
          required: variable.required ?? false,
        });
      }
      return fields;
    },
  });
}

function tags({
  displayName = 'Tags',
  description = 'Labels you can filter by later in the List actions. Up to 20.',
}: Omit<PropParams<false>, 'required'>) {
  return Property.Array({
    displayName,
    description,
    required: false,
    advanced: true,
    properties: {
      name: Property.ShortText({ displayName: 'Name', required: true }),
      value: Property.ShortText({ displayName: 'Value', required: true }),
    },
  });
}

function metadata<R extends boolean>({
  required,
  displayName = 'Metadata',
  description = 'Extra data saved with the message and returned when you get it.',
}: PropParams<R>) {
  return Property.Object({ displayName, description, required, advanced: true });
}

function idempotencyKey<R extends boolean>({
  required,
  displayName = 'Idempotency Key',
  description = 'Reuse the same key when retrying, so Bird sends only once.',
}: PropParams<R>) {
  return Property.ShortText({ displayName, description, required, advanced: true });
}

function yesNo<R extends boolean>({
  required,
  displayName,
  description,
  advanced = false,
}: PropParams<R> & { displayName: string; advanced?: boolean }) {
  return Property.StaticDropdown({
    displayName,
    description,
    required,
    advanced,
    options: {
      options: [
        { label: 'Yes', value: true },
        { label: 'No', value: false },
      ],
    },
  });
}

function messageId<R extends boolean>({
  required,
  displayName = 'Message ID',
  description = 'Map the ID from a Send step.',
}: PropParams<R>) {
  return Property.ShortText({ displayName, description, required });
}

function verifyEmail<R extends boolean>({
  required,
  displayName = 'Recipient Email',
  description = 'Fill in an email, a phone number, or both. Use the same values in every verification step.',
}: PropParams<R>) {
  return Property.ShortText({ displayName, description, required });
}

function verifyPhoneNumber<R extends boolean>({
  required,
  displayName = 'Recipient Phone Number',
  description = 'With country code, for example +14155550100.',
}: PropParams<R>) {
  return Property.ShortText({ displayName, description, required });
}

function limit<R extends boolean>({
  required,
  displayName = 'Page Size',
  description = 'How many messages to return, up to 100.',
}: PropParams<R>) {
  return Property.Number({
    displayName,
    description,
    required,
    defaultValue: 25,
    min: 1,
    max: 100,
    step: 1,
    display: 'stepper',
  });
}

function startingAfter<R extends boolean>({
  required,
  displayName = 'Next Page Cursor',
  description = 'Map Next cursor from an earlier List step to get the next page.',
}: PropParams<R>) {
  return Property.ShortText({
    displayName,
    description,
    required,
    advanced: true,
    placeholder: 'Map Next cursor from a List step',
  });
}

function endingBefore<R extends boolean>({
  required,
  displayName = 'Previous Page Cursor',
  description = 'Map Previous cursor from an earlier List step to get the previous page.',
}: PropParams<R>) {
  return Property.ShortText({
    displayName,
    description,
    required,
    advanced: true,
    placeholder: 'Map Previous cursor from a List step',
  });
}

function createdAfter<R extends boolean>({
  required,
  displayName = 'Created After',
  description = 'Only messages created at or after this time.',
}: PropParams<R>) {
  return Property.DateTime({ displayName, description, required });
}

function createdBefore<R extends boolean>({
  required,
  displayName = 'Created Before',
  description = 'Only messages created before this time.',
}: PropParams<R>) {
  return Property.DateTime({ displayName, description, required });
}

function tagFilter<R extends boolean>({
  required,
  displayName = 'Tag',
  description = 'Enter a tag name, or name:value for an exact tag.',
}: PropParams<R>) {
  return Property.Array({
    displayName,
    description,
    required,
    advanced: true,
  });
}

function emailEnvelope() {
  const recipientProperties = {
    email: Property.ShortText({ displayName: 'Email', required: true }),
    name: Property.ShortText({ displayName: 'Name', required: false }),
  };
  return {
    from: Property.ShortText({
      displayName: 'From',
      description:
        'Sender address on a domain verified in Bird, as a plain email (jane@acme.com) or with a display name (Jane <jane@acme.com>).',
      required: true,
    }),
    to: Property.Array({
      displayName: 'To',
      required: true,
      properties: recipientProperties,
    }),
    cc: Property.Array({
      displayName: 'CC',
      required: false,
      properties: recipientProperties,
    }),
    bcc: Property.Array({
      displayName: 'BCC',
      required: false,
      properties: recipientProperties,
    }),
    replyTo: Property.Array({
      displayName: 'Reply To',
      required: false,
      properties: recipientProperties,
    }),
    attachments: Property.Array({
      displayName: 'Attachments',
      description: 'Files to attach, up to 20 per message.',
      required: false,
      properties: {
        file: Property.File({
          displayName: 'File',
          description: 'Enter a file URL or map a file from an earlier step.',
          required: true,
        }),
        filename: Property.ShortText({
          displayName: 'Filename',
          description: "Leave blank to use the file's name.",
          required: false,
        }),
        contentType: Property.ShortText({
          displayName: 'Content Type',
          description: 'Leave empty to detect it from the file, or enter one like application/pdf.',
          required: false,
        }),
        contentId: Property.ShortText({
          displayName: 'Content ID',
          description:
            'Only for images shown inside the HTML body: reference them there as cid:<this value>.',
          required: false,
        }),
      },
    }),
    category: Property.StaticDropdown({
      displayName: 'Category',
      description: 'Marketing emails respect unsubscribes; transactional ones do not.',
      required: false,
      options: {
        options: [
          { label: 'Marketing', value: 'marketing' },
          { label: 'Transactional', value: 'transactional' },
        ],
      },
    }),
    scheduledAt: Property.DateTime({
      displayName: 'Send At',
      description: 'Leave empty to send now.',
      required: false,
    }),
    trackOpens: yesNo({
      displayName: 'Track Opens',
      description: 'Leave empty to use the workspace setting.',
      required: false,
      advanced: true,
    }),
    trackClicks: yesNo({
      displayName: 'Track Clicks',
      description: 'Leave empty to use the workspace setting.',
      required: false,
      advanced: true,
    }),
    tags: tags({}),
    metadata: metadata({ required: false }),
    idempotencyKey: idempotencyKey({ required: false }),
    headers: Property.Object({
      displayName: 'Headers',
      description:
        'Custom email headers, for example References, In-Reply-To or your own X-* headers.',
      required: false,
      advanced: true,
    }),
    ipPoolId: Property.ShortText({
      displayName: 'IP Pool ID',
      description:
        'ID of the IP pool to send from (ipp_ prefix), or ipp_shared for the shared pool.',
      required: false,
      advanced: true,
    }),
  };
}

async function getTemplate({
  auth,
  channel,
  templateId,
}: {
  auth: BirdAuthValue;
  channel: BirdChannel;
  templateId: string;
}): Promise<BirdTemplate> {
  return await birdClient.request<BirdTemplate>({
    auth,
    method: HttpMethod.GET,
    path: `/v1/${channel}/templates/${encodeURIComponent(templateId)}`,
  });
}

function disabledOptions({
  placeholder,
}: {
  placeholder: string;
}): DropdownState<never> {
  return { disabled: true, options: [], placeholder };
}

export const birdProps = {
  templateId,
  templateLanguage,
  templateVariables,
  emailEnvelope,
  tags,
  metadata,
  idempotencyKey,
  yesNo,
  messageId,
  verifyEmail,
  verifyPhoneNumber,
  limit,
  startingAfter,
  endingBefore,
  createdAfter,
  createdBefore,
  tagFilter,
};

type BirdChannel = 'email' | 'sms' | 'whatsapp';

export type PropParams<R extends boolean> = {
  required: R;
  displayName?: string;
  description?: string;
};
