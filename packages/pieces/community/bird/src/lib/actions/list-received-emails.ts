import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const listReceivedEmailsAction = createAction({
  auth: birdAuth,
  name: 'inbound_message_list',
  displayName: 'List Received Emails',
  description: 'List received emails, newest first.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'List one page of received emails using optional sender and date filters. Use the returned cursor to get another page. Filter messages and return one page with pagination cursors. Map next_cursor to Next page cursor to read another page. This is a read-only request.',
    idempotent: true,
  },
  props: {
    from: Property.ShortText({
      displayName: 'From',
      description: 'Sender email address, exact match.',
      required: false,
      placeholder: 'sender@example.com',
    }),
    receivedAfter: Property.DateTime({
      displayName: 'Received After',
      description: 'Only messages received at or after this time.',
      required: false,
    }),
    receivedBefore: Property.DateTime({
      displayName: 'Received Before',
      description: 'Only messages received at or before this time.',
      required: false,
    }),
    inboundAddressId: Property.ShortText({
      displayName: 'Inbound Address ID',
      description: 'Only emails received on this inbound address.',
      required: false,
      placeholder: 'Map an inbound address ID',
      advanced: true,
    }),
    limit: birdProps.limit({ required: false }),
    startingAfter: birdProps.startingAfter({ required: false }),
    endingBefore: birdProps.endingBefore({ required: false }),
  },
  propertyGroups: [
    { key: 'people', display: 'section', label: 'People', icon: 'users', props: ['from'] },
    { key: 'date', display: 'section', label: 'Date', icon: 'calendar', props: ['receivedAfter', 'receivedBefore'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['limit'] },
  ],
  outputSchema: birdOutputSchemas.inboundEmailList,
  async run({ auth, propsValue }) {
    return await birdClient.request({
      auth,
      method: HttpMethod.GET,
      path: '/v1/email/inbound-messages',
      query: {
        limit: String(propsValue.limit ?? 25),
        starting_after: birdUtils.text(propsValue.startingAfter),
        ending_before: birdUtils.text(propsValue.endingBefore),
        from: birdUtils.text(propsValue.from),
        inbound_address_id: birdUtils.text(propsValue.inboundAddressId),
        received_after: birdUtils.text(propsValue.receivedAfter),
        received_before: birdUtils.text(propsValue.receivedBefore),
      },
    });
  },
});
