import { emailitClient } from '../common/client';
import { emailitDropdowns } from '../common/dropdowns';
import { emailitSchemas } from '../common/output-schemas';
import { createEmailitWebhookTrigger, getEventObject } from '../common/webhook';

const sampleObject = {
  object: 'form_submission',
  id: 'fsub_2xGk7Nq1VbD5sR8tLmW3eYhC6aP',
  form: {
    id: 'frm_2xFh3Ka9LmP2nR6tVwB8cDqY5sZ',
    name: 'Newsletter signup',
  },
  variant: 'control',
  contact: {
    id: 'con_2xFh3Ka9LmP2nR6tVwB8cDqY5sZ',
    email: 'ada@example.com',
    first_name: 'Ada',
    last_name: 'Lovelace',
    custom_fields: {},
  },
  payload: {
    email: 'ada@example.com',
    first_name: 'Ada',
    email_consent: true,
  },
  created_at: '2026-10-01T12:15:00.000Z',
};

export const formSubmittedTrigger = createEmailitWebhookTrigger({
  name: 'form_submitted',
  displayName: 'Form Submitted',
  description: 'Triggers immediately when a visitor completes and submits an Emailit form.',
  aiDescription:
    'Fires via a signed Emailit webhook whenever a visitor submits an Emailit signup or lead capture form (form.submitted). Optionally filter to a single form by Form ID. Returns the submission ID, form metadata, linked contact, and submitted payload fields.',
  outputSchema: emailitSchemas.formSubmittedWebhookEvent,
  events: ['form.submitted'],
  props: {
    form_id: emailitDropdowns.formFilter(),
  },
  filterEvent(event, propsValue) {
    const targetFormId = typeof propsValue.form_id === 'string' ? propsValue.form_id.trim() : '';
    if (!targetFormId) {
      return true;
    }
    const obj = getEventObject(event);
    const form = emailitClient.isRecord(obj['form']) ? obj['form'] : undefined;
    return form?.['id'] === targetFormId || obj['form_id'] === targetFormId;
  },
  sampleData: {
    event_id: 'evt_2xGl1St5ZfH9wV2xPqA7iClG0eT',
    type: 'form.submitted',
    object: sampleObject,
    data: { object: sampleObject },
  },
});
