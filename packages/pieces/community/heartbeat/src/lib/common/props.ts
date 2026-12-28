import { HttpMethod } from '@activepieces/pieces-common';
import { MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { heartbeatAuth } from '../auth';
import { heartbeatApi } from './client';

function idProp({ displayName, description, required }: IdPropParams) {
  return required
    ? Property.ShortText({ displayName, description, required: true })
    : Property.ShortText({ displayName, description, required: false });
}

function emailsProp({ displayName, description, required }: IdPropParams) {
  return required
    ? Property.Array({ displayName, description, required: true })
    : Property.Array({ displayName, description, required: false });
}

function idsProp({ displayName, description, required }: IdPropParams) {
  return required
    ? Property.Array({ displayName, description, required: true })
    : Property.Array({ displayName, description, required: false });
}

function limitProp({ max, defaultValue }: { max: number; defaultValue: number }) {
  return Property.Number({
    displayName: 'Limit',
    description: `How many items to return, up to ${max}.`,
    required: false,
    defaultValue,
  });
}

function startingAfterProp() {
  return Property.ShortText({
    displayName: 'Starting After',
    description: 'Next Cursor from the previous run. Empty: the first page.',
    required: false,
    advanced: true,
  });
}

function richTextProp({ displayName, required }: { displayName: string; required: boolean }) {
  const description = 'Plain text or basic HTML. Mention someone with @ and their user ID.';
  return required
    ? Property.LongText({ displayName, description, required: true })
    : Property.LongText({ displayName, description, required: false });
}

function authorProp({ displayName, advanced }: { displayName: string; advanced: boolean }) {
  return Property.ShortText({
    displayName,
    description: 'Admin user ID to post as. Empty: the admin who made the API key.',
    placeholder: '3f2b6c1e-8d4a-4f6b-9c1d-2e5a7b8c9d0e',
    required: false,
    advanced,
  });
}

function triStateProp({ displayName, description, width }: { displayName: string; description: string; width: 'half' | 'full' }) {
  return Property.StaticDropdown({
    displayName,
    description,
    required: false,
    width,
    defaultValue: 'unchanged',
    options: {
      disabled: false,
      options: [
        { label: 'Leave unchanged', value: 'unchanged' },
        { label: 'Yes', value: 'yes' },
        { label: 'No', value: 'no' },
      ],
    },
  });
}

async function loadOptions({ token, path, operation }: { token: string; path: string; operation: string }) {
  try {
    const items = heartbeatApi.recordList(
      await heartbeatApi.request<unknown>({ token, method: HttpMethod.GET, path, operation }),
    );
    return {
      disabled: false,
      options: items.flatMap((item) =>
        typeof item['id'] === 'string' ? [{ label: String(item['name'] ?? item['id']), value: item['id'] }] : [],
      ),
    };
  } catch (error) {
    const status = heartbeatApi.statusOf(error);
    const reason = status === 401 || status === 403
      ? 'The API key was rejected. Reconnect with a valid key.'
      : status === 429
        ? 'Heartbeat rate limit reached. Try again in a few seconds.'
        : `Could not load options from Heartbeat${status ? ` (${status})` : ''}.`;
    return { disabled: true, options: [], placeholder: reason };
  }
}

const roleDropdown = Property.Dropdown({
  auth: heartbeatAuth,
  displayName: 'Role',
  description: "The member's role in the community.",
  required: true,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return { disabled: true, options: [], placeholder: 'Please select a connection first.' };
    }
    return loadOptions({ token: auth.secret_text, path: '/roles', operation: 'list roles' });
  },
});

const groupsDropdown = Property.MultiSelectDropdown({
  auth: heartbeatAuth,
  displayName: 'Groups',
  description: 'Groups the member joins.',
  required: false,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return { disabled: true, options: [], placeholder: 'Please select a connection first.' };
    }
    return loadOptions({ token: auth.secret_text, path: '/groups', operation: 'list groups' });
  },
});

const messageNote = Property.MarkDown({
  value: 'Each line becomes a paragraph. Supported HTML: p, a, b, h1-h3, ul, li and br; other tags are removed, and text outside p, h1-h3 or ul blocks is dropped. Mentioned people are notified.',
  variant: MarkdownVariant.INFO,
});

export const heartbeatProps = {
  id: idProp,
  ids: idsProp,
  emails: emailsProp,
  limit: limitProp,
  startingAfter: startingAfterProp,
  richText: richTextProp,
  author: authorProp,
  triState: triStateProp,
  roleDropdown,
  groupsDropdown,
  messageNote,
};

type IdPropParams = { displayName: string; description: string; required: boolean };
