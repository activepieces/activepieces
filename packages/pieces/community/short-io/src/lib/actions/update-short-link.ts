import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { shortIoAuth } from '../common/auth';
import { shortIoClient } from '../common/client';
import { shortIoLinkBody } from '../common/link-body';
import { shortIoLinks } from '../common/links';
import { shortIoSchemas } from '../common/output-schemas';
import { domainIdDropdown, linkIdDropdown, folderIdDropdown } from '../common/props';

export const updateShortLinkAction = createAction({
  auth: shortIoAuth,
  name: 'update-short-link',
  classification: 'WRITE',
  displayName: 'Update Short Link',
  description:
    "Change a short link's destination, path, title or other settings.",
  audience: 'human',
  aiMetadata: { description: "Updates properties of an existing short link identified by its link ID — destination URL, path/slug, title, folder, UTM tags, expiration, cloaking, A/B split, and analytics integrations. Use to modify a link you already created rather than making a new one. Only the fields you set are changed; idempotent — re-sending the same values keyed on the link ID yields the same result.", idempotent: true },
  outputSchema: shortIoSchemas.legacyLink,
  props: {
    domain: domainIdDropdown,
    linkId: linkIdDropdown,
    changesInfo: Property.MarkDown({
      value: 'Empty fields keep their current value, except Tags and the checkboxes.',
      variant: MarkdownVariant.INFO,
    }),
    settingsWarning: Property.MarkDown({
      value: 'Always saved: empty Tags removes all tags, and an unticked box turns its setting off.',
      variant: MarkdownVariant.WARNING,
    }),
    originalURL: Property.ShortText({
      displayName: 'Original URL',
      description: 'Where the short link sends visitors.',
      placeholder: 'https://example.com/spring-sale',
      required: false,
    }),
    path: Property.ShortText({
      displayName: 'Path',
      description: 'Ending after the domain.',
      placeholder: 'spring-sale',
      required: false,
      width: 'half',
    }),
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
      advanced: true,
    }),
    redirectType: Property.StaticDropdown({
      displayName: 'Redirect Type',
      description: 'HTTP status code for the redirect.',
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
      description: "Replaces the link's tags. Left empty, it removes them.",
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
    }),
    archived: Property.Checkbox({
      displayName: 'Archive Link',
      description: 'Hides the link from the dashboard. It keeps redirecting.',
      required: false,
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
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Link to Update',
      icon: 'send',
      props: ['domain', 'linkId'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['changesInfo', 'originalURL', 'path', 'title', 'folderId'],
    },
    {
      key: 'settings',
      display: 'section',
      label: 'Tags and Switches',
      icon: 'tag',
      props: ['settingsWarning', 'tags', 'cloaking', 'passwordContact', 'skipQS', 'archived'],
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
    const linkId = shortIoClient.seg({ value: propsValue.linkId, label: 'Short Link' });
    const body = shortIoLinkBody.legacyLinkBody({ values: { ...propsValue }, now: Date.now() });
    try {
      const response = await shortIoClient.request({
        method: HttpMethod.POST,
        auth,
        path: `/links/${linkId}`,
        query: { domain_id: domain.id },
        body,
      });
      return {
        success: true,
        message: 'Short link updated successfully',
        data: shortIoLinks.scrubLink(response),
      };
    } catch (error) {
      return shortIoClient.rethrowWithHint({
        error,
        hints: {
          404: 'Short link not found. Check the link and domain.',
          400: 'Short.io rejected the link settings.',
          409: 'Another link on this domain already uses this path.',
        },
      });
    }
  },
});
