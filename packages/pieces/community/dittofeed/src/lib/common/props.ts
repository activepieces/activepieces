import { Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { dittofeedAuth } from '../auth';
import { dittofeedClient } from './client';

function noAdminKey(): { disabled: true; placeholder: string; options: [] } {
  return { disabled: true, placeholder: 'Add an Admin API Key to the connection first', options: [] };
}

function readOption({ item }: { item: unknown }): { label: string; value: string } | null {
  if (!item || typeof item !== 'object') {
    return null;
  }
  const id: unknown = Reflect.get(item, 'id');
  const name: unknown = Reflect.get(item, 'name');
  if (typeof id !== 'string') {
    return null;
  }
  return { label: typeof name === 'string' && name.length > 0 ? name : id, value: id };
}

function adminDropdown({ displayName, description, path, keys, include }: { displayName: string; description: string; path: string; keys: string[]; include?: (item: unknown) => boolean }) {
  return Property.Dropdown({
    displayName,
    description,
    required: true,
    refreshers: [],
    auth: dittofeedAuth,
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, placeholder: 'Connect your account first', options: [] };
      }
      if (!auth.props.adminApiKey?.trim()) {
        return noAdminKey();
      }
      try {
        const body = await dittofeedClient.adminRequest<unknown>({ auth: auth.props, method: HttpMethod.GET, path, operation: `list ${displayName.toLowerCase()}` });
        const options = dittofeedClient
          .pickArray({ body, keys })
          .filter((item) => (include ? include(item) : true))
          .map((item) => readOption({ item }))
          .filter((option): option is { label: string; value: string } => option !== null);
        return { disabled: false, options };
      } catch (error) {
        return { disabled: true, placeholder: error instanceof Error ? error.message : 'Could not load options', options: [] };
      }
    },
  });
}

function isManualSegment(item: unknown): boolean {
  if (!item || typeof item !== 'object') {
    return false;
  }
  const type: unknown = Reflect.get(item, 'type');
  const definition: unknown = Reflect.get(item, 'definition');
  const node: unknown = definition && typeof definition === 'object' ? Reflect.get(definition, 'entryNode') : undefined;
  const nodeType: unknown = node && typeof node === 'object' ? Reflect.get(node, 'type') : undefined;
  if (type === undefined && nodeType === undefined) {
    return true;
  }
  return type === 'Manual' || nodeType === 'Manual';
}

function userIdProp() {
  return Property.ShortText({
    displayName: 'User ID',
    description: 'Your ID for the user. Provide this or Anonymous ID, not both.',
    required: false,
  });
}

function anonymousIdProp() {
  return Property.ShortText({
    displayName: 'Anonymous ID',
    description: 'ID for a logged-out visitor. Use it instead of User ID.',
    required: false,
  });
}

function timestampProp() {
  return Property.ShortText({
    displayName: 'Timestamp',
    description: 'When the event happened, as an ISO 8601 date or date-time (e.g. 2026-01-31T12:00:00Z). Leave empty to use the time Dittofeed receives it.',
    required: false,
  });
}

export const dittofeedProps = {
  segmentId: ({ description }: { description: string }) =>
    adminDropdown({ displayName: 'Segment', description, path: 'segments', keys: ['segments', 'items'] }),
  manualSegmentId: ({ description }: { description: string }) =>
    adminDropdown({ displayName: 'Segment', description, path: 'segments', keys: ['segments', 'items'], include: isManualSegment }),
  subscriptionGroupId: ({ description }: { description: string }) =>
    adminDropdown({ displayName: 'Subscription Group', description, path: 'subscription-groups', keys: ['subscriptionGroups', 'items'] }),
  userIdProp,
  anonymousIdProp,
  timestampProp,
};
