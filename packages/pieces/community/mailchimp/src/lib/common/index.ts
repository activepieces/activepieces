import { Property, OAuth2PropertyValue, WebhookHandshakeStrategy } from '@activepieces/pieces-framework';
import {
  HttpRequest,
  HttpMethod,
  httpClient,
} from '@activepieces/pieces-common';
import mailchimp from '@mailchimp/mailchimp_marketing';
import { AuthenticationType } from '@activepieces/pieces-common';
import crypto from 'crypto';
import { mailchimpAuth } from '../..';
import { mailchimpApi } from './client';

const HANDSHAKE_PARAM = 'mc_handshake';

export const mailchimpCommon = {
  mailChimpListIdDropdown: Property.Dropdown<string,true,typeof mailchimpAuth>({
    auth: mailchimpAuth,
    displayName: 'Audience',
    refreshers: [],
    description: 'Your Mailchimp audience, also called a list.',
    required: true,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first',
        };
      }

      const authProp = auth as OAuth2PropertyValue;
      try {
        const listResponse = (await mailchimpCommon.getUserLists(
          authProp
        )) as any;

        const options = listResponse.lists.map((list: any) => ({
          label: list.name,
          value: list.id,
        }));

        if (options.length === 0) {
          return {
            disabled: false,
            options: [],
            placeholder: 'No audiences found.',
          };
        }

        return {
          disabled: false,
          options,
        };
      } catch {
        return {
          disabled: true,
          options: [],
          placeholder: 'Failed to load audiences. Check your connection.',
        };
      }
    },
  }),
  getUserLists: async (authProp: OAuth2PropertyValue) => {
    const access_token = authProp.access_token;
    const mailChimpServerPrefix =
      await mailchimpCommon.getMailChimpServerPrefix(access_token!);
    mailchimp.setConfig({
      accessToken: access_token,
      server: mailChimpServerPrefix,
    });

    // mailchimp types are not complete this is from the docs.
    return await (mailchimp as any).lists.getAllLists({
      fields: ['lists.id', 'lists.name', 'total_items'],
      count: 1000,
    });
  },

  mailChimpCampaignIdDropdown: Property.Dropdown<string,true,typeof mailchimpAuth >({
    auth: mailchimpAuth,
    displayName: 'Campaign',
    refreshers: [],
    description: 'Pick a campaign. Get Campaign Report needs a sent campaign.',
    required: true,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first',
        };
      }

      const authProp = auth as OAuth2PropertyValue;
      try {
        const campaignResponse = (await mailchimpCommon.getUserCampaigns(
          authProp
        )) as any;

        const options = campaignResponse.campaigns.map((campaign: any) => ({
          label: `${campaign.settings?.title || campaign.id} (${readableCampaignStatus(campaign.status)})`,
          value: campaign.id,
        }));

        if (options.length === 0) {
          return {
            disabled: false,
            options: [],
            placeholder: 'No campaigns found.',
          };
        }

        return {
          disabled: false,
          options,
          ...(options.length < campaignResponse.total_items
            ? { placeholder: `Showing the newest ${options.length} of ${campaignResponse.total_items} campaigns. Map a campaign ID to use an older one.` }
            : {}),
        };
      } catch (error) {
        return {
          disabled: true,
          options: [],
          placeholder: error instanceof Error ? error.message : 'Failed to load campaigns. Check your connection.',
        };
      }
    },
  }),

  getUserCampaigns: async (authProp: OAuth2PropertyValue, options?: { status?: string }) => {
    const client = createMailchimpClient({ accessToken: authProp.access_token });
    const campaigns: unknown[] = [];
    const seenIds = new Set<unknown>();
    let totalItems = 0;
    for (let page = 0; page < CAMPAIGN_DROPDOWN_MAX_PAGES; page++) {
      const body = await client.request<{ campaigns?: unknown[]; total_items?: number }>({
        method: HttpMethod.GET,
        path: '/campaigns',
        queryParams: {
          fields: 'campaigns.id,campaigns.settings.title,campaigns.status,total_items',
          count: 1000,
          offset: page * 1000,
          sort_field: 'create_time',
          sort_dir: 'DESC',
          ...(options?.status ? { status: options.status } : {}),
        },
        operation: 'list campaigns',
      });
      const batch = Array.isArray(body.campaigns) ? body.campaigns : [];
      campaigns.push(...batch.filter((campaign) => !seenIds.has(readCampaignId(campaign))));
      batch.forEach((campaign) => seenIds.add(readCampaignId(campaign)));
      totalItems = typeof body.total_items === 'number' ? body.total_items : campaigns.length;
      if (batch.length < 1000 || campaigns.length >= totalItems) {
        break;
      }
    }
    return { campaigns, total_items: totalItems };
  },

  mailChimpDraftCampaignIdDropdown: Property.Dropdown<string,true,typeof mailchimpAuth >({
    auth: mailchimpAuth,
    displayName: 'Campaign',
    refreshers: [],
    description: 'Only draft campaigns are listed.',
    required: true,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first',
        };
      }

      const authProp = auth as OAuth2PropertyValue;
      try {
        // Mailchimp only accepts the send action on campaigns in "save" (draft) status.
        const campaignResponse = (await mailchimpCommon.getUserCampaigns(
          authProp,
          { status: 'save' }
        )) as any;

        const options = campaignResponse.campaigns.map((campaign: any) => ({
          label: `${campaign.settings?.title || campaign.id}`,
          value: campaign.id,
        }));

        if (options.length === 0) {
          return {
            disabled: false,
            options: [],
            placeholder: 'No draft campaigns found.',
          };
        }

        return {
          disabled: false,
          options,
          ...(options.length < campaignResponse.total_items
            ? { placeholder: `Showing the newest ${options.length} of ${campaignResponse.total_items} drafts. Map a campaign ID to use an older one.` }
            : {}),
        };
      } catch (error) {
        return {
          disabled: true,
          options: [],
          placeholder: error instanceof Error ? error.message : 'Failed to load draft campaigns. Check your connection.',
        };
      }
    },
  }),

  mailChimpStoreIdDropdown: Property.Dropdown<string,true,typeof mailchimpAuth >({
    auth: mailchimpAuth,
    displayName: 'Store',
    refreshers: [],
    description: 'An e-commerce store connected to Mailchimp.',
    required: true,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Please connect your account first',
        };
      }

      const authProp = auth as OAuth2PropertyValue;
      try {
        const storeResponse = (await mailchimpCommon.getUserStores(
          authProp
        )) as any;

        const options = storeResponse.stores.map((store: any) => ({
          label: `${store.name} (${store.id})`,
          value: store.id,
        }));

        if (options.length === 0) {
          return {
            disabled: false,
            options: [],
            placeholder: 'No stores found.',
          };
        }

        return {
          disabled: false,
          options,
        };
      } catch {
        return {
          disabled: true,
          options: [],
          placeholder: 'Failed to load stores. Check your connection.',
        };
      }
    },
  }),

  getUserStores: async (authProp: OAuth2PropertyValue) => {
    const access_token = authProp.access_token;
    const mailChimpServerPrefix =
      await mailchimpCommon.getMailChimpServerPrefix(access_token!);
    mailchimp.setConfig({
      accessToken: access_token,
      server: mailChimpServerPrefix,
    });

    // Get stores with essential fields for dropdown
    return await (mailchimp as any).ecommerce.stores({
      fields: ['stores.id', 'stores.name', 'total_items'],
      count: 1000,
    });
  },
  getMailChimpServerPrefix: async (access_token: string) => {
    const mailChimpMetaDataRequest: HttpRequest<{ dc: string }> = {
      method: HttpMethod.GET,
      url: 'https://login.mailchimp.com/oauth2/metadata',
      headers: {
        Authorization: `OAuth ${access_token}`,
      },
      timeout: 15000,
    };
    return (await httpClient.sendRequest(mailChimpMetaDataRequest)).body['dc'];
  },
  enableWebhookRequest: async ({
    server,
    token,
    listId,
    webhookUrl,
    events,
  }: EnableTriggerRequestParams): Promise<string> => {
    const response = await httpClient.sendRequest<EnableTriggerResponse>({
      method: HttpMethod.POST,
      url: `https://${server}.api.mailchimp.com/3.0/lists/${listId}/webhooks`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token,
      },
      body: {
        url: webhookUrl,
        events,
        sources: {
          user: true,
          admin: true,
          api: true,
        },
      },
    });

    const { id: webhookId } = response.body;
    return webhookId;
  },
  disableWebhookRequest: async ({
    server,
    token,
    listId,
    webhookId,
  }: DisableTriggerRequestParams): Promise<void> => {
    await httpClient.sendRequest<EnableTriggerResponse>({
      method: HttpMethod.DELETE,
      url: `https://${server}.api.mailchimp.com/3.0/lists/${listId}/webhooks/${webhookId}`,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token,
      },
    });
  },
  mailChimpOptionalListIdDropdown: Property.Dropdown<string, false, typeof mailchimpAuth>({
    auth: mailchimpAuth,
    displayName: 'Audience',
    refreshers: [],
    description: 'Optional audience (list) to limit the search to. Leave empty to search every audience.',
    required: false,
    options: async ({ auth }) => listDropdownOptions(auth),
  }),
  mailChimpSegmentIdDropdown: Property.Dropdown<string, true, typeof mailchimpAuth>({
    auth: mailchimpAuth,
    displayName: 'Segment or Tag',
    refreshers: ['list_id'],
    description: 'Tag or static segment in the selected audience (saved segments cannot take members directly). Agents can pass the numeric ID of a static segment from List Segments.',
    required: true,
    options: async ({ auth, list_id }) => {
      if (!auth) {
        return { disabled: true, options: [], placeholder: 'Please connect your account first' };
      }
      if (typeof list_id !== 'string' || list_id.length === 0) {
        return { disabled: true, options: [], placeholder: 'Select an audience first' };
      }
      try {
        const client = createMailchimpClient({ accessToken: auth.access_token });
        const segments = await client.listAll<{ id: number; name: string; type: string }>({
          path: `/lists/${encodeURIComponent(list_id)}/segments`,
          itemsKey: 'segments',
          queryParams: { fields: 'segments.id,segments.name,segments.type,total_items', type: 'static' },
          operation: 'list segments',
        });
        return {
          disabled: false,
          options: segments.map((segment) => ({
            label: segment.name,
            value: String(segment.id),
          })),
        };
      } catch (error) {
        return {
          disabled: true,
          options: [],
          placeholder: error instanceof Error ? error.message : 'Could not load segments',
        };
      }
    },
  }),
  handshakeConfiguration: {
    strategy: WebhookHandshakeStrategy.QUERY_PRESENT,
    paramName: HANDSHAKE_PARAM,
  },
  withHandshakeMarker: (webhookUrl: string): string => {
    const url = new URL(webhookUrl);
    url.searchParams.set(HANDSHAKE_PARAM, '1');
    return url.toString();
  },
  respondToHandshake: async ({ payload }: { payload: HandshakePayload }) => {
    const method = payload.method?.toUpperCase();
    const hasEvent =
      typeof payload.body === 'object' && payload.body !== null && 'type' in payload.body;
    if (method === 'POST' || hasEvent) {
      throw new Error('Mailchimp event delivery, not a URL check; handled by the trigger run.');
    }
    return { status: 200, body: {} };
  },
  getMD5EmailHash: (email: string) => {
    return crypto.createHash('md5').update(email.toLowerCase()).digest('hex');
  },
};

