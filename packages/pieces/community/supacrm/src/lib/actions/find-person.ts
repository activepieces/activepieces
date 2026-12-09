import { createAction, Property } from '@activepieces/pieces-framework';
import { supacrmAuth } from '../common/auth';
import { SupacrmError, supacrmClient } from '../common/client';

export const findPerson = createAction({
  auth: supacrmAuth,
  name: 'supacrm_find_person',
  classification: 'SEARCH',
  displayName: 'Find a Person',
  description: 'Get one person from supacrm: who they are, how to reach them, the reminder set and everything done with them.',
  aiMetadata: {
    description:
      'Looks up one person in supacrm by name, company, email or LinkedIn profile URL. Returns found=true with their record under person (identity, contact points, next reminder, done history newest first, signals), or found=false with the closest names when nobody matches. When several people match, person holds a short list to choose from. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    person: Property.ShortText({
      displayName: 'Person',
      description: 'Their email, LinkedIn profile URL, or name (with the company if the name is common).',
      placeholder: 'lena@orchard.com',
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: 'found', label: 'Found', format: 'boolean' },
      { key: 'person', label: 'Person', description: 'The record supacrm holds. Empty when nobody matched.' },
      { key: 'message', label: 'Message', description: 'Why nobody was found.' },
      { key: 'closest', label: 'Closest Matches', description: 'The nearest names when nobody matched.' },
    ],
  },
  async run({ auth, propsValue }) {
    const person = supacrmClient.nonEmpty(propsValue.person);
    if (!person) {
      throw new Error('Person is required.');
    }
    try {
      const record = await supacrmClient.callTool({ auth, name: supacrmClient.ASK_TOOL, args: { person } });
      return { found: true, person: record, message: null, closest: [] };
    } catch (error) {
      if (!(error instanceof SupacrmError) || error.code !== 'nobody') {
        throw error;
      }
      const closest = supacrmClient.isRecord(error.fix) && Array.isArray(error.fix['closest']) ? error.fix['closest'] : [];
      return { found: false, person: null, message: error.message, closest };
    }
  },
});
