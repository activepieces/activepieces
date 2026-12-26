import { Property } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from './client';

export const betterStackProps = {
  monitor: ({ description, required }: { description: string; required: boolean }) =>
    Property.Dropdown({
      auth: betterStackAuth,
      displayName: 'Monitor',
      description,
      required,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          token: auth?.secret_text,
          path: betterStackApi.PATHS.monitors,
          emptyText: 'No monitors found. Create one in Better Stack first.',
          toLabel: (monitor) => {
            const name = betterStackApi.text(monitor['pronounceable_name']);
            const url = betterStackApi.text(monitor['url']);
            return name !== undefined && url !== undefined && name !== url ? `${name} (${url})` : (name ?? url);
          },
        }),
    }),
  escalationPolicy: ({ description }: { description: string }) =>
    Property.Dropdown({
      auth: betterStackAuth,
      displayName: 'Escalation Policy',
      description,
      required: false,
      advanced: true,
      refreshers: [],
      options: async ({ auth }) =>
        loadOptions({
          token: auth?.secret_text,
          path: betterStackApi.PATHS.escalationPolicies,
          emptyText: 'No escalation policies found. They need a paid Better Stack plan.',
          toLabel: (policy) => betterStackApi.text(policy['name']),
        }),
    }),
  incidentId: ({ description }: { description: string }) =>
    Property.ShortText({
      displayName: 'Incident ID',
      description: `${description} Use the ID from a Better Stack trigger or from a Find Incidents step.`,
      required: true,
    }),
  limit: () =>
    Property.Number({
      displayName: 'Maximum Results',
      description: 'The most rows to return. Leave empty for 100.',
      required: false,
      defaultValue: DEFAULT_LIMIT,
    }),
  status: ({ description }: { description: string }) =>
    Property.StaticDropdown({
      displayName: 'Status',
      description,
      required: false,
      options: { options: STATUSES.map((value) => ({ label: `${value.charAt(0).toUpperCase()}${value.slice(1)}`, value })) },
    }),
  yesNo: ({ displayName, description, yes, no }: { displayName: string; description: string; yes: string; no: string }) =>
    Property.StaticDropdown({
      displayName,
      description,
      required: false,
      options: {
        options: [
          { label: yes, value: 'true' },
          { label: no, value: 'false' },
        ],
      },
    }),
  alertSwitches,
  alertBody,
  monitorFields,
  monitorBody,
  limitOf,
};

function alertSwitches({ forUpdate }: { forUpdate: boolean }) {
  return {
    email: toggle({ displayName: 'Alert by E-mail', description: 'E-mail the person on call.', forUpdate, defaultValue: true }),
    sms: toggle({
      displayName: 'Alert by SMS',
      description: 'Text the person on call. Your Better Stack plan must include SMS alerts.',
      forUpdate,
      defaultValue: false,
    }),
    call: toggle({
      displayName: 'Alert by Phone Call',
      description: 'Phone the person on call. Your Better Stack plan must include phone calls.',
      forUpdate,
      defaultValue: false,
    }),
    push: toggle({
      displayName: 'Alert by Push Notification',
      description: 'Send a push notification to the Better Stack app of the person on call.',
      forUpdate,
      defaultValue: false,
    }),
  };
}

function alertBody(props: Record<string, unknown>): Record<string, unknown> {
  return betterStackApi.defined({
    email: toBoolean(props['email']),
    sms: toBoolean(props['sms']),
    call: toBoolean(props['call']),
    push: toBoolean(props['push']),
  });
}

