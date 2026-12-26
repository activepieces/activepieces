import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { pandadocAuth } from '../common/auth';
import { pandadocApi } from '../common/api';
import { pandadocInputs } from '../common/inputs';
import { pandadocSchemas } from '../common/schemas';
import {
  contactUpdateDropdown,
  countryDropdown,
  customCountryInput,
  stateDropdown,
  customStateInput,
  jobTitleDropdown,
  customJobTitleInput,
  industryDropdown,
  customIndustryInput,
} from '../common/dynamic-dropdowns';

export const createOrUpdateContact = createAction({
  auth: pandadocAuth,
  name: 'createOrUpdateContact',
  classification: 'WRITE',
  displayName: 'Create or Update Contact',
  description: 'Creates a new contact or updates an existing one.',
  audience: 'human',
  aiMetadata: {
    description: 'Create a PandaDoc contact, or update the selected one. Not idempotent in create mode: each call without a contact creates another one.',
    idempotent: false,
  },
  props: {
    contact_id: contactUpdateDropdown,
    update_note: Property.MarkDown({
      value: 'On an update, First Name, Last Name, Company, Phone, Street Address, City and Postal Code are cleared in PandaDoc if left empty. Empty dropdowns and Custom fields keep their value.',
      variant: MarkdownVariant.WARNING,
    }),
    email: Property.ShortText({ displayName: 'Email', required: false, placeholder: 'jane@example.com' }),
    first_name: Property.ShortText({ displayName: 'First Name', required: false, width: 'half' }),
    last_name: Property.ShortText({ displayName: 'Last Name', required: false, width: 'half' }),
    company: Property.ShortText({ displayName: 'Company', required: false, placeholder: 'Acme Inc' }),
    job_title: jobTitleDropdown,
    custom_job_title: customJobTitleInput,
    industry: industryDropdown,
    custom_industry: customIndustryInput,
    phone: Property.ShortText({ displayName: 'Phone', required: false, placeholder: '+14155550123' }),
    country: countryDropdown,
    custom_country: customCountryInput,
    state: stateDropdown,
    custom_state: customStateInput,
    street_address: Property.ShortText({ displayName: 'Street Address', required: false, placeholder: '500 Main Street' }),
    city: Property.ShortText({ displayName: 'City', required: false, width: 'half' }),
    postal_code: Property.ShortText({ displayName: 'Postal Code', required: false, width: 'half' }),
  },
  propertyGroups: [
    { key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['contact_id', 'update_note', 'email', 'first_name', 'last_name', 'phone'] },
    { key: 'company', display: 'section', label: 'Company', icon: 'inbox', props: ['company', 'job_title', 'custom_job_title', 'industry', 'custom_industry'] },
    { key: 'address', display: 'section', label: 'Address', icon: 'location', props: ['street_address', 'city', 'postal_code', 'state', 'custom_state', 'country', 'custom_country'] },
  ],
  outputSchema: pandadocSchemas['rawContact'],
  async run({ auth, propsValue }) {
    const values: Record<string, string | undefined> = {
      email: clearableText(propsValue.email),
      first_name: clearableText(propsValue.first_name),
      last_name: clearableText(propsValue.last_name),
      company: clearableText(propsValue.company),
      job_title: pandadocInputs.pickCustom({ value: propsValue.job_title, custom: propsValue.custom_job_title }),
      industry: pandadocInputs.pickCustom({ value: propsValue.industry, custom: propsValue.custom_industry }),
      phone: clearableText(propsValue.phone),
      country: pandadocInputs.pickCustom({ value: propsValue.country, custom: propsValue.custom_country }),
      state: pandadocInputs.pickCustom({ value: propsValue.state, custom: propsValue.custom_state }),
      street_address: clearableText(propsValue.street_address),
      city: clearableText(propsValue.city),
      postal_code: clearableText(propsValue.postal_code),
    };
    const body = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
    const contactId = pandadocInputs.optionalString(propsValue.contact_id);
    if (contactId !== undefined) {
      return pandadocApi.updateContactRaw({ apiKey: auth.secret_text, contactId, body });
    }
    return pandadocApi.createContactRaw({ apiKey: auth.secret_text, body });
  },
});

function clearableText(value: unknown): string | undefined {
  return typeof value === 'string' ? value.trim() : pandadocInputs.optionalString(value);
}
