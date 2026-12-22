import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { bexioAuth } from '../auth';
import { BexioClient } from '../common/client';
import { bexioAi } from '../common/ai-helpers';
import { bexioOutputSchemas } from '../common/output-schemas';

export const updatePersonAction = createAction({
  auth: bexioAuth,
  name: 'update_person',
  classification: 'WRITE',
  displayName: 'Update Person',
  description: 'Update an existing person contact',
  audience: 'human',
  outputSchema: bexioOutputSchemas.contactOutputSchema,
  aiMetadata: { description: 'Updates fields on an existing person-type contact in Bexio identified by its contact id; only supplied fields change. Use to modify a known individual; pick Create Person to add a new one or Update Company for an organization. Resolve the contact id with Find Company or a contact lookup first. Idempotent: re-sending the same values converges to the same contact state.', idempotent: true },
  props: {
    contact_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Person',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const contacts = await client.get<Array<{
            id: number;
            contact_type_id: number;
            name_1: string;
            name_2?: string | null;
            nr?: string | null;
          }>>('/2.0/contact');

          const persons = contacts.filter((contact) => contact.contact_type_id === 2);

          return {
            disabled: false,
            options: persons.map((person) => {
              const name = person.name_2
                ? `${person.name_2} ${person.name_1}`
                : person.name_1;
              const label = person.nr ? `${name} (#${person.nr})` : name;
              return {
                label,
                value: person.id,
              };
            }),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load persons',
            options: [],
          };
        }
      },
    }),
    emptyFieldsNote: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.TIP,
    }),
    name_1: Property.ShortText({
      displayName: 'Last Name',
      required: false,
      width: 'half',
    }),
    name_2: Property.ShortText({
      displayName: 'First Name',
      description: 'Clearing this removes the current value.',
      required: false,
      width: 'half',
    }),
    nr: Property.ShortText({
      displayName: 'Contact Number',
      required: false,
      width: 'half',
    }),
    salutation_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Salutation',
      required: false,
      width: 'half',
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const salutations = await client.get<Array<{ id: number; name: string }>>('/2.0/salutation');

          return {
            disabled: false,
            options: salutations.map((sal) => ({
              label: sal.name,
              value: sal.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load salutations',
            options: [],
          };
        }
      },
    }),
    salutation_form: Property.Number({
      displayName: 'Salutation Form',
      description: 'Bexio salutation form number.',
      required: false,
      advanced: true,
    }),
    title_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Title',
      required: false,
      width: 'half',
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const titles = await client.get<Array<{ id: number; name: string }>>('/2.0/title');

          return {
            disabled: false,
            options: titles.map((title) => ({
              label: title.name,
              value: title.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load titles',
            options: [],
          };
        }
      },
    }),
    birthday: Property.ShortText({
      displayName: 'Birthday',
      placeholder: 'YYYY-MM-DD',
      required: false,
      width: 'half',
    }),
    street_name: Property.ShortText({
      displayName: 'Street',
      placeholder: 'Bahnhofstrasse',
      required: false,
      width: 'half',
    }),
    house_number: Property.ShortText({
      displayName: 'House Number',
      placeholder: '12',
      required: false,
      width: 'half',
    }),
    address_addition: Property.ShortText({
      displayName: 'Address Line 2',
      placeholder: 'Building C',
      required: false,
    }),
    postcode: Property.ShortText({
      displayName: 'Postcode',
      placeholder: '8001',
      required: false,
      width: 'half',
    }),
    city: Property.ShortText({
      displayName: 'City',
      placeholder: 'Zürich',
      required: false,
      width: 'half',
    }),
    country_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Country',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const countries = await client.get<Array<{ id: number; name: string; name_short: string; iso3166_alpha2: string }>>('/2.0/country');

          return {
            disabled: false,
            options: countries.map((country) => ({
              label: `${country.name} (${country.name_short})`,
              value: country.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load countries',
            options: [],
          };
        }
      },
    }),
    mail: Property.ShortText({
      displayName: 'Email',
      placeholder: 'info@example.ch',
      required: false,
      width: 'half',
    }),
    mail_second: Property.ShortText({
      displayName: 'Secondary Email',
      required: false,
      width: 'half',
    }),
    phone_fixed: Property.ShortText({
      displayName: 'Phone',
      placeholder: '+41 44 123 45 67',
      required: false,
      width: 'half',
    }),
    phone_fixed_second: Property.ShortText({
      displayName: 'Secondary Phone',
      required: false,
      width: 'half',
    }),
    phone_mobile: Property.ShortText({
      displayName: 'Mobile Phone',
      required: false,
      width: 'half',
    }),
    fax: Property.ShortText({
      displayName: 'Fax',
      required: false,
      width: 'half',
    }),
    url: Property.ShortText({
      displayName: 'Website',
      placeholder: 'https://example.ch',
      required: false,
      width: 'half',
    }),
    skype_name: Property.ShortText({
      displayName: 'Skype Name',
      required: false,
      width: 'half',
    }),
    remarks: Property.LongText({
      displayName: 'Remarks',
      description: 'Internal notes on the contact.',
      required: false,
    }),
    language_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Language',
      description: 'Language for documents sent to this contact.',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const languages = await client.get<Array<{ id: number; name: string }>>('/2.0/language');

          return {
            disabled: false,
            options: languages.map((lang) => ({
              label: lang.name,
              value: lang.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load languages',
            options: [],
          };
        }
      },
    }),
    contact_group_ids: Property.MultiSelectDropdown({
      auth: bexioAuth,
      displayName: 'Contact Groups',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const groups = await client.get<Array<{ id: number; name: string }>>('/2.0/contact_group');

          return {
            disabled: false,
            options: groups.map((group) => ({
              label: group.name,
              value: group.id.toString(),
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load contact groups',
            options: [],
          };
        }
      },
    }),
    contact_branch_ids: Property.MultiSelectDropdown({
      auth: bexioAuth,
      displayName: 'Sectors',
      required: false,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const branches = await client.get<Array<{ id: number; name: string }>>('/2.0/contact_branch');

          return {
            disabled: false,
            options: branches.map((branch) => ({
              label: branch.name,
              value: branch.id.toString(),
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load contact sectors',
            options: [],
          };
        }
      },
    }),
    user_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'User',
      description: 'Bexio user responsible for the contact.',
      required: false,
      width: 'half',
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const users = await client.get<Array<{ id: number; firstname: string | null; lastname: string | null; email: string }>>('/3.0/users');

          return {
            disabled: false,
            options: users.map((user) => ({
              label: `${user.firstname || ''} ${user.lastname || ''}`.trim() || user.email,
              value: user.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load users',
            options: [],
          };
        }
      },
    }),
    owner_id: Property.Dropdown({
      auth: bexioAuth,
      displayName: 'Owner',
      description: 'Bexio user who owns the contact.',
      required: false,
      width: 'half',
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Connect your Bexio account first',
            options: [],
          };
        }

        try {
          const client = new BexioClient(auth);
          const users = await client.get<Array<{ id: number; firstname: string | null; lastname: string | null; email: string }>>('/3.0/users');

          return {
            disabled: false,
            options: users.map((user) => ({
              label: `${user.firstname || ''} ${user.lastname || ''}`.trim() || user.email,
              value: user.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            placeholder: 'Failed to load users',
            options: [],
          };
        }
      },
    }),
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Contact to Update',
      icon: 'user',
      props: ['contact_id', 'emptyFieldsNote'],
    },
    {
      key: 'name',
      display: 'section',
      label: 'Name',
      icon: 'user',
      props: ['salutation_id', 'title_id', 'name_2', 'name_1', 'birthday', 'nr'],
    },
    {
      key: 'address',
      display: 'section',
      label: 'Address',
      icon: 'location',
      props: ['street_name', 'house_number', 'address_addition', 'postcode', 'city', 'country_id'],
    },
    {
      key: 'channels',
      display: 'section',
      label: 'Contact Details',
      icon: 'send',
      props: ['mail', 'mail_second', 'phone_fixed', 'phone_fixed_second', 'phone_mobile', 'fax', 'url', 'skype_name'],
    },
    {
      key: 'organisation',
      display: 'section',
      label: 'Organization',
      icon: 'tag',
      props: ['language_id', 'contact_group_ids', 'contact_branch_ids', 'remarks'],
    },
    {
      key: 'assignment',
      display: 'section',
      label: 'Responsibility',
      icon: 'users',
      props: ['user_id', 'owner_id'],
    },
  ],
  async run(context) {
    const client = new BexioClient(context.auth);
    const contactId = context.propsValue['contact_id'] as number;
    const props = context.propsValue;

    const requestBody: Record<string, unknown> = {
      contact_type_id: 2, // 2 = person
    };

    if (isSet(props['name_1'])) {
      requestBody['name_1'] = props['name_1'];
    }
    if (props['name_2'] !== undefined) {
      requestBody['name_2'] = props['name_2'] || null;
    }
    if (isSet(props['nr'])) {
      requestBody['nr'] = props['nr'];
    } else if (props['nr'] === '') {
      requestBody['nr'] = null;
    }
    if (isSet(props['salutation_id'])) {
      requestBody['salutation_id'] = props['salutation_id'];
    }
    if (isSet(props['salutation_form'])) {
      requestBody['salutation_form'] = props['salutation_form'];
    }
    if (isSet(props['title_id'])) {
      requestBody['title_id'] = props['title_id'];
    }
    if (isSet(props['birthday'])) {
      requestBody['birthday'] = props['birthday'];
    }
    if (isSet(props['street_name'])) {
      requestBody['street_name'] = props['street_name'];
    }
    if (isSet(props['house_number'])) {
      requestBody['house_number'] = props['house_number'];
    }
    if (isSet(props['address_addition'])) {
      requestBody['address_addition'] = props['address_addition'];
    }
    if (isSet(props['postcode'])) {
      requestBody['postcode'] = props['postcode'];
    }
    if (isSet(props['city'])) {
      requestBody['city'] = props['city'];
    }
    if (isSet(props['country_id'])) {
      requestBody['country_id'] = props['country_id'];
    }
    if (isSet(props['mail'])) {
      requestBody['mail'] = props['mail'];
    }
    if (isSet(props['mail_second'])) {
      requestBody['mail_second'] = props['mail_second'];
    }
    if (isSet(props['phone_fixed'])) {
      requestBody['phone_fixed'] = props['phone_fixed'];
    }
    if (isSet(props['phone_fixed_second'])) {
      requestBody['phone_fixed_second'] = props['phone_fixed_second'];
    }
    if (isSet(props['phone_mobile'])) {
      requestBody['phone_mobile'] = props['phone_mobile'];
    }
    if (isSet(props['fax'])) {
      requestBody['fax'] = props['fax'];
    }
    if (isSet(props['url'])) {
      requestBody['url'] = props['url'];
    }
    if (isSet(props['skype_name'])) {
      requestBody['skype_name'] = props['skype_name'];
    }
    if (isSet(props['remarks'])) {
      requestBody['remarks'] = props['remarks'];
    }
    if (isSet(props['language_id'])) {
      requestBody['language_id'] = props['language_id'];
    }
    if (props['contact_group_ids'] && Array.isArray(props['contact_group_ids']) && props['contact_group_ids'].length > 0) {
      requestBody['contact_group_ids'] = props['contact_group_ids'].join(',');
    }
    if (props['contact_branch_ids'] && Array.isArray(props['contact_branch_ids']) && props['contact_branch_ids'].length > 0) {
      requestBody['contact_branch_ids'] = props['contact_branch_ids'].join(',');
    }
    if (isSet(props['user_id'])) {
      requestBody['user_id'] = props['user_id'];
    }
    if (isSet(props['owner_id'])) {
      requestBody['owner_id'] = props['owner_id'];
    }

    const body = await bexioAi.fillRequired({
      auth: context.auth,
      getPath: `/2.0/contact/${contactId}`,
      body: requestBody,
      required: ['name_1', 'user_id', 'owner_id'],
    });
    const response = await client.post(`/2.0/contact/${contactId}`, body);

    return response;
  },
});

function isSet(value: unknown): boolean {
  return value !== undefined && value !== null && value !== '';
}
