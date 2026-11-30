import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const deleteEvent = createAction({
  name: 'delete_event',
  displayName: 'Delete Event',
  description: 'Remove an event\'s custom currency (Fathom\'s delete call). An event only registered here leaves List Events; a tracked event stays.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Call Fathom\'s delete-event endpoint for a site ID and exact event name. Fathom documents it as removing the custom currency set for the event, so the event goes back to the site\'s default currency. An event that exists only because Create Event registered it disappears from List Events; an event your site tracks keeps its name and its conversions. Fathom reports deleted: true even when the name does not exist or was already deleted, so the output only echoes what Fathom said. Repeating the call changes nothing further.',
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