async function listDropdownOptions(auth: OAuth2PropertyValue | undefined) {
  if (!auth) {
    return { disabled: true, options: [], placeholder: 'Please connect your account first' };
  }
  try {
    const client = createMailchimpClient({ accessToken: auth.access_token });
    const lists = await client.listAll<{ id: string; name: string }>({
      path: '/lists',
      itemsKey: 'lists',
      queryParams: { fields: 'lists.id,lists.name,total_items' },
      operation: 'list audiences',
    });
    return {
      disabled: false,
      options: lists.map((list) => ({ label: list.name, value: list.id })),
    };
  } catch (error) {
    return {
      disabled: true,
      options: [],
      placeholder: error instanceof Error ? error.message : 'Could not load audiences',
    };
  }
}

function createMailchimpClient({ accessToken }: { accessToken: string }) {
  return mailchimpApi.createClient({ accessToken });
}

type HandshakePayload = { method?: string; body: unknown };

function readableCampaignStatus(status: string): string {
  switch (status) {
    case 'save':
      return 'Draft';
    case 'paused':
      return 'Paused';
    case 'schedule':
      return 'Scheduled';
    case 'sending':
      return 'Sending';
    case 'sent':
      return 'Sent';
    case 'canceled':
      return 'Canceled';
    case 'canceling':
      return 'Canceling';
    case 'archived':
      return 'Archived';
    default:
      return status;
  }
}

type TriggerRequestParams = {
  server: string;
  token: string;
  listId: string;
};

type EnableTriggerRequestParams = TriggerRequestParams & {
  webhookUrl: string;
  events: object;
};

type DisableTriggerRequestParams = TriggerRequestParams & {
  webhookId: string;
};

type EnableTriggerResponse = {
  id: string;
  url: string;
  list_id: string;
};

function readCampaignId(campaign: unknown): unknown {
  return typeof campaign === 'object' && campaign !== null && 'id' in campaign ? campaign.id : campaign;
}

const CAMPAIGN_DROPDOWN_MAX_PAGES = 5;
