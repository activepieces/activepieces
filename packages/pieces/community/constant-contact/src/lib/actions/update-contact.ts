import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { constantContactAuth } from '../auth';
import { ccContacts } from '../common/client';
import { contactOutputSchema } from '../common/output-schemas';
import { ccInput, ccProps } from '../common/props';

export const updateContact = createAction({
  auth: constantContactAuth,
  name: 'update_contact',
  classification: 'WRITE',
  displayName: 'Update Contact',
  description:
    'Changes the details of an existing contact. Only the fields you fill in are changed; everything else, including email permission and current list memberships, is kept. Empty fields cannot be used to clear a value.',
  audience: 'human',
  aiMetadata: {
    description: 'Updates the given fields of one existing Constant Contact contact, keeping all other fields, lists and email permission.',
    idempotent: true,
  },
  outputSchema: contactOutputSchema,
  propertyGroups: [
    { key: 'contact', display: 'section', label: 'Contact to update', icon: 'user', props: ['contact'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'type', props: ['changes_notice', 'first_name', 'last_name', 'job_title', 'company_name', 'phone_number', 'phone_kind'] },
    { key: 'dates', display: 'section', label: 'Dates', icon: 'calendar', props: ['birthday_month', 'birthday_day', 'anniversary'] },
    { key: 'address', display: 'section', label: 'Address', icon: 'location', props: ['address_kind', 'street', 'city', 'state', 'postal_code', 'country'] },
    { key: 'lists', display: 'section', label: 'Lists and custom fields', icon: 'sliders', props: ['add_to_lists', 'custom_fields'] },
  ],
  props: {
    contact: ccProps.contactRef({
      displayName: 'Contact Email or ID',
      description: 'Email of the contact, or its contact ID from an earlier step.',
      placeholder: 'jane@example.com',
    }),
    changes_notice: Property.MarkDown({
      variant: MarkdownVariant.INFO,
      value: 'Empty fields keep their current value.',
    }),
    first_name: ccProps.text({ displayName: 'First Name', description: 'Up to 50 characters.', placeholder: 'Jane', width: 'half' }),
    last_name: ccProps.text({ displayName: 'Last Name', description: 'Up to 50 characters.', placeholder: 'Doe', width: 'half' }),
    job_title: ccProps.text({ displayName: 'Job Title', description: 'Up to 50 characters.', placeholder: 'Marketing Manager', width: 'half' }),
    company_name: ccProps.text({ displayName: 'Company Name', description: 'Up to 50 characters.', placeholder: 'Acme Inc', width: 'half' }),
    phone_number: ccProps.text({ displayName: 'Phone Number', description: 'Replaces the number of the same type, or adds one (max 3).', placeholder: '+1 555 010 0199', width: 'half' }),
    phone_kind: ccProps.phoneKind({ width: 'half' }),
    birthday_month: ccProps.birthdayMonth({ width: 'half' }),
    birthday_day: ccProps.birthdayDay({ width: 'half' }),
    anniversary: ccProps.anniversary(),
    address_kind: ccProps.addressKind(),
    street: ccProps.text({ displayName: 'Street', description: 'Updates the address of the selected type, or adds one.', placeholder: '123 Main St' }),
    city: ccProps.text({ displayName: 'City', placeholder: 'Boston', width: 'half' }),
    state: ccProps.text({ displayName: 'State or Province', placeholder: 'MA', width: 'half' }),
    postal_code: ccProps.text({ displayName: 'Postal Code', placeholder: '02108', width: 'half' }),
    country: ccProps.text({ displayName: 'Country', placeholder: 'United States', width: 'half' }),
    add_to_lists: ccProps.listsMulti({
      displayName: 'Add to Lists',
      description: 'The contact stays on the lists it is already on.',
      required: false,
    }),
    custom_fields: ccProps.customFields(),
  },
  async run({ auth, propsValue }) {
    const changes = {
      ...ccInput.contactChanges({ ...propsValue }),
      custom_fields: ccInput.customFieldsFromDynamic(propsValue.custom_fields),
      add_list_ids: ccInput.idList({ value: propsValue.add_to_lists, label: 'Add to Lists', max: 50, required: false }),
    };
    if (!ccInput.hasChanges(changes)) {
      throw new Error('Fill in at least one field to change.');
    }
    const contactId = await ccContacts.resolveContactId({ accessToken: auth.access_token, value: propsValue.contact, label: 'Contact Email or ID' });
    return ccContacts.updateContact({ accessToken: auth.access_token, contactId, changes });
  },
});
