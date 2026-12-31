import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { lemlistAuth } from '../common/constants';
import { campaignsDropdown } from '../common/props';
import { lemlistLeads } from '../common/requests';
import { lemlistSchemas } from '../common/schemas';

export const updateLeadFromCampaign = createAction({
  auth: lemlistAuth,
  name: 'updateLeadFromCampaign',
  classification: 'WRITE',
  displayName: 'Update Lead in Campaign',
  description: "Change a lead's details in a campaign.",
  audience: 'human',
  aiMetadata: {
    description:
      'Updates the details of a lead already in a Lemlist campaign, identified by campaign and lead email. Only filled fields are sent. Idempotent.',
    idempotent: true,
  },
  props: {
    campaignId: campaignsDropdown({ refreshers: ['auth'] }),
    email: Property.ShortText({
      displayName: 'Lead Email',
      placeholder: 'jane@acme.com',
      required: true,
    }),
    changesInfo: Property.MarkDown({
      value:
        'Empty fields keep their current value. Changing Company Name can rename that company for every lead linked to it.',
      variant: MarkdownVariant.INFO,
    }),
    firstName: Property.ShortText({
      displayName: 'First Name',
      placeholder: 'Jane',
      required: false,
      width: 'half',
    }),
    lastName: Property.ShortText({
      displayName: 'Last Name',
      placeholder: 'Doe',
      required: false,
      width: 'half',
    }),
    phone: Property.ShortText({
      displayName: 'Phone',
      placeholder: '+1 555 010 2030',
      required: false,
      width: 'half',
    }),
    jobTitle: Property.ShortText({
      displayName: 'Job Title',
      placeholder: 'Head of Sales',
      required: false,
      width: 'half',
    }),
    companyName: Property.ShortText({
      displayName: 'Company Name',
      placeholder: 'Acme',
      required: false,
      width: 'half',
    }),
    companyDomain: Property.ShortText({
      displayName: 'Company Domain',
      placeholder: 'acme.com',
      required: false,
      width: 'half',
    }),
    linkedinUrl: Property.ShortText({
      displayName: 'LinkedIn URL',
      placeholder: 'https://www.linkedin.com/in/janedoe',
      required: false,
    }),
    picture: Property.ShortText({
      displayName: 'Picture URL',
      placeholder: 'https://acme.com/jane.jpg',
      required: false,
    }),
    icebreaker: Property.LongText({
      displayName: 'Icebreaker',
      placeholder: 'Loved your talk at SaaStr last week.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'lead',
      display: 'section',
      label: 'Lead',
      icon: 'user',
      props: ['campaignId', 'email'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: [
        'changesInfo',
        'firstName',
        'lastName',
        'phone',
        'jobTitle',
        'companyName',
        'companyDomain',
        'linkedinUrl',
        'picture',
        'icebreaker',
      ],
    },
  ],
  outputSchema: lemlistSchemas.leadWithWarnings,
  async run({ auth, propsValue }) {
    return lemlistLeads.updateLeadInCampaign({
      apiKey: auth.secret_text,
      campaignId: propsValue.campaignId,
      lead: propsValue.email,
      fields: {
        firstName: propsValue.firstName,
        lastName: propsValue.lastName,
        picture: propsValue.picture,
        phone: propsValue.phone,
        linkedinUrl: propsValue.linkedinUrl,
        companyName: propsValue.companyName,
        companyDomain: propsValue.companyDomain,
        icebreaker: propsValue.icebreaker,
        jobTitle: propsValue.jobTitle,
      },
    });
  },
});
