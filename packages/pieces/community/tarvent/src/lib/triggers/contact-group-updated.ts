import { Property, TriggerStrategy, createTrigger } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventWebhook } from '../common/webhook';
import { tarventOutputSchemas } from '../output-schemas';

export const contactGroupUpdatedTrigger = createTrigger({
  auth: tarventAuth,
  name: 'tarvent_contact_group_updated',
  classification: 'READ',
  displayName: 'Contact Group Membership Changed',
  description: 'Triggers when a contact is added or removed from a group.',
  aiMetadata: {
    description: 'Fires when a contact is added to or removed from an audience group, with the direction (added vs. removed) selectable. Retried deliveries with the same event ID are ignored. Represents a change in group membership.',
  },
  type: TriggerStrategy.WEBHOOK,
  outputSchema: tarventOutputSchemas.contactEvent,
  propertyGroups: [
    { key: 'event', display: 'section', label: 'Event', icon: 'users', props: ['action'] },
    { key: 'filters', display: 'section', label: 'Only Fire When', icon: 'filter', props: ['audienceId', 'groupId', 'tagId'] },
    { key: 'output', display: 'section', label: 'Output', icon: 'sliders', props: ['include'] },
  ],
  props: {
    action: Property.StaticDropdown({
      displayName: 'Change',
      description: 'Fire when a contact joins or leaves a group.',
      required: true,
      display: 'cards',
      options: {
        options: [
          { label: 'Added', value: 'Add', description: 'Joined', icon: 'users' },
          { label: 'Removed', value: 'Remove', description: 'Left', icon: 'trash' },
        ],
      },
    }),
    audienceId: tarventCommon.audienceId(false, 'Only fire for contacts in this audience.'),
    groupId: tarventCommon.audienceGroupId(false, 'Only fire for contacts in this group. With Removed, a group the contact just left may not match.'),
    tagId: tarventCommon.tagId(false, 'Only fire for contacts with this tag.'),
    include: tarventCommon.include,
  },
  ...tarventWebhook.handlers({ type: 'contactGroupUpdated', storeKey: 'tarvent_contact_group_updated' }),
  sampleData: {
    "id": "000000000000000000",
    "dateUtc": "2022-09-27T17:37:26.482913Z",
    "accountId": "000000000000000000",
    "eventType": 1003,
    "initiator": {
      "source": 2,
      "ip": "0.0.0.0",
      "protocol": "IPv4",
      "httpVerb": "POST",
      "device": "Desktop",
      "software": "Outlook",
      "os": "Windows 11",
      "referrer": "https://gmail.com"
    },
    "payload": {
      "audienceId": "000000000000000000",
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
      }
    }
  },
});
