import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomEvent, FathomList } from '../common/client';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const listEvents = createAction({
  name: 'list_events',
  displayName: 'List Events',
  description: 'List the custom events tracked on a site, sorted by name. Fathom returns up to 1000 events per page.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'List the custom events tracked on a Fathom Analytics site, sorted by name, up to 1000 per page. Events have no ID: the event name is the identifier used by Get Event Stats and Create Event. When has_more is true, call again with starting_after set to the last event name. Read-only and safe to repeat.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.eventList,
  props: {
    site_id: fathomProps.site(),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'No longer used: Fathom ignores it and returns up to 1000 events per page.',
      required: false,
    }),
    starting_after: Property.ShortText({
      displayName: 'Starting After (Cursor)',
      description: 'Cursor for the next page — the last event name from the previous page.',
      required: false,
    }),
    ending_before: Property.ShortText({
      displayName: 'Ending Before (Cursor)',
      description: 'Not supported by Fathom for events. Leave it empty.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    if (propsValue.ending_before && propsValue.ending_before.trim() !== '') {
      throw new Error('Fathom does not support "Ending Before" for events. Clear it and use "Starting After" with the last event name instead.');
    }
    return fathomClient.request<FathomList<FathomEvent>>({
      token: auth.secret_text,
      method: HttpMethod.GET,
      path: ['sites', fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' }), 'events'],
      query: { starting_after: propsValue.starting_after?.trim() },
      operation: 'list events',
    });
  },
});
