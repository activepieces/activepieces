import {
  createTrigger,
  MarkdownVariant,
  Property,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import {
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import { zendeskAuth } from '../auth';
import { getZendeskAuthentication, getZendeskBaseUrl } from '../common/client';

const WEBHOOK_TRIGGER_KEY = 'zendesk_suspended_ticket_webhook';

interface ZendeskTicket {
  id: number;
  subject: string;
  description: string;
  status: string;
  priority: string;
  organization_id?: number;
  requester_id: number;
  assignee_id?: number;
  created_at: string;
  updated_at: string;
  tags: string[];
}

export const newSuspendedTicket = createTrigger({
  name: 'new_suspended_ticket',
  classification: 'READ',
  displayName: 'New Suspended Ticket',
  description: 'Fires when a ticket is suspended.',
  aiMetadata: {
    description: 'Fires when a ticket transitions to suspended status in Zendesk, delivered via a registered webhook. Represents a ticket flagged as suspended (which auto-deletes after 14 days); can optionally be scoped to a single organization ID. Requires a Zendesk Trigger configured to notify the active webhook.',
  },
  auth: zendeskAuth,
  props: {
    setup: Property.MarkDown({
      value: "After you publish, open Zendesk **Admin Center → Objects and rules → Business rules → Triggers** and add a trigger that runs when a ticket should start this flow. Set its action to **Notify active webhook**, pick the webhook whose name starts with **Activepieces Suspended Ticket Webhook**, and send a JSON body with a `ticket` object holding `status` from `ticket.status`, and `organization_id` from `ticket.organization.id` to use the Organization ID filter.",
      variant: MarkdownVariant.INFO,
    }),
    organization_filter: Property.ShortText({
      displayName: 'Organization ID',
      description: 'Only tickets from this organization. Empty: all.',
      placeholder: '360001234567',
      required: false,
    }),
  },
  type: TriggerStrategy.WEBHOOK,
  sampleData: {
    url: 'https://example.zendesk.com/api/v2/tickets/5.json',
    id: 5,
    external_id: null,
    via: {
      channel: 'web',
      source: {
        from: {},
        to: {},
        rel: null,
      },
    },
    created_at: '2023-03-25T02:39:41Z',
    updated_at: '2023-03-25T02:39:41Z',
    type: null,
    subject: 'Suspended Ticket',
    raw_subject: 'Suspended Ticket',
    description: 'This ticket has been suspended',
    priority: null,
    status: 'suspended',
    recipient: null,
    requester_id: 8193592318236,
    submitter_id: 8193592318236,
    assignee_id: null,
    organization_id: 8193599387420,
    group_id: 8193569448092,
    collaborator_ids: [],
    follower_ids: [],
    email_cc_ids: [],
    forum_topic_id: null,
    problem_id: null,
    has_incidents: false,
    is_public: true,
    due_at: null,
    tags: [],
    custom_fields: [],
    satisfaction_rating: null,
    sharing_agreement_ids: [],
    custom_status_id: 8193592472348,
    fields: [],
    followup_ids: [],
    ticket_form_id: 8193569410076,
    brand_id: 8193583542300,
    allow_channelback: false,
    allow_attachments: true,
    from_messaging_channel: false,
    audit: {
      id: 12345,
      ticket_id: 5,
      created_at: '2023-03-25T02:39:41Z',
      author_id: 8193592318236,
      events: [
        {
          id: 67890,
          type: 'Change',
          field_name: 'status',
          previous_value: 'open',
          value: 'suspended',
        },
      ],
    },
  },
  async onEnable(context) {
    const authentication = context.auth;
    
    try {
      const response = await httpClient.sendRequest<{
        webhook: { id: string };
      }>({
        url: `${getZendeskBaseUrl(authentication)}/webhooks`,
        method: HttpMethod.POST,
        headers: {
          'Content-Type': 'application/json',
        },
        authentication: getZendeskAuthentication(authentication),
        body: {
          webhook: {
            name: `Activepieces Suspended Ticket Webhook - ${Date.now()}`,
            endpoint: context.webhookUrl,
            http_method: 'POST',
            request_format: 'json',
            status: 'active',
            subscriptions: ['conditional_ticket_events'],
          },
        },
      });

      await context.store.put<string>(WEBHOOK_TRIGGER_KEY, response.body.webhook.id);
    } catch (error) {
      throw new Error(`Failed to register webhook: ${(error as Error).message}`);
    }
  },

  async onDisable(context) {
    const authentication = context.auth;
    const webhookId = await context.store.get<string>(WEBHOOK_TRIGGER_KEY);

    if (webhookId) {
      try {
        await httpClient.sendRequest({
          url: `${getZendeskBaseUrl(authentication)}/webhooks/${webhookId}`,
          method: HttpMethod.DELETE,
          authentication: getZendeskAuthentication(authentication),
        });
      } catch (error) {
        console.warn(`Warning: Failed to delete webhook ${webhookId}:`, (error as Error).message);
      } finally {
        await context.store.delete(WEBHOOK_TRIGGER_KEY);
      }
    }
  },

  async run(context) {
    const payload = context.payload.body as { ticket?: ZendeskTicket };
    if (!payload.ticket) {
      return [];
    }

    const ticket = payload.ticket;
    if (ticket.status !== 'suspended') {
      return [];
    }

    const organizationFilter = context.propsValue.organization_filter;
    if (organizationFilter && ticket.organization_id?.toString() !== organizationFilter) {
      return [];
    }

    return [ticket];
  },
});
