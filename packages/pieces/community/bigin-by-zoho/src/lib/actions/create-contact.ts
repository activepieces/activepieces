import { assertWriteSucceeded } from '../common/request';
import { biginOutputSchemas } from '../common/output-schemas';
import { biginAuth } from '../auth';
import { createAction, Property } from '@activepieces/pieces-framework';
import { companyDropdown, tagsDropdown, usersDropdown } from '../common/props';
import { biginApiService } from '../common/request';

export const createContact = createAction({
  auth: biginAuth,
  name: 'createContact',
  classification: 'WRITE',
  displayName: 'Create Contact',
  description: 'Creates a contact in Bigin',
  audience: 'human',
  outputSchema: biginOutputSchemas.legacyAckWithMessage,
  propertyGroups: [
    { key: 'contact', display: 'section', label: 'Contact', icon: 'user', props: ['firstName', 'lastName', 'title', 'email', 'mobile', 'emailOptOut'] },
    { key: 'details', display: 'section', label: 'Details', icon: 'tag', props: ['accountName', 'owner', 'tag', 'description'] },
    { key: 'address', display: 'section', label: 'Mailing Address', icon: 'location', props: ['mailingStreet', 'mailingCity', 'mailingState', 'mailingCountry', 'mailingZip'] },
  ],
  aiMetadata: { description: 'Creates a new contact (person) record in Bigin CRM. Last name is required; optionally set email, mobile, title, owner, associated company, tags, mailing address, and description. Use to add a person to the CRM. Not idempotent: each call creates a new contact even with identical details, so search first to avoid duplicates.', idempotent: false },
  props: {
    firstName: Property.ShortText({
      displayName: 'First Name',
      required: false,
      width: 'half',
    }),
    lastName: Property.ShortText({
      displayName: 'Last Name',
      required: true,
      width: 'half',
    }),
    title: Property.ShortText({
      displayName: 'Job Title',
      placeholder: 'Marketing Manager',
      required: false,
    }),
    email: Property.ShortText({
      displayName: 'Email',
      placeholder: 'jane@example.com',
      required: false,
    }),
    mobile: Property.ShortText({
      displayName: 'Mobile',
      placeholder: '+1 555 0100',
      required: false,
    }),
    emailOptOut: Property.Checkbox({
      displayName: 'Email Opt Out',
      description: 'Turn on if the contact does not want emails',
      required: false,
      defaultValue: false,
    }),
    owner: usersDropdown(),
    accountName: companyDropdown(),
    tag: tagsDropdown({ module: 'Contacts' }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    mailingStreet: Property.ShortText({
      displayName: 'Mailing Street',
      placeholder: '12 Main Street',
      required: false,
    }),
    mailingCity: Property.ShortText({
      displayName: 'Mailing City',
      required: false,
      width: 'half',
    }),
    mailingState: Property.ShortText({
      displayName: 'Mailing State',
      required: false,
      width: 'half',
    }),
    mailingCountry: Property.ShortText({
      displayName: 'Mailing Country',
      required: false,
      width: 'half',
    }),
    mailingZip: Property.ShortText({
      displayName: 'Mailing Zip',
      description: 'ZIP or postal code',
      required: false,
      width: 'half',
    }),
  },
  async run(context) {
    
      const {
        firstName,
        lastName,
        title,
        email,
        mobile,
        emailOptOut,
        owner,
        accountName,
        tag,
        description,
        mailingStreet,
        mailingCity,
        mailingState,
        mailingCountry,
        mailingZip,
      } = context.propsValue;

      const record: Record<string, any> = {
        First_Name: firstName,
        Last_Name: lastName,
        Title: title,
        Email: email,
        Mobile: mobile,
        Email_Opt_Out: emailOptOut,
        Owner: owner ? { id: owner } : undefined,
        Account_Name: accountName ? { id: accountName } : undefined,
        Tag: tag?.length ? tag.map((t: any) => ({ name: t })) : undefined,
        Description: description,
        Mailing_Street: mailingStreet,
        Mailing_City: mailingCity,
        Mailing_State: mailingState,
        Mailing_Country: mailingCountry,
        Mailing_Zip: mailingZip,
      };

      Object.keys(record).forEach((k) => {
        const v = record[k];
        if (
          v === undefined ||
          v === null ||
          (typeof v === 'string' && v.trim() === '') ||
          (Array.isArray(v) && v.length === 0)
        ) {
          delete record[k];
        }
      });

      const payload = { data: [record] };

      const response = await biginApiService.createContact(
        context.auth.access_token,
        context.auth.data['api_domain'],
        payload
      );

      assertWriteSucceeded(response.data?.[0]);
      return {
        message: 'Contact created successfully',
        data: response.data[0],
      };
    
  },
});
