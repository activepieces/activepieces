import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { makeRequest } from '../common/client';
import { instantlyAiAuth } from '../auth';

export const createCampaignAction = createAction({
  auth: instantlyAiAuth,
  name: 'create_campaign',
  classification: 'WRITE',
  displayName: 'Create Campaign',
  description: 'Creates a cold email campaign with a sending schedule.',
  audience: 'both',
  aiMetadata: { description: 'Creates a new cold email outreach campaign in Instantly with a sending schedule (time window, weekday/weekend days, timezone) and optional delivery settings such as daily limits, tracking, and stop-on-reply rules. Use this to set up a fresh campaign before adding leads; requires a name and schedule start/end times and timezone. Not idempotent — each call creates a separate campaign.', idempotent: false },
  props: {
    name: Property.ShortText({
      displayName: 'Campaign Name',
      required: true,
      placeholder: 'Q3 outreach',
    }),
    start_date: Property.DateTime({
      displayName: 'Start Date',
      description: 'Day the campaign starts sending.',
      required: false,
      width: 'half',
    }),
    end_date: Property.DateTime({
      displayName: 'End Date',
      description: 'Day the campaign stops sending.',
      required: false,
      width: 'half',
    }),
    schedule_info: Property.MarkDown({
      value: 'Emails go out only between Send From and Send Until, in the timezone below, on the days switched on.',
      variant: MarkdownVariant.INFO,
    }),
    schedule_time_from: Property.ShortText({
      displayName: 'Send From',
      description: '24-hour time to start sending.',
      required: true,
      defaultValue: '09:00',
      placeholder: '09:00',
      width: 'half',
    }),
    schedule_time_to: Property.ShortText({
      displayName: 'Send Until',
      description: '24-hour time to stop sending.',
      required: true,
      defaultValue: '17:00',
      placeholder: '17:00',
      width: 'half',
    }),
    schedule_timezone: Property.ShortText({
      displayName: 'Timezone',
      description: "From Instantly's timezone list, e.g. America/Detroit for US Eastern.",
      required: true,
      placeholder: 'America/Chicago',
    }),
    weekday_sending: Property.Checkbox({
      displayName: 'Weekdays',
      description: 'Send Monday to Friday.',
      required: false,
      defaultValue: true,
      width: 'half',
    }),
    weekend_sending: Property.Checkbox({
      displayName: 'Weekends',
      description: 'Send Saturday and Sunday.',
      required: false,
      defaultValue: false,
      width: 'half',
    }),
    daily_limit: Property.Number({
      displayName: 'Daily Limit',
      description: 'Maximum emails sent per day.',
      required: false,
      width: 'half',
    }),
    daily_max_leads: Property.Number({
      displayName: 'Daily New Leads',
      description: 'Maximum new leads contacted per day.',
      required: false,
      width: 'half',
    }),
    email_gap: Property.Number({
      displayName: 'Email Gap',
      description: 'Minutes between emails.',
      required: false,
      width: 'half',
    }),
    random_wait_max: Property.Number({
      displayName: 'Max Random Wait',
      description: 'Extra random delay, in minutes.',
      required: false,
      width: 'half',
    }),
    stop_on_reply: Property.Checkbox({
      displayName: 'Stop on Reply',
      description: 'Stops emailing a lead who replies.',
      required: false,
    }),
    stop_on_auto_reply: Property.Checkbox({
      displayName: 'Stop on Auto Reply',
      description: 'Also stops on an automatic reply.',
      required: false,
    }),
    stop_for_company: Property.Checkbox({
      displayName: 'Stop for Company',
      description: 'Stops emailing everyone at a company once one lead replies.',
      required: false,
    }),
    open_tracking: Property.Checkbox({
      displayName: 'Open Tracking',
      description: 'Tracks when leads open your emails.',
      required: false,
    }),
    link_tracking: Property.Checkbox({
      displayName: 'Link Tracking',
      description: 'Tracks clicks on links in your emails.',
      required: false,
    }),
    pl_value: Property.Number({
      displayName: 'Positive Lead Value',
      description: 'Value you give each interested lead, for reports.',
      required: false,
      advanced: true,
    }),
    is_evergreen: Property.Checkbox({
      displayName: 'Evergreen Campaign',
      description: 'Keeps the campaign running as new leads arrive.',
      required: false,
      advanced: true,
    }),
    text_only: Property.Checkbox({
      displayName: 'Text Only',
      description: 'Sends plain-text emails with no HTML.',
      required: false,
      advanced: true,
    }),
    prioritize_new_leads: Property.Checkbox({
      displayName: 'Prioritize New Leads',
      description: 'Contacts new leads before sending follow-ups.',
      required: false,
      advanced: true,
    }),
    match_lead_esp: Property.Checkbox({
      displayName: 'Match Email Provider',
      description: "Sends from an account on the lead's email provider.",
      required: false,
      advanced: true,
    }),
    insert_unsubscribe_header: Property.Checkbox({
      displayName: 'Add Unsubscribe Header',
      description: 'Adds a one-click unsubscribe header to emails.',
      required: false,
      advanced: true,
    }),
    allow_risky_contacts: Property.Checkbox({
      displayName: 'Allow Risky Contacts',
      description: 'Also emails leads whose address is marked risky.',
      required: false,
      advanced: true,
    }),
    disable_bounce_protect: Property.Checkbox({
      displayName: 'Disable Bounce Protection',
      description: 'Keeps sending even when bounce rates are high.',
      required: false,
      advanced: true,
    }),
  },
  propertyGroups: [
    {
      key: 'campaign',
      display: 'section',
      label: 'Campaign',
      icon: 'tag',
      props: ['name', 'start_date', 'end_date'],
    },
    {
      key: 'schedule',
      display: 'section',
      label: 'Sending Schedule',
      icon: 'calendar',
      props: ['schedule_info', 'schedule_time_from', 'schedule_time_to', 'schedule_timezone', 'weekday_sending', 'weekend_sending'],
    },
    {
      key: 'limits',
      display: 'section',
      label: 'Sending Limits',
      icon: 'sliders',
      props: ['daily_limit', 'daily_max_leads', 'email_gap', 'random_wait_max'],
    },
    {
      key: 'replies',
      display: 'section',
      label: 'Replies and Tracking',
      icon: 'reply',
      props: ['stop_on_reply', 'stop_on_auto_reply', 'stop_for_company', 'open_tracking', 'link_tracking'],
    },
  ],
  async run(context) {
    const {
      name,
      schedule_time_from,
      schedule_time_to,
      schedule_timezone,
      weekday_sending,
      weekend_sending,
      start_date,
      end_date,
      pl_value,
      is_evergreen,
      email_gap,
      random_wait_max,
      text_only,
      daily_limit,
      stop_on_reply,
      link_tracking,
      open_tracking,
      stop_on_auto_reply,
      daily_max_leads,
      prioritize_new_leads,
      match_lead_esp,
      stop_for_company,
      insert_unsubscribe_header,
      allow_risky_contacts,
      disable_bounce_protect,
    } = context.propsValue;
    const { auth: apiKey } = context;

    const campaignSchedule: Record<string, any> = {
      schedules: [
        {
          name: "Default Schedule",
          timing: {
            from: schedule_time_from,
            to: schedule_time_to,
          },
          days: {
            0: weekday_sending,
            1: weekday_sending,
            2: weekday_sending,
            3: weekday_sending,
            4: weekday_sending,
            5: weekend_sending,
            6: weekend_sending,
          },
          timezone: schedule_timezone,
        }
      ],
    };

    if (start_date) {
      campaignSchedule['start_date'] = start_date;
    }

    if (end_date) {
      campaignSchedule['end_date'] = end_date;
    }

    const payload: Record<string, unknown> = {
      name,
      campaign_schedule: campaignSchedule,
    };

    if (pl_value !== undefined) {
      payload['pl_value'] = pl_value;
    }

    if (is_evergreen !== undefined) {
      payload['is_evergreen'] = is_evergreen;
    }

    if (email_gap !== undefined) {
      payload['email_gap'] = email_gap;
    }

    if (random_wait_max !== undefined) {
      payload['random_wait_max'] = random_wait_max;
    }

    if (text_only !== undefined) {
      payload['text_only'] = text_only;
    }

    if (daily_limit !== undefined) {
      payload['daily_limit'] = daily_limit;
    }

    if (stop_on_reply !== undefined) {
      payload['stop_on_reply'] = stop_on_reply;
    }

    if (link_tracking !== undefined) {
      payload['link_tracking'] = link_tracking;
    }

    if (open_tracking !== undefined) {
      payload['open_tracking'] = open_tracking;
    }

    if (stop_on_auto_reply !== undefined) {
      payload['stop_on_auto_reply'] = stop_on_auto_reply;
    }

    if (daily_max_leads !== undefined) {
      payload['daily_max_leads'] = daily_max_leads;
    }

    if (prioritize_new_leads !== undefined) {
      payload['prioritize_new_leads'] = prioritize_new_leads;
    }

    if (match_lead_esp !== undefined) {
      payload['match_lead_esp'] = match_lead_esp;
    }

    if (stop_for_company !== undefined) {
      payload['stop_for_company'] = stop_for_company;
    }

    if (insert_unsubscribe_header !== undefined) {
      payload['insert_unsubscribe_header'] = insert_unsubscribe_header;
    }

    if (allow_risky_contacts !== undefined) {
      payload['allow_risky_contacts'] = allow_risky_contacts;
    }

    if (disable_bounce_protect !== undefined) {
      payload['disable_bounce_protect'] = disable_bounce_protect;
    }

    return await makeRequest({
      endpoint: 'campaigns',
      method: HttpMethod.POST,
      apiKey: apiKey,
      body: payload,
    });
  },
});
