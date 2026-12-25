import { assertWriteSucceeded } from '../common/request';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import {
  createAction,
  Property,
  InputPropertyMap,
  MarkdownVariant,
} from '@activepieces/pieces-framework';
import {
  companyDropdown,
  contactLabel,
  loadCompanyOptions,
  loadRecordForEdit,
  loadUserOptions,
  recordToUpdateDropdown,
  tagsDropdown,
} from '../common/props';
import { moduleFields } from '../common/module-fields';
import { biginApiService } from '../common/request';

export const updateContact = createAction({
  auth: biginAuth,
  name: 'updateContact',
  classification: 'WRITE',
  displayName: 'Update Contact',
  description: 'Updates a contact in Bigin',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyAckWithMessage,
  propertyGroups: [
    {
      key: 'record',
      display: 'section',
      label: 'Contact to Update',
      icon: 'user',
      props: ['contactId'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'type',
      props: ['emptyFieldsInfo', 'contactDetails', 'tag'],
    },
  ],
  aiMetadata: { description: 'Updates an existing contact (person) record in Bigin CRM, identified by selecting the contact; its current fields are prepopulated and any you set are overwritten (owner, associated company, tags, and module-defined fields). Use to modify a person who already exists. Idempotent: re-sending the same field values leaves the record in the same state.', idempotent: true },

  props: {
    contactId: recordToUpdateDropdown({
      displayName: 'Contact',
      description:
        'Pick one to load its fields below. If you switch, the old values stay',
      module: 'Contacts',
      fields:
        'First_Name,Last_Name,Title,Email,Mobile,Email_Opt_Out,Owner,Account_Name,Tag,Description,Mailing_Street,Mailing_City,Mailing_State,Mailing_Country,Mailing_Zip',
      toLabel: contactLabel,
      emptyMessage: 'No contacts found',
    }),
    emptyFieldsInfo: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),

    contactDetails: Property.DynamicProperties({
      auth: biginAuth,
      displayName: 'Contact Fields',
      description: 'Edit any of these fields',
      refreshers: ['contactId', 'auth'],
      required: true,
      props: async ({ contactId, auth }): Promise<InputPropertyMap> => {
        if (!contactId || !auth) return {};
        const { access_token, data } = auth;

        const [contact, fieldsResp, userOptions, companyOptions] =
          await Promise.all([
            loadRecordForEdit({ auth, module: 'Contacts', selected: contactId }),
            biginApiService.fetchModuleFields(
              access_token,
              data['api_domain'],
              'Contacts'
            ),
            loadUserOptions(auth),
            loadCompanyOptions(auth),
          ]);

        return moduleFields.build({
          response: fieldsResp,
          record: contact,
          skip: [],
          choices: {
            Owner: { displayName: 'Owner', options: userOptions },
            Account_Name: { displayName: 'Company', options: companyOptions },
          },
        });
      },
    }),

    accountName: companyDropdown({
      description: 'Replaces the company picked in Changes',
      advanced: true,
    }),
    tag: tagsDropdown({
      module: 'Contacts',
      description: 'Pick every tag the record should keep',
    }),
  },

  async run(context) {
   
     const { contactDetails, contactId, accountName, tag } = context.propsValue;

     const record: Record<string, any> = { id: JSON.parse(contactId).id };

     if (contactDetails && typeof contactDetails === 'object') {
       for (const [apiName, value] of Object.entries(contactDetails)) {
         if (
           value === undefined ||
           value === null ||
           (typeof value === 'string' && value.trim() === '') ||
           (Array.isArray(value) && (value as any[]).length === 0)
         ) {
           continue;
         }

         if (apiName === 'Owner' || apiName === 'Account_Name') {
           record[apiName] = { id: value };
         } else if (apiName === 'Tag') {
           record['Tag'] = (value as any[]).map((t: any) => ({ name: t }));
         } else {
           record[apiName] = value;
         }
       }
     }

     if (accountName) {
       record['Account_Name'] = { id: accountName };
     }
     if (tag && Array.isArray(tag) && tag.length > 0) {
       record['Tag'] = tag.map((t: any) => ({ name: t }));
     }

     const payload = { data: [record] };

     const resp = await biginApiService.updateContact(
       context.auth.access_token,
       context.auth.data['api_domain'],
       payload
     );

     assertWriteSucceeded(resp.data?.[0]);
     return {
       message: 'Contact updated successfully',
       data: resp.data[0],
     };
   
  },
});
