import { Property, createAction } from '@activepieces/pieces-framework';
import { workelAuth } from '../auth';
import { WorkelEvent, WorkelItem, workelClient } from '../common/client';
import { workelProps } from '../common/props';
import { workelValidation } from '../common/validation';

export const createEvent = createAction({
  auth: workelAuth,
  name: 'create_event',
  displayName: 'Create Event',
  description: 'Creates a calendar event in the workspace or a project.',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a Workel calendar event on a date with a start and end time (HH:mm, end after start). Optionally scoped to a project, repeating, with a location, meeting link and invited members. Invited users who are not workspace members are silently dropped by Workel. Each run creates a new event.',
    idempotent: false,
  },
  props: {
    title: Property.ShortText({ displayName: 'Title', required: true }),
    date: Property.ShortText({
      displayName: 'Date',
      description: 'Format: YYYY-MM-DD.',
      required: true,
    }),
    start_time: Property.ShortText({
      displayName: 'Start Time',
      description: '24-hour format HH:mm.',
      required: true,
    }),
    end_time: Property.ShortText({
      displayName: 'End Time',
      description: '24-hour format HH:mm. Must be after the start time.',
      required: true,
    }),
    timezone: Property.ShortText({
      displayName: 'Time Zone',
      description: 'IANA time zone, e.g. America/New_York.',
      required: false,
    }),
    description: Property.LongText({ displayName: 'Description', required: false }),
    project_id: workelProps.project({ required: false, description: 'Leave empty for a workspace-wide event.' }),
    location: Property.ShortText({ displayName: 'Location', required: false }),
    meet_link: Property.ShortText({ displayName: 'Meeting Link', required: false }),
    repeat: Property.StaticDropdown({
      displayName: 'Repeat',
      required: false,
      defaultValue: 'none',
      options: {
        disabled: false,
        options: [
          { label: 'Does not repeat', value: 'none' },
          { label: 'Daily', value: 'daily' },
          { label: 'Weekly', value: 'weekly' },
          { label: 'Monthly', value: 'monthly' },
          { label: 'Yearly', value: 'yearly' },
        ],
      },
    }),
    repeat_interval: Property.Number({
      displayName: 'Repeat Every',
      description:
        'How many days/weeks/months/years between repeats (e.g. 2 = every other week). Required when repeating.',
      required: false,
    }),
    reminder_minutes_before: Property.Number({
      displayName: 'Reminder (minutes before)',
      required: false,
    }),
    invited_user_ids: workelProps.members({
      displayName: 'Invite Members',
      description: 'Workspace members to invite.',
    }),
  },
  async run({ auth, propsValue }) {
    const { isBlank } = workelValidation;
    const repeat = propsValue.repeat || 'none';
    const repeatInterval = propsValue.repeat_interval;
    if (repeat !== 'none' && typeof repeatInterval !== 'number') {
      throw new Error('"Repeat Every" is required when the event repeats.');
    }

    const body: Record<string, unknown> = {
      title: propsValue.title,
      date: workelValidation.normalizeDate({ value: propsValue.date, field: 'Date' }),
      start_time: workelValidation.normalizeTime({ value: propsValue.start_time, field: 'Start Time' }),
      end_time: workelValidation.normalizeTime({ value: propsValue.end_time, field: 'End Time' }),
      repeat,
      ...(repeat !== 'none' && typeof repeatInterval === 'number'
        ? { repeat_interval: Math.round(repeatInterval) }
        : {}),
      ...(isBlank(propsValue.timezone) ? {} : { timezone: propsValue.timezone }),
      ...(isBlank(propsValue.description) ? {} : { description: propsValue.description }),
      ...(isBlank(propsValue.project_id) ? {} : { project_id: propsValue.project_id }),
      ...(isBlank(propsValue.location) ? {} : { location: propsValue.location }),
      ...(isBlank(propsValue.meet_link) ? {} : { meet_link: propsValue.meet_link }),
      ...(typeof propsValue.reminder_minutes_before === 'number'
        ? { reminder_minutes_before: Math.round(propsValue.reminder_minutes_before) }
        : {}),
      ...(propsValue.invited_user_ids && propsValue.invited_user_ids.length > 0
        ? { invited_users: propsValue.invited_user_ids }
        : {}),
    };

    const response = await workelClient.post<WorkelItem<WorkelEvent>>({
      apiKey: auth.secret_text,
      path: '/events',
      body,
    });
    return response.data;
  },
});
