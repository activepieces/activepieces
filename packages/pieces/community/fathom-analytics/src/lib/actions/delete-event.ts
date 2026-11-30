import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const deleteEvent = createAction({
  name: 'delete_event',
  displayName: 'Delete Event',
  description: 'Delete a custom event from a site, by its exact name. What happens to its tracked data is up to Fathom.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Delete a custom event from a Fathom Analytics site by site ID and exact event name; it disappears from List Events. What happens to the conversions already tracked for it is decided by Fathom. Fathom reports deleted: true even when the name does not exist or was already deleted, so the output only echoes what Fathom said. Repeating the call changes nothing further.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.deletedEvent,
  props: {
    site_id: fathomProps.site(),
    name: Property.ShortText({
      displayName: 'Event Name',
      description: 'The exact event name, as shown by List Events.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const siteId = fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' });
    const name = fathomInput.requireText({ value: propsValue.name, label: 'Event Name' });
    return fathomClient.request<Record<string, unknown>>({
      token: auth.secret_text,
      method: HttpMethod.DELETE,
      path: ['sites', siteId, 'events'],
      query: { name },
      operation: 'delete the event',
    });
  },
});
