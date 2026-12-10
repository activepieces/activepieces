import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { fathomAuth } from '../auth';
import { fathomClient, fathomInput, FathomEvent } from '../common/client';
import { CURRENCY_OPTIONS } from '../common/constants';
import { fathomProps } from '../common/props';
import { fathomSchemas } from '../common/schemas';

export const createEvent = createAction({
  name: 'create_event',
  displayName: 'Create Event',
  description:
    'Register a custom event name on a site and set the currency used for its value. Fathom now creates events automatically the first time they are tracked, so this sets (or updates) the event currency.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Register a custom event on a Fathom Analytics site by name and set the currency of its value (dollar, euro, …, integer or none). Fathom creates events automatically when they are first tracked; this call can run before that and works as an upsert keyed on the event name, so repeating it with the same inputs leaves the event unchanged. Currency is required: running it again with another currency, "none" included, replaces the event\'s currency.',
    idempotent: true,
  },
  auth: fathomAuth,
  outputSchema: fathomSchemas.eventCurrency,
  props: {
    site_id: fathomProps.site(),
    name: Property.ShortText({
      displayName: 'Event Name',
      description: 'The name of the event, exactly as tracked on your site (e.g. "Signup", "Purchase").',
      required: true,
    }),
    currency: Property.StaticDropdown({
      displayName: 'Currency',
      description: 'The currency of the event\'s value. Leave empty or pick "None" when it carries no value.',
      required: false,
      defaultValue: 'none',
      options: { options: CURRENCY_OPTIONS },
    }),
  },
  async run({ auth, propsValue }) {
    const currency = (propsValue.currency ?? '').trim() === '' ? 'none' : (propsValue.currency ?? '').trim();
    if (!CURRENCY_OPTIONS.some((option) => option.value === currency)) {
      throw new Error(`Currency "${currency}" is not valid. Use one of: ${CURRENCY_OPTIONS.map((option) => option.value).join(', ')}.`);
    }
    return fathomClient.request<FathomEvent>({
      token: auth.secret_text,
      method: HttpMethod.POST,
      path: ['sites', fathomInput.requireText({ value: propsValue.site_id, label: 'Site ID' }), 'events', 'currency'],
      body: {
        name: fathomInput.requireText({ value: propsValue.name, label: 'Event Name' }),
        currency,
      },
      operation: 'set the event currency',
    });
  },
});
