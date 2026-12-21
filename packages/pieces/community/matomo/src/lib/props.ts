import { DynamicPropsValue, Property } from '@activepieces/pieces-framework';
import { matomoApi } from './api';
import { matomoAuth, MatomoAuthType } from './auth';

const CONNECT_FIRST = 'Connect your Matomo account first.';

export const matomoProps = { site, goal, report, items, visit: visitProps(), page: pageProps(), campaign: campaignProps(), siteOf };

function site({ description }: { description: string }) {
  return Property.Dropdown({
    auth: matomoAuth,
    displayName: 'Site',
    description: `${description} Leave empty to use the site of the connection.`,
    required: false,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return { disabled: true, placeholder: CONNECT_FIRST, options: [] };
      }
      try {
        const sites = await matomoApi.listSites({ auth: auth.props });
        return {
          disabled: false,
          options: sites.map((item) => ({ label: `${item.name} (${item.id})`, value: item.id })),
        };
      } catch {
        return { disabled: true, placeholder: 'Could not load the sites. Check the connection.', options: [] };
      }
    },
  });
}

function goal() {
  return Property.Dropdown({
    auth: matomoAuth,
    displayName: 'Goal',
    description: 'The goal that was reached. Goals are set up in Matomo under Goals > Manage Goals.',
    required: true,
    refreshers: ['site_id'],
    options: async ({ auth, site_id }) => {
      if (!auth) {
        return { disabled: true, placeholder: CONNECT_FIRST, options: [] };
      }
      try {
        const goals = await matomoApi.listGoals({ auth: auth.props, siteId: siteOf({ auth: auth.props, picked: site_id }) });
        return {
          disabled: false,
          placeholder: goals.length === 0 ? 'This site has no goals yet.' : undefined,
          options: goals.map((item) => ({ label: `${item.name} (${item.id})`, value: item.id })),
        };
      } catch {
        return { disabled: true, placeholder: 'Could not load the goals. Check the connection.', options: [] };
      }
    },
  });
}

function report() {
  return Property.Dropdown({
    auth: matomoAuth,
    displayName: 'Report',
    description:
      'The report to read. As a typed value this is a Matomo API method, such as VisitsSummary.get or Actions.getPageUrls.',
    required: true,
    refreshers: ['site_id'],
    options: async ({ auth, site_id }) => {
      if (!auth) {
        return { disabled: true, placeholder: CONNECT_FIRST, options: [] };
      }
      try {
        const reports = await matomoApi.listReports({
          auth: auth.props,
          siteId: siteOf({ auth: auth.props, picked: site_id }),
        });
        return { disabled: false, options: reports.map((item) => ({ label: item.name, value: item.value })) };
      } catch {
        return { disabled: true, placeholder: 'Could not load the reports. Check the connection.', options: [] };
      }
    },
  });
}

function items({ description }: { description: string }) {
  return Property.Array({
    displayName: 'Items',
    description,
    required: false,
    properties: {
      sku: Property.ShortText({ displayName: 'SKU', required: true }),
      name: Property.ShortText({ displayName: 'Name', required: false }),
      category: Property.ShortText({ displayName: 'Category', required: false }),
      price: Property.Number({ displayName: 'Price', required: false }),
      quantity: Property.Number({ displayName: 'Quantity', required: false, defaultValue: 1 }),
    },
  });
}

function visitProps() {
  return {
    user_id: Property.ShortText({
      displayName: 'User ID',
      description:
        'Who did this, as you know them: an email address or a customer number. Matomo joins everything with the same User ID into one visitor.',
      required: false,
    }),
    visitor_id: Property.ShortText({
      displayName: 'Visitor ID',
      description:
        'The Matomo visitor ID from the website (16 characters, the first part of the _pk_id cookie). Send it to attach this to the visit of that person, with its referrer and campaign. With no User ID, Visitor ID or Customer IP, Matomo records a new visitor.',
      required: false,
    }),
    customer_ip: Property.ShortText({
      displayName: 'Customer IP',
      description:
        'The IP address of the person. Matomo uses it for the location and to find their visit. Needs a token with write access to the site.',
      required: false,
      advanced: true,
    }),
    user_agent: Property.ShortText({
      displayName: 'User Agent',
      description:
        'The browser user agent of the person, for the device and browser reports. Leave empty and Matomo records an unknown browser.',
      required: false,
      advanced: true,
    }),
    country: Property.ShortText({
      displayName: 'Country',
      description:
        'The two letter country code of the person, such as us or de. Use it when you know the billing country but not the IP address. Needs a token with write access to the site.',
      required: false,
      advanced: true,
    }),
    region: Property.ShortText({
      displayName: 'Region',
      description: 'The region code, such as CA for California. Needs a token with write access to the site.',
      required: false,
      advanced: true,
    }),
    city: Property.ShortText({
      displayName: 'City',
      description: 'The name of the city. Needs a token with write access to the site.',
      required: false,
      advanced: true,
    }),
    referrer_url: Property.ShortText({
      displayName: 'Referrer URL',
      description:
        'The page that sent the person to you, such as https://www.google.com/. Matomo works out the channel from it. A campaign name wins over it.',
      required: false,
      advanced: true,
    }),
    custom_dimensions: Property.DynamicProperties({
      auth: matomoAuth,
      displayName: 'Custom Dimensions',
      description: 'A value for each custom dimension of the site.',
      required: false,
      refreshers: ['site_id'],
      advanced: true,
      props: async ({ auth, site_id }): Promise<DynamicPropsValue> => {
        if (!auth) {
          return {};
        }
        try {
          const dimensions = await matomoApi.listCustomDimensions({
            auth: auth.props,
            siteId: siteOf({ auth: auth.props, picked: site_id }),
          });
          return Object.fromEntries(
            dimensions.map((dimension) => [
              dimension.field,
              Property.ShortText({
                displayName: dimension.name,
                description: `Custom dimension of the ${dimension.scope}.`,
                required: false,
              }),
            ]),
          );
        } catch {
          return {};
        }
      },
    }),
    time: Property.DateTime({
      displayName: 'Time',
      description:
        'When it happened. Leave empty for now. Needs a token with write access to the site when it is older than 24 hours.',
      required: false,
      advanced: true,
    }),
  };
}

function pageProps() {
  return {
    url: Property.ShortText({
      displayName: 'Page URL',
      description:
        'The page this belongs to, such as https://example.com/checkout. Fill it in when the site only tracks its own URLs, or Matomo drops the request.',
      required: false,
      advanced: true,
    }),
  };
}

function campaignProps() {
  return {
    campaign_name: Property.ShortText({
      displayName: 'Campaign Name',
      description: 'The campaign to credit, as in the mtm_campaign or utm_campaign of the link the person came in on.',
      required: false,
      advanced: true,
    }),
    campaign_keyword: Property.ShortText({
      displayName: 'Campaign Keyword',
      description: 'The keyword of that campaign, as in mtm_kwd or utm_term.',
      required: false,
      advanced: true,
    }),
  };
}

function siteOf({ auth, picked }: { auth: MatomoAuthType; picked: unknown }): string {
  return typeof picked === 'string' && picked.trim() !== '' ? picked.trim() : auth.siteId;
}
