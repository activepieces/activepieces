import { TriggerStrategy, createTrigger } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventWebhook } from '../common/webhook';
import { tarventOutputSchemas } from '../output-schemas';

export const formSubmittedTrigger = createTrigger({
  auth: tarventAuth,
  name: 'tarvent_form_submitted',
  classification: 'READ',
  displayName: 'Form Submission Received',
  description: 'Triggers when a known or unknown contact submits a sign up, profile update, or other form.',
  aiMetadata: {
    description: 'Fires when a known or unknown contact submits a Tarvent form (sign-up, profile update, or other). Retried deliveries with the same event ID are ignored. Represents a form submission and its captured data.',
  },
  type: TriggerStrategy.WEBHOOK,
  outputSchema: tarventOutputSchemas.formEvent,
  propertyGroups: [
    { key: 'form', display: 'section', label: 'Form', icon: 'file', props: ['audienceId', 'formId'] },
    { key: 'filters', display: 'section', label: 'Only Fire When', icon: 'filter', props: ['groupId', 'tagId'] },
    { key: 'output', display: 'section', label: 'Output', icon: 'sliders', props: ['include'] },
  ],
  props: {
    audienceId: tarventCommon.audienceId(false, 'Only fire for contacts in this audience.'),
    formId: tarventCommon.audienceFormId(false, 'Only fire when this form is submitted.'),
    groupId: tarventCommon.audienceGroupId(false, 'Only fire for contacts in this group.'),
    tagId: tarventCommon.tagId(false, 'Only fire for contacts with this tag.'),
    include: tarventCommon.include,
  },
  ...tarventWebhook.handlers({ type: 'formSubmitted', storeKey: 'tarvent_form_submitted' }),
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
      formId: '000000000000000000',
      questionData: [{
        "questionText": "Question answer"
      }],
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
