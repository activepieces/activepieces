import { MarkdownVariant, Property, TriggerStrategy, createTrigger } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventWebhook } from '../common/webhook';
import { tarventOutputSchemas } from '../output-schemas';

export const campaignSendFinishedTrigger = createTrigger({
  auth: tarventAuth,
  name: 'tarvent_campaign_send_finished',
  classification: 'READ',
  displayName: 'Campaign Sent',
  description: 'Triggers each time a campaign is delivered to a contact.',
  aiMetadata: {
    description: 'Fires once per contact each time a campaign is delivered to them, optionally scoped to a specific audience, group, or tag. High volume: it fires for every recipient of the campaign.',
  },
  type: TriggerStrategy.WEBHOOK,
  outputSchema: tarventOutputSchemas.contactEvent,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Only Fire When', icon: 'filter', props: ['fires_note', 'audienceId', 'groupId', 'tagId'] },
    { key: 'output', display: 'section', label: 'Output', icon: 'sliders', props: ['include'] },
  ],
  props: {
    fires_note: Property.MarkDown({ value: 'Fires once for every contact the campaign is sent to.', variant: MarkdownVariant.WARNING }),
    audienceId: tarventCommon.audienceId(false, 'Only fire for contacts in this audience.'),
    groupId: tarventCommon.audienceGroupId(false, 'Only fire for contacts in this group.'),
    tagId: tarventCommon.tagId(false, 'Only fire for contacts with this tag.'),
    include: tarventCommon.include,
  },
  ...tarventWebhook.handlers({ type: 'campaignSendFinished', storeKey: 'tarvent_campaign_send_finished' }),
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
      audienceId: '000000000000000000',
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
