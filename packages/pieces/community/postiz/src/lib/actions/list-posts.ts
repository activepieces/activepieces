import { createAction, Property } from '@activepieces/pieces-framework';
import { postizAuth } from '../common/auth';
import { fetchPosts, mapPost, postOutputFields } from '../common';
import { parseDate } from '../common/post-body';

export const listPosts = createAction({
  auth: postizAuth,
  name: 'list_posts',
  classification: 'SEARCH',
  displayName: 'List Posts',
  description: 'Retrieve posts within a date range',
  audience: 'both',
  aiMetadata: {
    description: 'Retrieves posts scheduled, drafted or published within a given date range across all connected channels, optionally for one customer. Use to inspect what is on the calendar or to obtain post IDs for analytics, status changes or deletion. Both start and end dates are required (ISO 8601). A date without a time means 00:00 UTC, so to include a whole last day set the end date to the day after. A repeating post is listed once per repetition, with the same ID, and future repetitions show the state and release URL of the last one published. Idempotent: a read-only lookup.',
    idempotent: true,
  },
  outputSchema: {
    itemLabel: '{integration_name}: {publish_date}',
    fields: [
      {
        key: 'posts',
        label: 'Posts',
        value: '',
        labelKey: 'id',
        listItems: postOutputFields,
      },
    ],
  },
  props: {
    startDate: Property.DateTime({
      displayName: 'Start Date',
      description: 'Start of the date range.',
      required: true,
    }),
    endDate: Property.DateTime({
      displayName: 'End Date',
      description: 'End of the date range. A date without a time means the start of that day, so use the next day to include it.',
      required: true,
    }),
    customer: Property.ShortText({
      displayName: 'Customer ID',
      description: 'Only posts of this customer. List Channels returns it as Customer ID.',
      required: false,
    }),
  },
  async run(context) {
    const startDate = parseDate({ value: context.propsValue.startDate, label: 'Start Date' });
    const endDate = parseDate({ value: context.propsValue.endDate, label: 'End Date' });
    if (startDate === undefined || endDate === undefined) {
      throw new Error('Start Date and End Date are required.');
    }
    if (new Date(startDate).getTime() >= new Date(endDate).getTime()) {
      throw new Error('Start Date must be before End Date. A date without a time means the start of that day, so for one whole day set End Date to the next day.');
    }
    const posts = await fetchPosts({
      auth: context.auth,
      startDate,
      endDate,
      customer: context.propsValue.customer?.trim(),
    });
    return posts.map((post) => mapPost({ post }));
  },
});
