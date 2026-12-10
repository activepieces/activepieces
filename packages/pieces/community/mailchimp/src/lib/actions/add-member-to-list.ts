import { mailchimpOutputSchemas } from '../common/output-schemas';
import { MarkdownVariant, Property, createAction } from '@activepieces/pieces-framework';
import { getAccessTokenOrThrow, HttpMethod } from '@activepieces/pieces-common';
import { mailchimpApi, MailchimpApiError } from '../common/client';
import { mailchimpCommon } from '../common';
import { mailchimpAuth } from '../..';
import mailchimp from '@mailchimp/mailchimp_marketing';
import { MailchimpClient } from '../common/types';
import crypto from 'crypto';

export const addMemberToList = createAction({
  auth: mailchimpAuth,
  name: 'add_member_to_list',
  classification: 'WRITE',
  displayName: 'Add or Update Subscriber',
  description: 'Add a new subscriber to an audience or update existing subscriber',
  audience: 'human',
  aiMetadata: { description: 'Upserts a member into a Mailchimp audience (list) keyed on the email address: creates the subscriber if absent (using the "status if new" value) or updates the existing record otherwise. Use to ensure a contact exists with given status, name, language, or VIP flag without checking first. Requires the target list and email; repeating with the same input is safe and converges to the same member state.', idempotent: true },
  outputSchema: mailchimpOutputSchemas['addMemberToList'],
  propertyGroups: [
    {
      key: 'subscriber',
      display: 'section',
      label: 'Subscriber',
      icon: 'user',
      props: ['list_id', 'email_address'],
    },
    {
      key: 'status',
      display: 'section',
      label: 'Status',
      icon: 'sliders',
      props: ['status_if_new', 'status'],
    },
    {
      key: 'profile',
      display: 'section',
      label: 'Profile',
      icon: 'users',
      props: ['profile_info', 'first_name', 'last_name', 'language', 'email_type', 'vip', 'merge_fields', 'tags'],
    },
  ],
  props: {
    list_id: mailchimpCommon.mailChimpListIdDropdown,
    email_address: Property.ShortText({
      displayName: 'Email Address',
      description: 'The subscriber to add or update.',
      placeholder: 'jane@example.com',
      required: true,
    }),
    status_if_new: Property.StaticDropdown({
      displayName: 'Status if New',
      description: 'Status for a subscriber who is not in the audience yet.',
      required: true,
      options: {
        options: [
          { label: 'Subscribed', value: 'subscribed' },
          { label: 'Unsubscribed', value: 'unsubscribed' },
          { label: 'Cleaned', value: 'cleaned' },
          { label: 'Pending', value: 'pending' },
          { label: 'Transactional', value: 'transactional' },
        ],
      },
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Changes the status of an existing subscriber.',
      required: false,
      options: {
        options: [
          { label: 'Subscribed', value: 'subscribed' },
          { label: 'Unsubscribed', value: 'unsubscribed' },
          { label: 'Cleaned', value: 'cleaned' },
          { label: 'Pending', value: 'pending' },
          { label: 'Transactional', value: 'transactional' },
        ],
      },
    }),
    profile_info: Property.MarkDown({
      value: 'For an existing subscriber, empty text fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    first_name: Property.ShortText({
      displayName: 'First Name',
      placeholder: 'Jane',
      required: false,
      width: 'half',
    }),
    last_name: Property.ShortText({
      displayName: 'Last Name',
      placeholder: 'Doe',
      required: false,
      width: 'half',
    }),
    language: Property.ShortText({
      displayName: 'Language',
      description: 'Two-letter language code.',
      placeholder: 'en',
      required: false,
      width: 'half',
    }),
    email_type: Property.StaticDropdown({
      displayName: 'Email Type',
      description: 'Email format the subscriber receives.',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'HTML', value: 'html' },
          { label: 'Text', value: 'text' },
        ],
      },
    }),
    vip: Property.Checkbox({
      displayName: 'VIP',
      description: 'On marks the subscriber as VIP; off removes VIP status.',
      required: false,
      defaultValue: false,
    }),
    skip_merge_validation: Property.Checkbox({
      displayName: 'Skip Merge Validation',
      description: 'Save the subscriber even if required merge fields are empty.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
    merge_fields: Property.LongText({
      displayName: 'Merge Fields',
      description: 'A JSON object of extra contact fields keyed by merge tag. First Name and Last Name above win over FNAME and LNAME.',
      placeholder: '{"PHONE": "+1 555 0100", "COMPANY": "Acme"}',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Tag names to add to the subscriber after saving. Existing tags are kept.',
      required: false,
    }),
  },
  async run(context) {
    const accessToken = getAccessTokenOrThrow(context.auth);
    const server = await mailchimpCommon.getMailChimpServerPrefix(accessToken);
    
    const client = mailchimp as unknown as MailchimpClient;
    client.setConfig({
      accessToken: accessToken,
      server: server,
    });

    try {
      const subscriberHash = crypto.createHash('md5').update(context.propsValue.email_address.toLowerCase()).digest('hex');
      
      const mergeFields: Record<string, unknown> = {
        ...(mailchimpApi.parseJsonObject({ value: context.propsValue.merge_fields, label: 'Merge Fields' }) ?? {}),
        ...(context.propsValue.first_name ? { FNAME: context.propsValue.first_name } : {}),
        ...(context.propsValue.last_name ? { LNAME: context.propsValue.last_name } : {}),
      };
      const memberData: Record<string, unknown> = {
        email_address: context.propsValue.email_address,
        status_if_new: context.propsValue.status_if_new,
        ...(context.propsValue.email_type ? { email_type: context.propsValue.email_type } : {}),
        ...(context.propsValue.status ? { status: context.propsValue.status } : {}),
        ...(Object.keys(mergeFields).length > 0 ? { merge_fields: mergeFields } : {}),
        ...(context.propsValue.language ? { language: context.propsValue.language } : {}),
        ...(context.propsValue.vip !== undefined ? { vip: context.propsValue.vip } : {}),
      };
      const queryParams: Record<string, boolean> = context.propsValue.skip_merge_validation
        ? { skip_merge_validation: true }
        : {};

      const member = await client.lists.setListMember(
        context.propsValue.list_id!,
        subscriberHash,
        memberData,
        queryParams
      );

      const tags = mailchimpApi.toStringList(context.propsValue.tags);
      const tagState = tags.length > 0
        ? await applyTags({ accessToken, listId: context.propsValue.list_id, subscriberHash, tags })
        : { tags: member.tags, tags_count: member.tags_count };

      return {
        success: true,
        tags_applied: tags,
        id: member.id,
        email_address: member.email_address,
        unique_email_id: member.unique_email_id,
        contact_id: member.contact_id,
        full_name: member.full_name,
        web_id: member.web_id,
        email_type: member.email_type,
        status: member.status,
        merge_fields: member.merge_fields,
        interests: member.interests,
        stats: member.stats,
        ip_signup: member.ip_signup,
        timestamp_signup: member.timestamp_signup,
        ip_opt: member.ip_opt,
        timestamp_opt: member.timestamp_opt,
        member_rating: member.member_rating,
        last_changed: member.last_changed,
        language: member.language,
        vip: member.vip,
        email_client: member.email_client,
        location: member.location,
        marketing_permissions: member.marketing_permissions,
        source: member.source,
        tags_count: tagState.tags_count,
        tags: tagState.tags,
        list_id: member.list_id,
        _links: member._links,
      };
    } catch (error: any) {
      if (error instanceof MailchimpApiError) {
        throw error;
      }
      throw new Error(`Failed to add or update subscriber: ${error.message || JSON.stringify(error)}`);
    }
  },
});

async function applyTags({
  accessToken,
  listId,
  subscriberHash,
  tags,
}: {
  accessToken: string;
  listId: string;
  subscriberHash: string;
  tags: string[];
}): Promise<TagState> {
  const client = mailchimpApi.createClient({ accessToken });
  const memberPath = `/lists/${encodeURIComponent(listId)}/members/${subscriberHash}`;
  await client.request<unknown>({
    method: HttpMethod.POST,
    path: `${memberPath}/tags`,
    body: { tags: tags.map((name) => ({ name, status: 'active' })) },
    operation: 'add tags to subscriber (the subscriber itself was saved)',
  });
  return client.request<TagState>({
    method: HttpMethod.GET,
    path: memberPath,
    queryParams: { fields: 'tags,tags_count' },
    operation: 'read subscriber tags (the subscriber and tags were saved)',
  });
}

type TagState = { tags: { id: number; name: string }[]; tags_count: number };
