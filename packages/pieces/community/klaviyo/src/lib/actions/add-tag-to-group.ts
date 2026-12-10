import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { klaviyoAuth } from '../common/auth';
import { klaviyoApi, pathFor, normalizeProfileIds, requirePrivateKey } from '../common/client';
import { klaviyoInputs } from '../common/ai-props';
import { klaviyoOutputSchemas } from '../common/output-schemas';

export const addTagToGroup = createAction({
  auth: klaviyoAuth,
  name: 'add_tag_to_group',
  classification: 'WRITE',
  displayName: 'Add Tag to List or Segment',
  description: 'Tag lists or segments so you can organise them in Klaviyo. Needs a Private API Key connection.',
  audience: 'both',
  aiMetadata: {
    description: 'Adds an existing tag to one or more Klaviyo lists or segments. Use to organise groups by tag; find the tag ID with Find Tag by Name and list or segment IDs with List Lists, Find List by Name or List Segments. Idempotent: tagging a group that already has the tag changes nothing. Needs a Private API Key connection; on an OAuth connection it fails without calling Klaviyo.',
    idempotent: true,
  },
  outputSchema: klaviyoOutputSchemas.tagGroupAdded,
  props: {
    tag_id: Property.ShortText({
      displayName: 'Tag ID',
      description: 'The tag ID. Find it with Find Tag by Name.',
      required: true,
    }),
    target_type: Property.StaticDropdown<string>({
      displayName: 'Target Type',
      description: 'Whether the IDs below are lists or segments.',
      required: true,
      options: {
        options: [
          { label: 'List', value: 'list' },
          { label: 'Segment', value: 'segment' },
        ],
      },
    }),
    target_ids: Property.Array({
      displayName: 'List or Segment IDs',
      description: 'One or more list or segment IDs (up to 100).',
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
      method: HttpMethod.POST,
      path: `${pathFor(['tags', tagId])}/relationships/${targetType}s`,
      body: { data: targetIds.map((id) => ({ type: targetType, id })) },
    });
    return { success: true, tag_id: tagId, target_type: targetType, target_ids: targetIds };
  },
});

const MAX_TARGETS = 100;
