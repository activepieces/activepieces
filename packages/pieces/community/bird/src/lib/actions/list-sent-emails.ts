import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const listSentEmailsAction = createAction({
  auth: birdAuth,
  name: 'email_list',
  displayName: 'List Sent Emails',
  description: 'List sent and scheduled emails, newest first.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'List one page of sent or scheduled emails using optional filters. Use the returned cursor to get another page. Filter messages and return one page with pagination cursors. Map next_cursor to Next page cursor to read another page. This is a read-only request.',
    idempotent: true,
  },
  props: {
    from: Property.ShortText({
      displayName: 'From',
      description: 'Sender email address, exact match.',
      required: false,
      placeholder: 'sender@example.com',
    }),
    to: Property.ShortText({
      displayName: 'To',
      description: 'Recipient email address (To, CC or BCC), exact match.',
      required: false,
      placeholder: 'recipient@example.com',
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Delivery status.',
      required: false,
      options: {
        options: [
          { label: 'Scheduled', value: 'scheduled' },
          { label: 'Accepted', value: 'accepted' },
          { label: 'Processed', value: 'processed' },
          { label: 'Deferred', value: 'deferred' },
          { label: 'Delivered', value: 'delivered' },
          { label: 'Partially failed', value: 'partial_failure' },
          { label: 'Bounced', value: 'bounced' },
          { label: 'Marked as spam', value: 'complained' },
          { label: 'Rejected', value: 'rejected' },
          { label: 'Canceled', value: 'canceled' },
        ],
      },
    }),
    category: Property.StaticDropdown({
      displayName: 'Category',
      description: 'Filter by category.',
      required: false,
      advanced: true,
      options: {
        options: [
          { label: 'Marketing', value: 'marketing' },
          { label: 'Transactional', value: 'transactional' },
        ],
      },
    }),
    createdAfter: birdProps.createdAfter({ required: false }),
    createdBefore: birdProps.createdBefore({ required: false }),
    tag: birdProps.tagFilter({ required: false }),
    limit: birdProps.limit({ required: false }),
    startingAfter: birdProps.startingAfter({ required: false }),
    endingBefore: birdProps.endingBefore({ required: false }),
  },
  propertyGroups: [
    { key: 'people', display: 'section', label: 'People', icon: 'users', props: ['from', 'to'] },
    { key: 'message', display: 'section', label: 'Message', icon: 'inbox', props: ['status'] },
    { key: 'date', display: 'section', label: 'Date', icon: 'calendar', props: ['createdAfter', 'createdBefore'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['limit'] },
  ],
  outputSchema: birdOutputSchemas.emailList,
  async run({ auth, propsValue }) {
    return await birdClient.request({
      auth,
      method: HttpMethod.GET,
      path: '/v1/email/messages',
      query: {
        limit: String(propsValue.limit ?? 25),
        starting_after: birdUtils.text(propsValue.startingAfter),
        ending_before: birdUtils.text(propsValue.endingBefore),
        created_after: birdUtils.text(propsValue.createdAfter),
        created_before: birdUtils.text(propsValue.createdBefore),
        from: birdUtils.text(propsValue.from),
        to: birdUtils.text(propsValue.to),
        status: birdUtils.text(propsValue.status),
        category: birdUtils.text(propsValue.category),
        tag: birdUtils.textList({ value: propsValue.tag }),
      },
    });
  },
});
