import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { constantContactAuth } from '../auth';
import { ccClient } from '../common/client';
import { upsertContactOutputSchema } from '../common/output-schemas';
import { ccInput, ccProps } from '../common/props';
import { ccData } from '../common/types';

export const createOrUpdateContact = createAction({
  auth: constantContactAuth,
  name: 'create_or_update_contact',
  classification: 'WRITE',
  displayName: 'Create or Update Contact',
  description:
    'Adds a contact, or updates the contact with the same email, and adds it to the selected lists. This works like a sign-up form: a new contact gets email permission (explicit, or pending confirmation when Confirmed Opt-in is on), and an existing contact, including one who had unsubscribed, is set to explicit with no confirmation email. It also restores a deleted contact with the same email, including its old lists. Only use it for people who agreed to receive your emails.',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a Constant Contact contact, or updates the one with the same email, and adds it to 1-50 lists. It acts as a sign-up form: a new contact gets explicit (or pending_confirmation with Confirmed Opt-in) permission, while an existing contact is set to explicit with no confirmation, so it RE-SUBSCRIBES a contact who unsubscribed (and restores a deleted contact with that email, with its old lists), so only use it when the person has consented to receive email. To edit an existing contact without touching consent, use the Update Contact action (update_contact_ai), which keeps the email permission. Repeating it with the same email updates the same contact.',
    idempotent: true,
  },
  outputSchema: upsertContactOutputSchema,
  propertyGroups: [
    { key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['consent_notice', 'email_address', 'list'] },
    { key: 'details', display: 'section', label: 'Name, work and phone', icon: 'type', props: ['first_name', 'last_name', 'job_title', 'company_name', 'phoner_number'] },
    { key: 'dates', display: 'section', label: 'Dates', icon: 'calendar', props: ['birthday_month', 'birthday_day', 'anniversary'] },
    { key: 'address', display: 'section', label: 'Address', icon: 'location', props: ['address_kind', 'street', 'city', 'state', 'postal_code', 'country'] },
    { key: 'custom', display: 'section', label: 'Custom fields', icon: 'sliders', props: ['custom_fields'] },
  ],
  props: {
    consent_notice: Property.MarkDown({
      variant: MarkdownVariant.WARNING,
      value: 'This also re-subscribes a contact who had unsubscribed. Only add people who agreed to get your emails.',
    }),
    email_address: Property.ShortText({
      displayName: 'Email',
      description: 'An existing contact with this email is updated.',
      placeholder: 'jane@example.com',
      required: true,
    }),
    list: ccProps.listsMulti({
      displayName: 'Lists',
      description: 'Pick 1 to 50 lists. Lists the contact is already on are kept.',
      required: true,
    }),
    first_name: ccProps.text({ displayName: 'First Name', description: 'Up to 50 characters.', placeholder: 'Jane', width: 'half' }),
    last_name: ccProps.text({ displayName: 'Last Name', description: 'Up to 50 characters.', placeholder: 'Doe', width: 'half' }),
    job_title: ccProps.text({ displayName: 'Job Title', description: 'Up to 50 characters.', placeholder: 'Marketing Manager', width: 'half' }),
    company_name: ccProps.text({ displayName: 'Company Name', description: 'Up to 50 characters.', placeholder: 'Acme Inc', width: 'half' }),
    phoner_number: ccProps.text({ displayName: 'Phone Number', description: 'Up to 25 characters.', placeholder: '+1 555 010 0199' }),
    birthday_month: ccProps.birthdayMonth({ width: 'half' }),
    birthday_day: ccProps.birthdayDay({ width: 'half' }),
    anniversary: ccProps.anniversary(),
    address_kind: ccProps.addressKind(),
    street: ccProps.text({ displayName: 'Street', description: 'Number and street.', placeholder: '123 Main St' }),
    city: ccProps.text({ displayName: 'City', placeholder: 'Boston', width: 'half' }),
    state: ccProps.text({ displayName: 'State or Province', placeholder: 'MA', width: 'half' }),
    postal_code: ccProps.text({ displayName: 'Postal Code', placeholder: '02108', width: 'half' }),
    country: ccProps.text({ displayName: 'Country', placeholder: 'United States', width: 'half' }),
    custom_fields: ccProps.customFields(),
    custom_fields_json: ccProps.customFieldsJson(),
  },
  async run({ auth, propsValue }) {
    const listIds = ccInput.idList({ value: propsValue.list, label: 'List', max: 50, required: true });
    const email = ccInput.optionalText(propsValue.email_address);
    if (email === undefined) {
      throw new Error('Email is required.');
    }
    const changes = ccInput.contactChanges({ ...propsValue });
    const phoneNumber = ccInput.textWithin({ value: propsValue.phoner_number, label: 'Phone Number', max: 25 });
    const customFields = ccInput.mergeCustomFields({
      json: ccInput.customFieldsFromJson({ value: propsValue.custom_fields_json, label: 'Custom Fields JSON' }),
      dynamic: ccInput.customFieldsFromDynamic(propsValue.custom_fields),
    });
    if (customFields.length > 50) {
      throw new Error('Constant Contact accepts at most 50 custom field values per contact.');
    }
    const response = await ccClient.request({
      accessToken: auth.access_token,
      method: 'POST',
      path: '/contacts/sign_up_form',
      operation: 'create or update contact',
      body: {
        email_address: email,
        first_name: changes.first_name,
        last_name: changes.last_name,
        job_title: changes.job_title,
        company_name: changes.company_name,
        phone_number: phoneNumber,
        birthday_month: changes.birthday_month,
        birthday_day: changes.birthday_day,
        anniversary: changes.anniversary,
        street_address: changes.street_address,
        custom_fields: customFields.length === 0 ? undefined : customFields,
        list_memberships: listIds,
      },
    });
    const contactId = ccData.textAt({ value: response.body, key: 'contact_id' });
    if (contactId === undefined) {
      throw new Error('Constant Contact accepted the contact but returned no contact ID.');
    }
    return { contact_id: contactId, action: ccData.textAt({ value: response.body, key: 'action' }) ?? (response.status === 201 ? 'created' : 'updated') };
  },
});
