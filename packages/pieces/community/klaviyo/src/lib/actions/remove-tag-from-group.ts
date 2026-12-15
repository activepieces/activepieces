import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { klaviyoAuth } from '../common/auth';
import { klaviyoApi, pathFor, normalizeProfileIds, requirePrivateKey } from '../common/client';
import { klaviyoInputs } from '../common/ai-props';
import { klaviyoOutputSchemas } from '../common/output-schemas';

export const removeTagFromGroup = createAction({
  auth: klaviyoAuth,
  name: 'remove_tag_from_group',
  classification: 'DESTRUCTIVE',
  displayName: 'Remove Tag from List or Segment',
  description: 'Remove a tag from lists or segments. The tag itself is kept. Needs a Private API Key connection.',
  audience: 'both',
  aiMetadata: {
    description: 'Removes a tag from one or more Klaviyo lists or segments; the tag itself and the groups are kept. Find the tag ID with Find Tag by Name and list or segment IDs with List Lists, Find List by Name or List Segments. Idempotent: removing a tag the group does not have changes nothing. Needs a Private API Key connection; on an OAuth connection it fails without calling Klaviyo.',
    idempotent: true,
  },
  outputSchema: klaviyoOutputSchemas.tagGroupRemoved,
  props: {
    private_key_info: Property.MarkDown({
      value: "Needs a Private API Key connection. OAuth connections can't change tags.",
      variant: MarkdownVariant.INFO,
    }),
    tag_id: Property.ShortText({
      displayName: 'Tag ID',
      description: 'Find it with Find Tag by Name.',
      required: true,
    }),
    target_type: Property.StaticDropdown<string>({
      displayName: 'Target Type',
      description: 'Whether the IDs below are lists or segments.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'List', value: 'list', icon: 'inbox' },
          { label: 'Segment', value: 'segment', icon: 'filter' },
        ],
      },
    }),
    target_ids: Property.Array({
      displayName: 'List or Segment IDs',
      description: 'Up to 100 IDs of the type chosen above.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const tagId = klaviyoInputs.requireText({ value: propsValue.tag_id, label: 'Tag ID' });
    const targetType = klaviyoInputs.oneOf({ value: propsValue.target_type, label: 'Target Type', allowed: ['list', 'segment'] });
    if (targetType === undefined) {
      throw new Error('Target Type is required.');
    }
    const targetIds = normalizeProfileIds(propsValue.target_ids);
    if (targetIds.length === 0) {
      throw new Error('Provide at least one list or segment ID.');
    }
    if (targetIds.length > MAX_TARGETS) {
      throw new Error(`Provide at most ${MAX_TARGETS} list or segment IDs per call.`);
    }
    requirePrivateKey({ auth, scopes: targetType === 'segment' ? ['tags:write', 'segments:write'] : ['tags:write'] });
    await klaviyoApi.send({
      auth,
      method: HttpMethod.DELETE,
      path: `${pathFor(['tags', tagId])}/relationships/${targetType}s`,
      body: { data: targetIds.map((id) => ({ type: targetType, id })) },
    });
    return { success: true, tag_id: tagId, target_type: targetType, target_ids: targetIds };
  },
});

const MAX_TARGETS = 100;
