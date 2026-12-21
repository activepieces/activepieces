import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { shortIoAuth } from '../common/auth';
import { shortIoClient } from '../common/client';
import { shortIoLinkBody } from '../common/link-body';
import { shortIoLinks } from '../common/links';
import { shortIoSchemas } from '../common/output-schemas';
import { domainIdDropdown, folderIdDropdown } from '../common/props';

export const createShortLinkAction = createAction({
  auth: shortIoAuth,
  name: 'create-short-link',
  classification: 'WRITE',
  displayName: 'Create Short Link',
  description:
    'Create a short link, with optional path, title, UTM tags and expiry.',
  audience: 'human',
  aiMetadata: { description: 'Creates a new short link on a Short.io domain pointing to a target URL, with optional path/slug, title, UTM tags, expiration, click limit, cloaking, A/B split, and analytics integrations. Use to generate a shortened URL. Requires an original URL and a domain; not idempotent — each call creates a new link (set Allow Duplicates to avoid 409 conflicts on a repeated path).', idempotent: false },
  outputSchema: shortIoSchemas.legacyLink,
  props: {
    originalURL: Property.ShortText({
      displayName: 'Original URL',
      description: 'Where the short link sends visitors.',
      placeholder: 'https://example.com/spring-sale',
      required: true,
    }),
    domain: domainIdDropdown,
    title: Property.ShortText({
      displayName: 'Title',
      description: 'Name shown for the link in Short.io.',
      required: false,
      width: 'half',
    }),
    folderId: folderIdDropdown,
    cloaking: Property.Checkbox({
      displayName: 'Enable Cloaking',
      description:
        'Keeps the short URL in the address bar while showing the destination.',
      required: false,
    }),
    password: Property.ShortText({
      displayName: 'Password',
      description: 'Visitors must enter it to open the link.',
      required: false,
    }),
    redirectType: Property.StaticDropdown({
      displayName: 'Redirect Type',
      description: 'HTTP status code for the redirect. Empty: 302.',
      required: false,
      advanced: true,
      options: {
        disabled: false,
        options: [
          { label: '301 (Moved Permanently)', value: '301' },
          { label: '302 (Found)', value: '302' },
          { label: '303 (See Other)', value: '303' },
          { label: '307 (Temporary Redirect)', value: '307' },
          { label: '308 (Permanent Redirect)', value: '308' },
        ],
      },
    }),
    expiresAt: Property.DateTime({
      displayName: 'Expiration Date',
      description: 'After this, the link stops working.',
      required: false,
      width: 'half',
    }),
    expiredURL: Property.ShortText({
      displayName: 'Expired Redirect URL',
      description: 'Where visitors go once the link has expired.',
      placeholder: 'https://example.com/expired',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Labels for finding the link in Short.io.',
      required: false,
    }),
    utmSource: Property.ShortText({
      displayName: 'UTM Source',
      placeholder: 'newsletter',
      required: false,
      width: 'half',
    }),
    utmMedium: Property.ShortText({
      displayName: 'UTM Medium',
      placeholder: 'email',
      required: false,
      width: 'half',
    }),
    utmCampaign: Property.ShortText({
      displayName: 'UTM Campaign',
      placeholder: 'spring_sale',
      required: false,
      width: 'half',
    }),
    utmTerm: Property.ShortText({
      displayName: 'UTM Term',
      placeholder: 'running shoes',
      required: false,
      width: 'half',
    }),
    utmContent: Property.ShortText({
      displayName: 'UTM Content',
      placeholder: 'header_link',
      required: false,
    }),
    ttl: Property.Number({
      displayName: 'Auto-Delete After',
      description:
        'Seconds until the link is deleted for good. Minimum 604800 (7 days).',
      required: false,
    }),
    androidURL: Property.ShortText({
      displayName: 'Android URL',
      description: 'Destination for visitors on Android.',
      placeholder: 'https://example.com/android',
      required: false,
    }),
    iphoneURL: Property.ShortText({
      displayName: 'iPhone URL',
      description: 'Destination for visitors on iPhone.',
      placeholder: 'https://example.com/iphone',
      required: false,
    }),
    createdAt: Property.DateTime({
      displayName: 'Creation Time',
      description: 'Overrides when the link shows as created.',
      required: false,
      advanced: true,
    }),
    clicksLimit: Property.Number({
      displayName: 'Clicks Limit',
      description: 'The link stops working after this many clicks.',
      required: false,
      width: 'half',
    }),
    passwordContact: Property.Checkbox({
      displayName: 'Show Contact for Password Recovery',
      description: 'Shows your email so visitors can ask for the password.',
      required: false,
    }),
    skipQS: Property.Checkbox({
      displayName: 'Skip Query String Merge',
      description:
        "Don't pass the short link's query string on to the destination.",
      required: false,
      advanced: true,
    }),
    archived: Property.Checkbox({
      displayName: 'Archive Link',
      description: 'Hides the link from the dashboard. It keeps redirecting.',
      required: false,
      advanced: true,
    }),
    splitURL: Property.ShortText({
      displayName: 'Split URL',
      description: 'Second destination for an A/B test.',
      placeholder: 'https://example.com/variant-b',
      required: false,
    }),
    splitPercent: Property.Number({
      displayName: 'Split Percent',
      description: 'Share of visitors sent to Split URL, 1 to 100.',
      required: false,
    }),
    integrationAdroll: Property.ShortText({
      displayName: 'Adroll Integration ID',
      required: false,
      advanced: true,
    }),
    integrationFB: Property.ShortText({
      displayName: 'Facebook Integration ID',
      required: false,
      advanced: true,
    }),
    integrationGA: Property.ShortText({
      displayName: 'Google Analytics ID',
      required: false,
      advanced: true,
    }),
    integrationGTM: Property.ShortText({
      displayName: 'Google Tag Manager ID',
      required: false,
      advanced: true,
    }),
    allowDuplicates: Property.Checkbox({
      displayName: 'Allow Duplicates',
      description:
        'Create a new link even when one already points to the same URL.',
      required: false,
      advanced: true,
    }),
    path: Property.ShortText({
      displayName: 'Path',
      description: 'Ending after the domain. Empty: Short.io picks one.',
      placeholder: 'spring-sale',
      required: false,
      width: 'half',
    }),
  },
  propertyGroups: [
    {
      key: 'link',
      display: 'section',
      label: 'Link',
      icon: 'send',
      props: ['originalURL', 'domain', 'path', 'title'],
    },
    {
      key: 'organize',
      display: 'section',
      label: 'Organize',
      icon: 'inbox',
      props: ['folderId', 'tags'],
    },
    {
      key: 'expiry',
      display: 'section',
      label: 'Expiry',
      icon: 'calendar',
      props: ['expiresAt', 'clicksLimit', 'expiredURL', 'ttl'],
    },
    {
      key: 'utm',
      display: 'section',
      label: 'UTM Parameters',
      icon: 'tag',
      props: ['utmSource', 'utmMedium', 'utmCampaign', 'utmTerm', 'utmContent'],
    },
    {
      key: 'protection',
      display: 'section',
      label: 'Protection',
      icon: 'users',
      props: ['password', 'passwordContact', 'cloaking'],
    },
    {
      key: 'devices',
      display: 'section',
      label: 'Devices',
      icon: 'sliders',
      props: ['androidURL', 'iphoneURL'],
    },
    {
      key: 'split',
      display: 'section',
      label: 'A/B Split',
      icon: 'filter',
      props: ['splitURL', 'splitPercent'],
    },
  ],
  async run({ propsValue, auth }) {
    const domain = shortIoLinks.parseDomainProp(propsValue.domain);
    const body = {
      ...shortIoLinkBody.legacyLinkBody({ values: { ...propsValue }, now: Date.now() }),
      originalURL: propsValue.originalURL,
      domain: domain.hostname,
    };
    try {
      const response = await shortIoClient.request({ method: HttpMethod.POST, auth, path: '/links', body });
      return {
        success: true,
        message: 'Short link created successfully',
        data: shortIoLinks.scrubLink(response),
      };
    } catch (error) {
      return shortIoClient.rethrowWithHint({
        error,
        hints: {
          409: 'A short link with this path already exists but points to a different original URL.',
          400: 'Short.io rejected the link settings.',
        },
      });
    }
  },
});
