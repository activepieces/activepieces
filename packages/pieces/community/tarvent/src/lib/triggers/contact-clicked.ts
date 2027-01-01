import { tarventAuth } from '../auth';
import { Property, TriggerStrategy, createTrigger } from '@activepieces/pieces-framework';
import { tarventCommon } from '../common';
import { tarventWebhook } from '../common/webhook';
import { tarventOutputSchemas } from '../output-schemas';

export const contactClickedTrigger = createTrigger({
  auth: tarventAuth,
  name: 'tarvent_contact_clicked',
  classification: 'READ',
  displayName: 'Email Link Clicked',
  description: 'Triggers when a link within a campaign or transactional email is clicked by a recipient.',
  aiMetadata: {
    description: 'Fires when a recipient clicks a link in a campaign or transactional email. Can be scoped by entity (campaign vs. transactional), by which campaign(s) qualify (any/all of the last 5, any within a recent window, or a specific campaign), by a specific link, and optionally by audience, group, or tag. Retried deliveries with the same event ID are ignored. Represents a click engagement event.',
  },
  type: TriggerStrategy.WEBHOOK,
  outputSchema: tarventOutputSchemas.clickEvent,
  propertyGroups: [
    { key: 'email', display: 'section', label: 'Email', icon: 'inbox', props: ['entity'] },
    { key: 'campaign', display: 'section', label: 'Campaign', icon: 'send', props: ['campaignType', 'campaignScope', 'campaignId', 'linkId'] },
    { key: 'filters', display: 'section', label: 'Only Fire When', icon: 'filter', props: ['audienceId', 'groupId', 'tagId'] },
    { key: 'output', display: 'section', label: 'Output', icon: 'sliders', props: ['include'] },
  ],
  props: {
    entity: tarventCommon.entity,
    campaignType: Property.StaticDropdown({
      displayName: 'Which Campaigns',
      description: 'Which campaigns fire the trigger.',
      required: true,
      defaultValue: 'BOTH',
      options: {
        options: [
          { label: 'Any campaign', value: 'BOTH' },
          { label: 'Any of the last 5', value: 'Any' },
          { label: 'All of the last 5', value: 'All' },
          { label: 'Any within a time window', value: 'AnyX' },
          { label: 'A specific campaign', value: 'Specific' },
        ],
      },
    }),
    campaignScope: tarventCommon.campaignScope,
    campaignId: tarventCommon.campaignId(false, 'Used only when you pick a specific campaign.', false, true),
    linkId: tarventCommon.campaignLinkId(false),
    audienceId: tarventCommon.audienceId(false, 'Only fire for contacts in this audience.'),
    groupId: tarventCommon.audienceGroupId(false, 'Only fire for contacts in this group.'),
    tagId: tarventCommon.tagId(false, 'Only fire for contacts with this tag.'),
    include: tarventCommon.include,
  },
  ...tarventWebhook.handlers({ type: 'contactClicked', storeKey: 'tarvent_contact_clicked' }),
  sampleData: {
    id: '000000000000000000',
    dateUtc: '2022-09-27T17:37:26.482913Z',
    accountId: '000000000000000000',
    eventType: 1003,
    initiator: {
      source: 2,
      ip: '0.0.0.0',
      protocol: 'IPv4',
      httpVerb: 'POST',
      device: 'Desktop',
      software: 'Outlook',
      os: 'Windows 11',
      referrer: 'https://gmail.com',
    },
    payload: {
      emailId: '000000000000000000',
      link: {
        id: '000000000000000000',
        url: 'https://yourdomain.com/yourpage'
      },
      contact: {
        id: '1594408175877314400',
        email: 'aptest+4@example.com',
        key: 'aptest+4@example.com',
        status: '1',
        rating: '',
        firstname: 'ApTest',
        lastname: 'Example',
        streetaddress: '',
        streetaddress2: '',
        addresslocality: '',
        addressregion: '',
        postalcode: '',
        addresscountry: '',
        longitude: '',
        latitude: '',
        language: '',
        timezone: '',
        sendformat: '1',
        optinsource: '6',
        optinip: '',
        optinutc: '10/21/2026 20:44:25',
        confirmedutc: '',
        confirmedip: '',
        createdutc: '10/21/2026 20:44:25',
        modifiedutc: '10/21/2026 20:44:25',
        groups: '[]',
        tags: '[]',
      },
    },
  }
});