function monitorFields({ forUpdate }: { forUpdate: boolean }) {
  const unchanged = forUpdate ? ' Leave empty to keep the current value.' : '';
  return {
    url: Property.ShortText({
      displayName: 'URL or Host',
      description: `The address to check, for example https://example.com. For Ping, TCP, UDP, SMTP, POP, IMAP and DNS monitors enter only the host, for example example.com.${unchanged}`,
      required: !forUpdate,
    }),
    monitorType: Property.StaticDropdown({
      displayName: 'What to Check',
      description: `How Better Stack decides that the site is up.${unchanged}`,
      required: !forUpdate,
      defaultValue: forUpdate ? undefined : 'status',
      options: { options: MONITOR_TYPES },
    }),
    name: Property.ShortText({
      displayName: 'Name',
      description: `The name of the monitor, shown in Better Stack and read out when it calls you.${unchanged}`,
      required: false,
    }),
    checkFrequency: Property.StaticDropdown({
      displayName: 'Check Every',
      description: `How often to check. Leave empty for ${forUpdate ? 'no change' : '3 minutes'}. Better Stack refuses an interval shorter than your plan allows.`,
      required: false,
      options: { options: CHECK_FREQUENCIES },
    }),
    requiredKeyword: Property.ShortText({
      displayName: 'Keyword',
      description: 'The text to look for on the page. Needed when What to Check is a keyword check or UDP.',
      required: false,
    }),
    expectedStatusCodes: Property.Array({
      displayName: 'Expected Status Codes',
      description: 'The HTTP status codes that count as up, for example 200 and 201. Needed when What to Check is "Returns one of the expected status codes".',
      required: false,
    }),
    port: Property.ShortText({
      displayName: 'Port',
      description: 'The port to check, for example 443. Needed for TCP, UDP, SMTP (25, 465 or 587), POP (110 or 995) and IMAP (143 or 993) monitors.',
      required: false,
    }),
    regions: Property.StaticMultiSelectDropdown({
      displayName: 'Regions',
      description: `Where to check from. Leave empty ${forUpdate ? 'to keep the current regions' : 'to check from every region'}.`,
      required: false,
      options: { options: REGIONS },
    }),
    ...alertSwitches({ forUpdate }),
    httpMethod: Property.StaticDropdown({
      displayName: 'HTTP Method',
      description: `The method of the check request. Leave empty for ${forUpdate ? 'no change' : 'GET'}.`,
      required: false,
      advanced: true,
      options: { options: HTTP_METHODS.map((value) => ({ label: value.toUpperCase(), value })) },
    }),
    requestBody: Property.LongText({
      displayName: 'Request Body',
      description: 'The body sent with a POST, PUT or PATCH check. For a DNS monitor, the domain to look up. For a UDP monitor, the content to send.',
      required: false,
      advanced: true,
    }),
    requestHeaders: Property.Object({
      displayName: 'Request Headers',
      description: `Headers to send with each check, as name and value.${forUpdate ? ' They replace every header the monitor has now.' : ''}`,
      required: false,
      advanced: true,
    }),
    verifySsl: onOff({
      displayName: 'Verify SSL Certificate',
      description: `Whether an invalid SSL certificate counts as down. Leave empty ${forUpdate ? 'to keep the current setting' : 'for on'}.`,
      advanced: true,
    }),
    followRedirects: onOff({
      displayName: 'Follow Redirects',
      description: `Whether the check follows HTTP redirects. Turn off to expect a 3xx status code. Leave empty ${forUpdate ? 'to keep the current setting' : 'for on'}.`,
      advanced: true,
    }),
    confirmationPeriod: Property.Number({
      displayName: 'Confirmation Period (Seconds)',
      description: `How long a failure must last before an incident starts. Leave empty for ${forUpdate ? 'no change' : 'right away'}.`,
      required: false,
      advanced: true,
    }),
    recoveryPeriod: Property.StaticDropdown({
      displayName: 'Recovery Period',
      description: `How long checks must pass before the incident resolves. Leave empty for ${forUpdate ? 'no change' : '3 minutes'}.`,
      required: false,
      advanced: true,
      options: { options: RECOVERY_PERIODS },
    }),
    escalationPolicyId: betterStackProps.escalationPolicy({
      description: 'Who is alerted and in what order. When set, the alert switches above are ignored.',
    }),
  };
}

function monitorBody(props: Record<string, unknown>): Record<string, unknown> {
  const statusCodes = betterStackApi.strings(props['expectedStatusCodes']).map(Number);
  const regions = betterStackApi.strings(props['regions']);
  const headers = Object.entries(betterStackApi.isRecord(props['requestHeaders']) ? props['requestHeaders'] : {}).map(
    ([name, value]) => ({ name, value: String(value) })
  );
  return betterStackApi.defined({
    url: betterStackApi.text(props['url']),
    monitor_type: betterStackApi.text(props['monitorType']),
    pronounceable_name: betterStackApi.text(props['name']),
    check_frequency: betterStackApi.number(props['checkFrequency']),
    required_keyword: betterStackApi.text(props['requiredKeyword']),
    expected_status_codes: statusCodes.length > 0 ? statusCodes : undefined,
    port: betterStackApi.text(props['port']),
    regions: regions.length > 0 ? regions : undefined,
    ...alertBody(props),
    http_method: betterStackApi.text(props['httpMethod']),
    request_body: betterStackApi.text(props['requestBody']),
    request_headers: headers.length > 0 ? headers : undefined,
    verify_ssl: toBoolean(props['verifySsl']),
    follow_redirects: toBoolean(props['followRedirects']),
    confirmation_period: betterStackApi.number(props['confirmationPeriod']),
    recovery_period: betterStackApi.number(props['recoveryPeriod']),
    escalation_policy_id: betterStackApi.text(props['escalationPolicyId']),
  });
}

