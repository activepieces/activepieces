import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { lemlistAuth } from '../common/constants';
import { campaignsDropdown } from '../common/props';
import { lemlistLeads } from '../common/requests';
import { lemlistSchemas } from '../common/schemas';

export const addLeadToACampaign = createAction({
  auth: lemlistAuth,
  name: 'addLeadToACampaign',
  classification: 'WRITE',
  displayName: 'Add Lead to Campaign',
  description: 'Add a lead to a campaign. If it is running, the lead may be emailed.',
  audience: 'human',
  aiMetadata: {
    description:
      'Adds a lead (by email, with optional name, company, phone, LinkedIn and other details) to a Lemlist campaign, optionally running credit-spending enrichment. Not idempotent: each call creates a lead unless Deduplicate is on.',
    idempotent: false,
  },
  props: {
    campaignId: campaignsDropdown({ refreshers: ['auth'] }),
    email: Property.ShortText({
      displayName: 'Lead Email',
      placeholder: 'jane@acme.com',
      required: true,
    }),
    deduplicate: Property.Checkbox({
      displayName: 'Deduplicate',
      description: 'Fail instead of adding a lead already in another campaign.',
      required: false,
      defaultValue: false,
    }),
    contactInfo: Property.MarkDown({
      value: 'If this contact or company is already in lemlist, these details replace the saved ones.',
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
    enrichmentInfo: Property.MarkDown({
      value: 'Each option below uses lemlist credits.',
      variant: MarkdownVariant.INFO,
    }),
    linkedinEnrichment: Property.Checkbox({
      displayName: 'LinkedIn Enrichment',
      description: "Fill in details from the lead's LinkedIn profile.",
      required: false,
      defaultValue: false,
    }),
    findEmail: Property.Checkbox({
      displayName: 'Find Email',
      description: 'Look for a verified email address.',
      required: false,
      defaultValue: false,
    }),
    verifyEmail: Property.Checkbox({
      displayName: 'Verify Email',
      description: "Check that the lead's email can receive mail.",
      required: false,
      defaultValue: false,
    }),
    findPhone: Property.Checkbox({
      displayName: 'Find Phone',
      description: 'Look for a phone number.',
      required: false,
      defaultValue: false,
    }),
  },
  propertyGroups: [
    {
      key: 'lead',
      display: 'section',
      label: 'Lead',
      icon: 'user',
      props: ['campaignId', 'email', 'deduplicate'],
    },
    {
      key: 'contact',
      display: 'section',
      label: 'Contact details',
      icon: 'users',
      props: [
        'contactInfo',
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
    {
      key: 'enrichment',
      display: 'section',
      label: 'Enrichment',
      icon: 'sliders',
      props: ['enrichmentInfo', 'linkedinEnrichment', 'findEmail', 'verifyEmail', 'findPhone'],
    },
  ],
  outputSchema: lemlistSchemas.createdLead,
  async run({ auth, propsValue }) {
    return lemlistLeads.createLeadInCampaign({
      apiKey: auth.secret_text,
      campaignId: propsValue.campaignId,
      email: propsValue.email,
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
      deduplicate: propsValue.deduplicate,
      linkedinEnrichment: propsValue.linkedinEnrichment,
      findEmail: propsValue.findEmail,
      verifyEmail: propsValue.verifyEmail,
      findPhone: propsValue.findPhone,
    });
  },
});
