import { propsValidation } from '@activepieces/pieces-common';
import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import * as z from 'zod/mini';
import { zohoCampaignsAuth } from '../auth';
import { zohoCampaignsApi } from '../common/api';
import { zohoCampaignsProps } from '../common/props';
import { zohoCampaignsCloneCampaignOutputSchema } from '../output-schemas';

export const cloneCampaignAction = createAction({
  auth: zohoCampaignsAuth,
  name: 'cloneCampaign',
  outputSchema: zohoCampaignsCloneCampaignOutputSchema,
  classification: 'WRITE',
  displayName: 'Clone Campaign',
  description: 'Clone a campaign, optionally changing its name or sender.',
  audience: 'human',
  aiMetadata: {
    description:
      'Duplicates an existing Zoho Campaigns campaign (identified by its campaign key) into a new draft, optionally overriding name, subject, sender name/address, reply-to, and encoding. Use to reuse a prior campaign as a starting point. Not idempotent: each call produces a new campaign.',
    idempotent: false,
  },
  props: {
    campaignkey: zohoCampaignsProps.campaignKey({
      required: true,
      displayName: 'Campaign to Clone',
    }),
    changes_info: Property.MarkDown({
      value: "Empty fields keep the original campaign's value.",
      variant: MarkdownVariant.INFO,
    }),
    campaignname: Property.ShortText({
      displayName: 'New Name',
      placeholder: 'March newsletter (copy)',
      required: false,
    }),
    subject: Property.ShortText({
      displayName: 'Subject',
      required: false,
    }),
    from_name: Property.ShortText({
      displayName: 'From Name',
      required: false,
      width: 'half',
    }),
    from_add: Property.ShortText({
      displayName: 'From Email',
      required: false,
      width: 'half',
      placeholder: 'news@example.com',
    }),
    reply_to: Property.ShortText({
      displayName: 'Reply-To Email',
      required: false,
      placeholder: 'support@example.com',
    }),
    encode_type: Property.ShortText({
      displayName: 'Encoding',
      required: false,
      placeholder: 'UTF-8',
    }),
  },
  propertyGroups: [
    {
      key: 'source',
      display: 'section',
      label: 'Source',
      icon: 'inbox',
      props: ['campaignkey'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: [
        'changes_info',
        'campaignname',
        'subject',
        'from_name',
        'from_add',
        'reply_to',
        'encode_type',
      ],
    },
  ],
  async run({ auth, propsValue }) {
    await propsValidation.validateZod(propsValue, schema);
    const {
      campaignkey,
      campaignname,
      subject,
      from_name,
      from_add,
      reply_to,
      encode_type,
    } = propsValue;
    return await zohoCampaignsApi.cloneCampaign({
      auth,
      campaignkey,
      campaignname,
      subject,
      from_name,
      from_add,
      reply_to,
      encode_type,
    });
  },
});

const schema = {
  campaignkey: z.string(),
  campaignname: z.optional(z.string()),
  subject: z.optional(z.string()),
  from_name: z.optional(z.string()),
  from_add: z.optional(z.string().check(z.email())),
  reply_to: z.optional(z.string().check(z.email())),
  encode_type: z.optional(z.string()),
};
