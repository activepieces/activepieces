import { createAction, Property } from '@activepieces/pieces-framework';
import { supacrmAuth } from '../common/auth';
import { SupacrmError, supacrmClient } from '../common/client';

export const logLine = createAction({
  auth: supacrmAuth,
  name: 'supacrm_log_line',
  classification: 'WRITE',
  displayName: 'Log a Line About a Person',
  description: 'Write what happened with a person (a call, an email, a meeting) and optionally set a reminder.',
  aiMetadata: {
    description:
      'Writes one line in the supacrm history of one person: the channel, what came back (outcome) and a note, signed with the key owner. Optionally sets the reminder for the next step. The person is found by name, company, email or LinkedIn profile URL; when nobody matches, nothing is written unless Add If Missing is on. It contacts nobody. Logging the same line twice writes it twice unless External ID is set.',
    idempotent: false,
  },
  props: {
    person: Property.ShortText({
      displayName: 'Person',
      description: 'Their email, LinkedIn profile URL, or name (with the company if the name is common).',
      placeholder: 'lena@orchard.com',
      required: true,
    }),
    channel: Property.StaticDropdown({
      displayName: 'Channel',
      description: 'Where it happened.',
      required: true,
      options: { options: supacrmClient.options(supacrmClient.CHANNELS) },
    }),
    outcome: Property.StaticDropdown({
      displayName: 'Outcome',
      description:
        'What came back. "Sent": you wrote and wait for an answer. "Replied": they answered. "Talked": you spoke. "Let be": nothing more to do.',
      required: true,
      options: { options: supacrmClient.options(supacrmClient.OUTCOMES) },
    }),
    note: Property.LongText({
      displayName: 'Note',
      description: 'What was said or what came back, in a line or two. The board shows the first sentence.',
      required: false,
    }),
    at: Property.DateTime({
      displayName: 'When',
      description: 'When it happened. Leave empty for now.',
      required: false,
    }),
    external_id: Property.ShortText({
      displayName: 'External ID',
      description:
        'The id of the event this line comes from, e.g. typeform:abc123. Logged again with the same id, it changes nothing.',
      required: false,
    }),
    reminder_due: Property.ShortText({
      displayName: 'Reminder Date',
      description: 'Sets a reminder: YYYY-MM-DD, or English words such as "tomorrow", "friday" or "in 2 weeks".',
      required: false,
    }),
    reminder_channel: Property.StaticDropdown({
      displayName: 'Reminder Channel',
      description: 'How you will follow up. Required with a Reminder Date.',
      required: false,
      options: { options: supacrmClient.options(supacrmClient.REMINDER_CHANNELS) },
    }),
    reminder_what: Property.ShortText({
      displayName: 'Reminder',
      description: 'What to do, in one plain sentence, e.g. "Email: send Lena the case study." Required with a Reminder Date.',
      required: false,
    }),
    create_if_missing: Property.Checkbox({
      displayName: 'Add If Missing',
      description: 'Add the person to supacrm when nobody matches, using the fields below.',
      required: false,
      defaultValue: false,
    }),
    new_name: Property.ShortText({
      displayName: 'New Person: Name',
      required: false,
    }),
    new_email: Property.ShortText({
      displayName: 'New Person: Email',
      required: false,
    }),
    new_linkedin_url: Property.ShortText({
      displayName: 'New Person: LinkedIn URL',
      required: false,
    }),
    new_company: Property.ShortText({
      displayName: 'New Person: Company',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const person = supacrmClient.nonEmpty(propsValue.person);
    if (!person) {
      throw new Error('Person is required.');
    }
    const lines = {
      done: doneOf(propsValue),
      ...nextOf(propsValue),
    };
    try {
      return await supacrmClient.callTool({ auth, name: supacrmClient.LOG_TOOL, args: { person, ...lines } });
    } catch (error) {
      if (!(error instanceof SupacrmError) || error.code !== 'nobody' || propsValue.create_if_missing !== true) {
        throw error;
      }
    }
    return supacrmClient.callTool({
      auth,
      name: supacrmClient.LOG_TOOL,
      args: { lead: leadOf({ person, propsValue }), ...lines },
    });
  },
});

function doneOf(propsValue: LogProps): Record<string, unknown> {
  const note = supacrmClient.nonEmpty(propsValue.note);
  const externalId = supacrmClient.nonEmpty(propsValue.external_id);
  const at = supacrmClient.nonEmpty(propsValue.at);
  if (at && Number.isNaN(Date.parse(at))) {
    throw new Error(`When "${at}" is not a date.`);
  }
  return {
    channel: propsValue.channel,
    outcome: propsValue.outcome,
    ...(note ? { note } : {}),
    ...(at ? { at: new Date(at).toISOString() } : {}),
    ...(externalId ? { externalId } : {}),
  };
}

function nextOf(propsValue: LogProps): { next?: Record<string, unknown> } {
  const due = supacrmClient.nonEmpty(propsValue.reminder_due);
  if (!due) {
    return {};
  }
  const what = supacrmClient.nonEmpty(propsValue.reminder_what);
  if (!propsValue.reminder_channel || !what) {
    throw new Error('A reminder needs its Reminder Channel and the Reminder sentence, not only a date.');
  }
  return { next: { channel: propsValue.reminder_channel, due, what } };
}

function leadOf({ person, propsValue }: { person: string; propsValue: LogProps }): Record<string, unknown> {
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(person);
  const isLinkedin = /^https?:\/\/([a-z]+\.)?linkedin\.com\//i.test(person);
  const name = supacrmClient.nonEmpty(propsValue.new_name) ?? (isEmail || isLinkedin ? undefined : person);
  const email = supacrmClient.nonEmpty(propsValue.new_email) ?? (isEmail ? person : undefined);
  const linkedinUrl = supacrmClient.nonEmpty(propsValue.new_linkedin_url) ?? (isLinkedin ? person : undefined);
  const company = supacrmClient.nonEmpty(propsValue.new_company);
  if (!name && !email) {
    throw new Error('Nobody in supacrm matches this person. To add them, give at least a name or an email.');
  }
  return {
    ...(name ? { name } : {}),
    ...(email ? { email } : {}),
    ...(linkedinUrl ? { linkedinUrl } : {}),
    ...(company ? { company } : {}),
  };
}

type LogProps = {
  note?: string;
  at?: string;
  external_id?: string;
  channel?: string;
  outcome?: string;
  reminder_due?: string;
  reminder_channel?: string;
  reminder_what?: string;
  new_name?: string;
  new_email?: string;
  new_linkedin_url?: string;
  new_company?: string;
};