function limitOf(value: unknown): number {
  const limit = betterStackApi.number(value);
  return limit === undefined || limit < 1 ? DEFAULT_LIMIT : Math.floor(limit);
}

function toggle({
  displayName,
  description,
  forUpdate,
  defaultValue,
}: {
  displayName: string;
  description: string;
  forUpdate: boolean;
  defaultValue: boolean;
}) {
  return forUpdate
    ? onOff({ displayName, description: `${description} Leave empty to keep the current setting.`, advanced: false })
    : Property.Checkbox({ displayName, description, required: false, defaultValue });
}

function onOff({ displayName, description, advanced }: { displayName: string; description: string; advanced: boolean }) {
  return Property.StaticDropdown({
    displayName,
    description,
    required: false,
    advanced,
    options: {
      options: [
        { label: 'On', value: 'true' },
        { label: 'Off', value: 'false' },
      ],
    },
  });
}

function toBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }
  return value === 'true' ? true : value === 'false' ? false : undefined;
}

async function loadOptions({
  token,
  path,
  emptyText,
  toLabel,
}: {
  token: string | undefined;
  path: string;
  emptyText: string;
  toLabel: (row: Record<string, unknown>) => string | undefined;
}) {
  if (token === undefined) {
    return { options: [], disabled: true, placeholder: 'Please connect your account first' };
  }
  try {
    const found = await betterStackApi.list({ token, path, limit: OPTIONS_LIMIT });
    const options = found.flatMap((row) => {
      const value = betterStackApi.text(row['id']);
      return value === undefined ? [] : [{ label: toLabel(row) ?? value, value }];
    });
    return options.length === 0 ? { options, disabled: false, placeholder: emptyText } : { options, disabled: false };
  } catch (error) {
    return {
      options: [],
      disabled: true,
      placeholder: error instanceof Error ? error.message : 'Better Stack could not be reached.',
    };
  }
}

const DEFAULT_LIMIT = 100;
const OPTIONS_LIMIT = 1000;
const STATUSES = ['up', 'down', 'paused', 'pending', 'maintenance', 'validating'];
const HTTP_METHODS = ['get', 'head', 'post', 'put', 'patch', 'options'];
const REGIONS = [
  { label: 'United States', value: 'us' },
  { label: 'Europe', value: 'eu' },
  { label: 'Asia', value: 'as' },
  { label: 'Australia', value: 'au' },
];
const MONITOR_TYPES = [
  { label: 'Website is up (returns a 2XX status code)', value: 'status' },
  { label: 'Returns one of the expected status codes', value: 'expected_status_code' },
  { label: 'Page contains a keyword', value: 'keyword' },
  { label: 'Page does not contain a keyword', value: 'keyword_absence' },
  { label: 'Host answers a ping', value: 'ping' },
  { label: 'TCP port accepts connections', value: 'tcp' },
  { label: 'UDP port answers with a keyword', value: 'udp' },
  { label: 'SMTP server answers', value: 'smtp' },
  { label: 'POP3 server answers', value: 'pop' },
  { label: 'IMAP server answers', value: 'imap' },
  { label: 'DNS server answers a query', value: 'dns' },
];
const CHECK_FREQUENCIES = [
  { label: '30 seconds', value: 30 },
  { label: '45 seconds', value: 45 },
  { label: '1 minute', value: 60 },
  { label: '2 minutes', value: 120 },
  { label: '3 minutes', value: 180 },
  { label: '5 minutes', value: 300 },
  { label: '10 minutes', value: 600 },
  { label: '15 minutes', value: 900 },
  { label: '30 minutes', value: 1800 },
];
const RECOVERY_PERIODS = [
  { label: 'Right away', value: 0 },
  { label: '1 minute', value: 60 },
  { label: '3 minutes', value: 180 },
  { label: '5 minutes', value: 300 },
  { label: '15 minutes', value: 900 },
  { label: '30 minutes', value: 1800 },
  { label: '1 hour', value: 3600 },
  { label: '2 hours', value: 7200 },
];
