import { createTrigger, TriggerStrategy } from '@activepieces/pieces-framework';
import { betterStackAuth } from '../auth';
import { betterStackApi } from '../common/client';
import { betterStackWebhooks } from '../common/webhooks';

export const betterStackTriggers = events().map(eventTrigger);

function eventTrigger({ name, displayName, toggle, event, when, note, sample, recent }: BetterStackEvent) {
  const withComment = toggle === 'on_incident_comment';
  const sampleData = betterStackWebhooks.flatEvent({ body: { event, ...sample }, withComment });
  return createTrigger({
    auth: betterStackAuth,
    name,
    classification: 'READ',
    displayName,
    description: `Triggers when ${when}`,
    aiMetadata: {
      description: `Fires once, within seconds, when ${when}.${note === undefined ? '' : ` ${note}`} Turning the flow on adds an outgoing webhook named "Activepieces: ${displayName}" to Better Stack and turning it off removes it; the Better Stack plan must include outgoing webhooks.`,
    },
    type: TriggerStrategy.WEBHOOK,
    props: {},
    sampleData,
    async onEnable(context) {
      await betterStackWebhooks.enable({
        token: context.auth.secret_text,
        store: context.store,
        webhookUrl: context.webhookUrl,
        name: `Activepieces: ${displayName}`,
        toggle,
      });
    },
    async onDisable(context) {
      await betterStackWebhooks.disable({ token: context.auth.secret_text, store: context.store });
    },
    async run(context) {
      return betterStackWebhooks.receive({ body: context.payload.body, withComment });
    },
    test:
      recent === undefined
        ? undefined
        : async (context) => {
            const found = await betterStackApi.list({
              token: context.auth.secret_text,
              path: recent.path,
              query: recent.query,
              limit: TEST_ROWS,
            });
            return found.length === 0 ? [sampleData] : found.map((row) => ({ event, ...row }));
          },
  });
}

function events(): BetterStackEvent[] {
  const incident = {
    id: '123456789',
    type: 'incident',
    attributes: {
      name: 'Acme homepage',
      call: false,
      sms: false,
      email: true,
      push: true,
      critical_alert: false,
      cause: 'Status 404',
      status: 'Started',
      shared: false,
      escalation_policy_id: null,
      incident_group_id: null,
      url: 'https://example.com/',
      http_method: 'get',
      regions: ['us', 'eu', 'as', 'au'],
      response_content: '404 Not Found',
      response_options: '{}',
      response_url: null,
      screenshot_url: 'https://example.com/incidents/25/screenshot.png',
      origin_url: null,
      slack_channels: [],
      started_at: '2026-11-02T17:37:56.662Z',
      acknowledged_at: null,
      acknowledged_by: null,
      resolved_at: null,
      resolved_by: null,
      metadata: {},
      team_id: 't123',
      team_name: 'Production',
    },
    relationships: { monitor: { data: { id: '2', type: 'monitor' } }, heartbeat: { data: null } },
  };
  const jane = { name: 'Jane Doe', email: 'jane@example.com' };
  const acknowledged = { status: 'Acknowledged', acknowledged_at: '2026-11-02T17:41:10.000Z', acknowledged_by: jane };
  const resolved = { ...acknowledged, status: 'Resolved', resolved_at: '2026-11-02T18:02:30.000Z', resolved_by: jane };
  const incidentWith = (changes: Record<string, unknown>) => ({ ...incident, attributes: { ...incident.attributes, ...changes } });
  const incidents = betterStackApi.PATHS.incidents;
  return [
    {
      name: 'new_incident',
      displayName: 'New Incident',
      toggle: 'on_incident_started',
      event: 'started',
      when: 'a new incident starts, for example because a monitor found a site down',
      sample: { data: incident },
      recent: { path: incidents, query: { sort: '-started_at' } },
    },
    {
      name: 'incident_acknowledged',
      displayName: 'Incident Acknowledged',
      toggle: 'on_incident_acknowledged',
      event: 'acknowledged',
      when: 'someone acknowledges an incident',
      note: 'Acknowledged By Name says who.',
      sample: { data: incidentWith(acknowledged) },
      recent: { path: incidents, query: { sort: '-started_at', acknowledged: 'true' } },
    },
    {
      name: 'incident_resolved',
      displayName: 'Incident Resolved',
      toggle: 'on_incident_resolved',
      event: 'resolved',
      when: 'an incident is resolved, by a person or because the check passes again',
      sample: { data: incidentWith(resolved) },
      recent: { path: incidents, query: { sort: '-started_at', resolved: 'true' } },
    },
    {
      name: 'incident_reopened',
      displayName: 'Incident Reopened',
      toggle: 'on_incident_reopened',
      event: 'reopened',
      when: 'a resolved incident is opened again',
      sample: { data: incident },
    },
    {
      name: 'new_incident_comment',
      displayName: 'New Incident Comment',
      toggle: 'on_incident_comment',
      event: 'comment',
      when: 'someone comments on an incident',
      note: 'Comment Content holds the text and the other fields describe the incident.',
      sample: {
        data: incidentWith(acknowledged),
        comment: {
          id: '4321',
          attributes: {
            content: 'Rolling back the last deploy.',
            created_at: '2026-11-02T17:45:00.000Z',
            updated_at: '2026-11-02T17:45:00.000Z',
            user_id: 42,
            user_email: 'jane@example.com',
          },
        },
      },
    },
    {
      name: 'monitor_changed',
      displayName: 'Monitor Changed',
      toggle: undefined,
      event: 'updated',
      when: 'a monitor is created, updated, paused, unpaused or deleted',
      note: 'Event says which of these happened. It does not fire when a monitor goes down; use New Incident for that.',
      sample: {
        data: {
          id: '2',
          type: 'monitor',
          attributes: {
            url: 'https://example.com',
            monitor_type: 'status',
            pronounceable_name: 'Acme homepage',
            monitor_group_id: null,
            paused: false,
            check_frequency: 180,
            request_timeout: 30,
            recovery_period: 180,
            confirmation_period: 0,
            required_keyword: null,
            http_method: 'get',
            request_body: '',
            request_headers: [],
            expected_status_codes: [],
            follow_redirects: true,
            remember_cookies: true,
            verify_ssl: true,
            regions: ['us', 'eu', 'as', 'au'],
            port: null,
            email: true,
            sms: false,
            call: false,
            push: false,
            critical_alert: false,
            team_wait: null,
            escalation_policy_id: null,
            ssl_expiration: null,
            domain_expiration: null,
            status: 'up',
            last_checked_at: '2026-11-02T17:35:46.000Z',
            paused_at: null,
            created_at: '2026-02-18T13:38:16.586Z',
            updated_at: '2026-11-02T17:36:20.202Z',
            team_id: 't123',
            team_name: 'Production',
            metadata: {},
          },
          relationships: { escalation_policy: { data: null } },
        },
      },
      recent: { path: betterStackApi.PATHS.monitors, query: { sort: '-updated_at' } },
    },
  ];
}

const TEST_ROWS = 5;

type BetterStackEvent = {
  name: string;
  displayName: string;
  toggle: string | undefined;
  event: string;
  when: string;
  note?: string;
  sample: Record<string, unknown>;
  recent?: { path: string; query: Record<string, string> };
};
