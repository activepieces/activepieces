import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { dittofeedAuth } from '../auth';
import { dittofeedClient, MAX_USER_IDS } from '../common/client';
import { dittofeedProps } from '../common/props';

export const updateManualSegmentAction = createAction({
  name: 'update_manual_segment',
  auth: dittofeedAuth,
  displayName: 'Add Users to Manual Segment',
  description: 'Add users to a manual segment. The segment must be started (Running) in Dittofeed for membership to apply. Needs an Admin API Key.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: { description: 'Adds one or more user ids to a Dittofeed manual segment, keeping the users already in it. Only works on segments created as Manual; use list_segments to find one. Adding users can start journeys that use the segment as an entry. Adding the same users again leaves the same membership, so it is idempotent. Up to 1000 user ids per call. Requires the Admin API Key on the connection.', idempotent: true },
  props: {
    segmentId: dittofeedProps.segmentId({ description: 'The manual segment to add users to.' }),
    userIds: Property.Array({
      displayName: 'User IDs',
      description: 'The user IDs to add (up to 1000).',
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'segmentId', label: 'Segment ID' },
      { key: 'userIdsAdded', label: 'User IDs Added' },
      { key: 'count', label: 'Count', format: 'number' },
    ],
  },
  async run(context) {
    const { segmentId } = context.propsValue;
    const userIds = [...new Set(
      (context.propsValue.userIds ?? [])
        .map((id) => (typeof id === 'string' || typeof id === 'number' ? String(id).trim() : ''))
        .filter((id) => id.length > 0),
    )];
    if (userIds.length === 0) {
      throw new Error('Provide at least one User ID.');
    }
    if (userIds.length > MAX_USER_IDS) {
      throw new Error(`Provide at most ${MAX_USER_IDS} User IDs per call.`);
    }
    await dittofeedClient.adminRequest<unknown>({
      auth: context.auth.props,
      method: HttpMethod.POST,
      path: 'segments/manual-segment/update',
      operation: 'update manual segment',
      body: { segmentId, userIds, append: true },
    });
    return { success: true, segmentId, userIdsAdded: userIds, count: userIds.length };
  },
});
