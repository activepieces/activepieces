import { assertWriteSucceeded } from '../common/request';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { tagsDropdown, usersDropdown } from '../common/props';
import { biginApiService } from '../common/request';

export const createCompany = createAction({
  auth: biginAuth,
  name: 'createCompany',
  classification: 'WRITE',
  displayName: 'Create Company',
  description: 'Creates a company in Bigin',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyAckWithMessage,
  propertyGroups: [
    { key: 'company', display: 'section', label: 'Company', icon: 'users', props: ['accountName', 'phone', 'website', 'description'] },
    { key: 'details', display: 'section', label: 'Details', icon: 'tag', props: ['owner', 'tag'] },
    { key: 'address', display: 'section', label: 'Billing Address', icon: 'location', props: ['billingStreet', 'billingCity', 'billingState', 'billingCountry', 'billingCode'] },
  ],
  aiMetadata: { description: 'Creates a new company (account) record in Bigin CRM with a name plus optional phone, website, billing address, owner, tags, and description. Use to add an organization the business deals with. Not idempotent: each call creates a new company even if one with the same name already exists, so search first if you need to avoid duplicates.', idempotent: false },
  props: {
    accountName: Property.ShortText({
      displayName: 'Company Name',
      placeholder: 'Acme Inc',
      required: true,
    }),
    phone: Property.ShortText({
      displayName: 'Phone',
      placeholder: '+1 555 0100',
      required: false,
      width: 'half',
    }),
    website: Property.ShortText({
      displayName: 'Website',
      placeholder: 'https://acme.com',
      required: false,
      width: 'half',
    }),
    tag: tagsDropdown({ module: 'Accounts' }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    owner: usersDropdown(),
    billingStreet: Property.ShortText({
      displayName: 'Billing Street',
      placeholder: '12 Main Street',
      required: false,
    }),
    billingCity: Property.ShortText({
      displayName: 'Billing City',
      required: false,
      width: 'half',
    }),
    billingState: Property.ShortText({
      displayName: 'Billing State',
      required: false,
      width: 'half',
    }),
    billingCountry: Property.ShortText({
      displayName: 'Billing Country',
      required: false,
      width: 'half',
    }),
    billingCode: Property.ShortText({
      displayName: 'Billing Code',
      description: 'ZIP or postal code',
      required: false,
      width: 'half',
    }),
  },
  async run(context) {
    
      const {
        accountName,
        owner,
        phone,
        website,
        tag,
        description,
        billingStreet,
        billingCity,
        billingState,
        billingCountry,
        billingCode,
      } = context.propsValue;

      const record: Record<string, any> = {
        Account_Name: accountName,
        Phone: phone,
        Website: website,
        Description: description,
        Billing_Street: billingStreet,
        Billing_City: billingCity,
        Billing_State: billingState,
        Billing_Country: billingCountry,
        Billing_Code: billingCode,
        Owner: owner ? { id: owner } : undefined,
        Tag: Array.isArray(tag) && tag.length > 0 ? tag.map((t) => ({ name: t })) : undefined,
      };

      Object.keys(record).forEach((k) => {
        const v = (record as any)[k];
        if (
          v === undefined ||
          v === null ||
          (typeof v === 'string' && v.trim() === '') ||
          (Array.isArray(v) && v.length === 0)
        ) {
          delete (record as any)[k];
        }
      });

      const response = await biginApiService.createCompany(
        context.auth.access_token,
        context.auth.data['api_domain'],
        { data: [record] }
      );

      assertWriteSucceeded(response.data?.[0]);
      return {
        message: 'Company created successfully',
        data: response.data[0],
      };
    
  },
});
