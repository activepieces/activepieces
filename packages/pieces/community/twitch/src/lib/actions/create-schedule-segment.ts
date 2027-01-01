import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { twitchAuth } from '../auth';
import { twitchCommon } from '../common';

const DEFAULT_DURATION_MINUTES = 240;

export const createScheduleSegment = createAction({
  auth: twitchAuth,
  name: 'create_schedule_segment',
  displayName: 'Create Schedule Segment',
  description: 'Add a broadcast to your channel\'s streaming schedule.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Add a scheduled broadcast to the connected account\'s own Twitch schedule. Requires channel:manage:schedule. start_time (ISO 8601) and timezone (IANA, for example America/New_York) are required; duration 30 to 1380 minutes (default 240); title max 140 characters; category_id from Search Categories. is_recurring "yes" repeats weekly; non-recurring segments need Affiliate or Partner. Returns the schedule with segments[] containing the new segment id. Not idempotent: each call adds a segment.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'when', display: 'section', label: 'When', icon: 'calendar', props: ['start_time', 'timezone', 'duration', 'is_recurring'] },
    { key: 'broadcast', display: 'section', label: 'Broadcast', icon: 'text', props: ['title', 'category_id'] },
  ],
  props: {
    start_time: Property.DateTime({
      displayName: 'Start Time',
      description: 'Read as UTC unless it has an offset.',
      required: true,
      width: 'half',
      placeholder: '2026-01-31T18:00Z',
    }),
    timezone: Property.ShortText({
      displayName: 'Time Zone',
      description: 'IANA time zone name.',
      required: true,
      width: 'half',
      placeholder: 'America/New_York',
    }),
    duration: Property.Number({
      displayName: 'Duration',
      description: 'In minutes, 30 to 1380 (23 hours). Empty: 240.',
      required: false,
      defaultValue: DEFAULT_DURATION_MINUTES,
    }),
    is_recurring: Property.StaticDropdown({
      displayName: 'Repeat Weekly',
      description: 'One-time broadcasts are for Affiliates and Partners only.',
      required: true,
      display: 'cards',
      defaultValue: 'yes',
      options: {
        options: [
          { label: 'Yes', value: 'yes', description: 'Every week', icon: 'calendar' },
          { label: 'No', value: 'no', description: 'One time', icon: 'blank' },
        ],
      },
    }),
    title: Property.ShortText({
      displayName: 'Title',
      description: 'Up to 140 characters.',
      required: false,
    }),
    category_id: twitchCommon.props.categoryId({}),
  },
  outputSchema: {
    fields: [
      { key: 'broadcaster_id', label: 'Broadcaster ID' },
      { key: 'broadcaster_login', label: 'Broadcaster Login' },
      { key: 'broadcaster_name', label: 'Broadcaster Name' },
      {
        key: 'segments',
        label: 'Segments', labelKey: 'title',
        listItems: [
          { key: 'id', label: 'Segment ID' },
          { key: 'start_time', label: 'Start Time', format: 'datetime' },
          { key: 'end_time', label: 'End Time', format: 'datetime' },
          { key: 'title', label: 'Title' },
          { key: 'canceled_until', label: 'Canceled Until', format: 'datetime' },
          {
        key: 'category',
        label: 'Category',
        children: [
          { key: 'id', label: 'Category ID' },
          { key: 'name', label: 'Category Name' },
        ],
      },
          { key: 'is_recurring', label: 'Is Recurring', format: 'boolean' },
        ],
      },
    ],
  },
  async run({ auth, propsValue }) {
    const timezone = twitchCommon.requiredText({ value: propsValue.timezone, label: 'Time Zone' });
    const duration =
      twitchCommon.assertInteger({ value: propsValue.duration, min: 30, max: 1380, label: 'Duration' }) ??
      DEFAULT_DURATION_MINUTES;
    const title = twitchCommon.optionalText(propsValue.title);
    if (title !== undefined) {
      twitchCommon.assertTextLength({ value: title, max: 140, label: 'Title' });
    }
    const isRecurring = twitchCommon.triState(propsValue.is_recurring);
    if (isRecurring === undefined) {
      throw new Error('Choose whether the segment repeats weekly.');
    }
    const user = await twitchCommon.getTokenUser({ auth });
    const response = await twitchCommon.request<ScheduleResponse>({
      auth,
      method: HttpMethod.POST,
      path: '/schedule/segment',
      query: { broadcaster_id: user.id },
      body: twitchCommon.compact({
        start_time: new Date(propsValue.start_time).toISOString(),
        timezone,
        duration: String(duration),
        is_recurring: isRecurring,
        category_id: twitchCommon.optionalText(propsValue.category_id),
        title,
      }),
    });
    return {
      broadcaster_id: response.body.data.broadcaster_id,
      broadcaster_login: response.body.data.broadcaster_login,
      broadcaster_name: response.body.data.broadcaster_name,
      segments: response.body.data.segments ?? [],
    };
  },
});

type ScheduleResponse = {
  data: {
    broadcaster_id: string;
    broadcaster_login: string;
    broadcaster_name: string;
    segments: Record<string, unknown>[] | null;
  };
};
