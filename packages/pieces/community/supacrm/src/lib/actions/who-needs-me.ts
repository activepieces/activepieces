import { createAction, Property } from '@activepieces/pieces-framework';
import { supacrmAuth } from '../common/auth';
import { supacrmClient } from '../common/client';

export const whoNeedsMe = createAction({
  auth: supacrmAuth,
  name: 'supacrm_who_needs_me',
  classification: 'READ',
  displayName: 'Who Needs Me Today',
  description: 'List the people who need you now: reminders due or overdue, people who answered, and the new people of the day.',
  aiMetadata: {
    description:
      'Returns the supacrm short list for the key owner: one row per person whose reminder is due or overdue, who answered with nothing planned since, or who is new today, with counts per group. List can instead return the reminders of a later day (60 a page; pass the key from the answer\'s "more" as After) or the open support requests. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    list: Property.StaticDropdown({
      displayName: 'List',
      description: 'Which list to read.',
      required: false,
      defaultValue: 'today',
      options: {
        options: [
          { label: 'Today (due and overdue)', value: 'today' },
          { label: 'Later reminders', value: 'later' },
          { label: 'Support requests', value: 'support' },
        ],
      },
    }),
    after: Property.ShortText({
      displayName: 'After',
      description: 'Only for Later reminders: the key of the last row of the previous page.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const lane = propsValue.list === 'later' || propsValue.list === 'support' ? propsValue.list : undefined;
    const after = supacrmClient.nonEmpty(propsValue.after);
    return supacrmClient.callTool({
      auth,
      name: supacrmClient.ASK_TOOL,
      args: { ...(lane ? { lane } : {}), ...(lane === 'later' && after ? { after } : {}) },
    });
  },
});
