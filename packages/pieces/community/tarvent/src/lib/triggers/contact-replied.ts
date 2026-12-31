import { TriggerStrategy, createTrigger } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventWebhook } from '../common/webhook';
import { tarventOutputSchemas } from '../output-schemas';

export const contactRepliedTrigger = createTrigger({
  auth: tarventAuth,
  name: 'tarvent_contact_replied',
  classification: 'READ',
  displayName: 'Contact Replied',
  description: 'Triggers when a contact replies.',
  aiMetadata: {
    description: 'Fires when a contact replies to a campaign or transactional email. Retried deliveries with the same event ID are ignored. Represents an inbound reply from a recipient.',
  },
  type: TriggerStrategy.WEBHOOK,
  outputSchema: tarventOutputSchemas.emailEvent,
  propertyGroups: [
    { key: 'email', display: 'section', label: 'Email', icon: 'inbox', props: ['entity'] },
    { key: 'filters', display: 'section', label: 'Only Fire When', icon: 'filter', props: ['audienceId', 'groupId', 'tagId'] },
    { key: 'output', display: 'section', label: 'Output', icon: 'sliders', props: ['include'] },
  ],
  props: {
    entity: tarventCommon.entity,
    audienceId: tarventCommon.audienceId(false, 'Only fire for contacts in this audience.'),
    groupId: tarventCommon.audienceGroupId(false, 'Only fire for contacts in this group.'),
    tagId: tarventCommon.tagId(false, 'Only fire for contacts with this tag.'),
    include: tarventCommon.include,
  },
  ...tarventWebhook.handlers({ type: 'contactReplied', storeKey: 'tarvent_contact_replied' }),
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
      bounce: {
        type: 100,
        response: 'smtp;550 5.1.1 The email account that you tried to reach does not exist.'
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
