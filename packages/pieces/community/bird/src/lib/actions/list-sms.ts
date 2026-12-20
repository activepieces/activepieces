import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { birdAuth } from '../auth';
import { birdClient } from '../common/client';
import { birdProps } from '../common/props';
import { birdUtils } from '../common/utils';
import { birdOutputSchemas } from '../output-schemas';

export const listSmsAction = createAction({
  auth: birdAuth,
  name: 'sms_list',
  displayName: 'List SMS Messages',
  description: 'List sent and received SMS messages, newest first.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'List one page of sent or received SMS messages using optional filters. Use the returned cursor to get another page. Filter messages and return one page with pagination cursors. Map next_cursor to Next page cursor to read another page. This is a read-only request.',
    idempotent: true,
  },
  props: {
    from: Property.ShortText({
      displayName: 'From',
      description: 'Sender number or name, exact match.',
      required: false,
      placeholder: '+14155550100',
    }),
    to: Property.ShortText({
      displayName: 'To',
      description: 'Recipient phone number with country code, exact match.',
      required: false,
      placeholder: '+14155550100',
    }),
    status: Property.StaticMultiSelectDropdown({
      displayName: 'Status',
      description: 'One or more delivery statuses.',
      required: false,
      options: {
        options: [
          { label: 'Scheduled', value: 'scheduled' },
          { label: 'Accepted', value: 'accepted' },
          { label: 'Sent', value: 'sent' },
          { label: 'Delivered', value: 'delivered' },
          { label: 'Undelivered', value: 'undelivered' },
          { label: 'Failed', value: 'failed' },
          { label: 'Rejected', value: 'rejected' },
          { label: 'Canceled', value: 'canceled' },
          { label: 'Expired', value: 'expired' },
          { label: 'Received', value: 'received' },
        ],
      },
    }),
    direction: Property.StaticDropdown({
      displayName: 'Direction',
      description: 'Leave empty for both.',
      required: false,
      options: {
        options: [
          { label: 'Sent by you', value: 'outbound' },
          { label: 'Received', value: 'inbound' },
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
          { label: 'Transactional', value: 'transactional' },
          { label: 'Marketing', value: 'marketing' },
          { label: 'Authentication', value: 'authentication' },
          { label: 'Service', value: 'service' },
        ],
      },
    }),
    errorCode: Property.Array({
      displayName: 'Error Code',
      description: 'Only messages that failed with one of these error codes.',
      required: false,
      advanced: true,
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
    { key: 'message', display: 'section', label: 'Message', icon: 'inbox', props: ['status', 'direction'] },
    { key: 'date', display: 'section', label: 'Date', icon: 'calendar', props: ['createdAfter', 'createdBefore'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['limit'] },
  ],
  outputSchema: birdOutputSchemas.smsList,
  async run({ auth, propsValue }) {
    return await birdClient.request({
      auth,
      method: HttpMethod.GET,
      path: '/v1/sms/messages',
      query: {
        limit: String(propsValue.limit ?? 25),
        starting_after: birdUtils.text(propsValue.startingAfter),
        ending_before: birdUtils.text(propsValue.endingBefore),
        created_after: birdUtils.text(propsValue.createdAfter),
        created_before: birdUtils.text(propsValue.createdBefore),
        from: birdUtils.text(propsValue.from),
        to: birdUtils.text(propsValue.to),
        status: birdUtils.textList({ value: propsValue.status }),
        direction: birdUtils.text(propsValue.direction),
        category: birdUtils.text(propsValue.category),
        error_code: birdUtils.textList({ value: propsValue.errorCode }),
        tag: birdUtils.textList({ value: propsValue.tag }),
      },
    });
  },
});
