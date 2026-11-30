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

const WEBHOOK_TRIGGER_KEY = 'zendesk_new_ticket_webhook';

interface ZendeskOrganization {
  id: number;
  name: string;
}

interface ZendeskPayload {
  type?: string;
  ticket?: Record<string, unknown>;
}

export const newTicket = createTrigger({
  name: 'new_ticket',
  classification: 'READ',
  displayName: 'New Ticket',
  description: 'Fires when a new ticket is created.',
  aiMetadata: {
    description: 'Fires when a new ticket is created in Zendesk, delivered via a registered webhook. Represents a freshly opened support ticket; can optionally be scoped to a single organization, otherwise fires for all. Requires a Zendesk Trigger configured to notify the active webhook.',
  },
  auth: zendeskAuth,
  props: {
    setup: Property.MarkDown({
      value: "After you publish, open Zendesk **Admin Center → Objects and rules → Business rules → Triggers** and add a trigger that runs when a ticket is created. Set its action to **Notify active webhook**, pick the webhook whose name starts with **Activepieces New Ticket Webhook**, and send a JSON body with a `ticket` object. Fill its fields with Zendesk placeholders, such as `id` from `ticket.id`; add `organization_id` from `ticket.organization.id` to use the Organization filter.",
      variant: MarkdownVariant.INFO,
    }),
    organization_id: Property.Dropdown({
      auth: zendeskAuth,
      displayName: 'Organization',
      description: 'Only tickets from this organization. Empty: all.',
      refreshers: [],
      required: false,
      options: async ({ auth }) => {
        const authentication = auth;
        if (
          !authentication
        ) {
          return {
            placeholder: 'Connect your Zendesk account first',
            disabled: true,
            options: [],
          };
        }
        try {
          const response = await httpClient.sendRequest<{ organizations: ZendeskOrganization[] }>({
            url: `${getZendeskBaseUrl(auth)}/organizations.json`,
            method: HttpMethod.GET,
            authentication: getZendeskAuthentication(auth),
          });
          return {
            placeholder: 'Select an organization',
            options: [
              { label: 'All Organizations', value: 'all' },
              ...response.body.organizations.map((org: ZendeskOrganization) => ({
                label: org.name,
                value: org.id.toString(),
              })),
            ],
          };
        } catch (error) {
          return {
            placeholder: 'Error loading organizations',
            disabled: true,
            options: [],
          };
        }
      },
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
    subject: 'Subject',
    raw_subject: 'Raw Subject',
    description: 'Description',
    priority: null,
    status: 'open',
    recipient: null,
    requester_id: 8193592318236,
    submitter_id: 8193592318236,
    assignee_id: 8193592318236,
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
            name: `Activepieces New Ticket Webhook - ${Date.now()}`,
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
    const payload = context.payload.body as ZendeskPayload;
    if (!payload.ticket) {
      return [];
    }

    const ticket = payload.ticket;

    const organizationId = context.propsValue.organization_id;
    if (organizationId && organizationId !== 'all') {
      const ticketOrganizationId = (ticket as Record<string, unknown>).organization_id;
      if (!ticketOrganizationId || ticketOrganizationId.toString() !== organizationId) {
        return [];
      }
    }

    return [ticket];
  },
});
