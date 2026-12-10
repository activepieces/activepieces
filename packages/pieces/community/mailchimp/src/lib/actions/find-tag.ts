import { mailchimpOutputSchemas } from '../common/output-schemas';
import { createAction, Property } from '@activepieces/pieces-framework';
import { getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { mailchimpCommon } from '../common';
import { mailchimpAuth } from '../..';
import mailchimp from '@mailchimp/mailchimp_marketing';
import { MailchimpClient } from '../common/types';

export const findTag = createAction({
  auth: mailchimpAuth,
  name: 'find_tag',
  classification: 'SEARCH',
  displayName: 'Find Tag',
  description: 'Search for tags on a list by name',
  audience: 'both',
  aiMetadata: { description: 'Searches the tags defined on an audience (list): an empty tag-name fetches all tags, while a provided name filters to matching tags. Use to discover available tags or confirm a tag exists before tagging contacts. Requires the target list; read-only and idempotent.', idempotent: true },
  outputSchema: mailchimpOutputSchemas['findTag'],
  propertyGroups: [
    {
      key: 'search',
      display: 'section',
      label: 'Search',
      icon: 'filter',
      props: ['list_id', 'name'],
    },
  ],
  props: {
    list_id: mailchimpCommon.mailChimpListIdDropdown,
    name: Property.ShortText({
      displayName: 'Tag Name',
      description: 'Part of a tag name. Empty lists every tag.',
      placeholder: 'Custom',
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
      const options: any = {};
      
      if (context.propsValue.name) {
        options.name = context.propsValue.name;
      }

      const result = await client.lists.tagSearch(
        context.propsValue.list_id!,
        options
      );

      return {
        success: true,
        list_id: context.propsValue.list_id,
        search_query: context.propsValue.name || 'All tags',
        tags: result.tags,
        total_items: result.total_items,
        found_tags: result.tags.length,
      };
    } catch (error: any) {
      throw new Error(`Failed to find tag: ${error.message || JSON.stringify(error)}`);
    }
  },
});
