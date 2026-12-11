import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { dmarcReportAuth } from '../auth';
import { dmarcReportApi } from '../common/client';
import { dmarcReportProps } from '../common/props';
import { dmarcReportRows } from '../common/rows';

export const findAlertsAction = createAction({
  auth: dmarcReportAuth,
  name: 'find_alerts',
  displayName: 'Find Alerts',
  description: 'List the alert rules set up in an account',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Lists the alert rules configured in one account, optionally only active ones or one type. An alert here is a rule (for example "tell me when the DMARC record changes"), not a notification that was sent; Last Sent At says when the rule last fired.',
    idempotent: true,
  },
  props: {
    accountId: dmarcReportProps.account({ description: 'The account to list the alert rules of.' }),
    activeOnly: Property.Checkbox({
      displayName: 'Active Only',
      description: 'Turn on to leave out alert rules that are switched off.',
      required: false,
      defaultValue: false,
    }),
    alertType: Property.StaticDropdown({
      displayName: 'Type',
      description: 'Leave empty for alert rules of every type.',
      required: false,
      options: {
        options: [
          { label: 'Metric (a number crosses a threshold)', value: 'metric' },
          { label: 'Event (something changed or was detected)', value: 'event' },
          { label: 'Summary (a periodic report)', value: 'summary' },
        ],
      },
    }),
  },
  async run({ auth, propsValue }) {
    const body = await dmarcReportApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `${dmarcReportApi.accountPath(propsValue)}/alerts`,
      query: {
        ...(propsValue.activeOnly === true ? { active: 'true' } : {}),
        ...(propsValue.alertType ? { alert_type: propsValue.alertType } : {}),
      },
    });
    return dmarcReportApi.records(dmarcReportApi.isRecord(body) ? body['alerts'] : body).map((item) => {
      const metric = dmarcReportApi.isRecord(item['metric_config']) ? item['metric_config'] : {};
      const event = dmarcReportApi.isRecord(item['event_config']) ? item['event_config'] : {};
      return {
        ...dmarcReportRows.pick({ item, keys: ALERT_KEYS }),
        metric_type: metric['metric_type'] ?? null,
        metric_threshold: metric['threshold'] ?? null,
        event_type: event['event_type'] ?? null,
      };
    });
  },
});

const ALERT_KEYS = ['id', 'name', 'active', 'alert_type', 'notification_emails', 'domains_count', 'last_sent_at', 'created_at', 'updated_at'] as const;
