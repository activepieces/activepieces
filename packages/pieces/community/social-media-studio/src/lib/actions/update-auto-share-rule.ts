import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const updateAutoShareRule = createAction({
  auth: socialMediaStudioAuth,
  name: 'update_auto_share_rule',
  classification: 'WRITE',
  displayName: 'Update Auto-share Rule',
  description: 'Changes an Auto-share rule.',
  audience: 'both',
  aiMetadata: {
    description:
      'Change an Auto-share rule. Only the fields sent change. The source cannot change: delete the rule and create a new one. To turn a rule on or off use "Turn Auto-share Rule On or Off".',
    idempotent: true,
  },
  props: {
    ruleId: Property.ShortText({
      displayName: 'Rule ID',
      required: true,
      description: 'Auto-share rule id',
    }),
    name: Property.ShortText({
      displayName: 'Name',
      required: false,
      description: 'Rule name',
    }),
    targetAccountIds: socialMediaStudioProps.accounts({
      displayName: 'Target Account IDs',
      required: false,
      description:
        'Social account ids (from "List Connected Accounts") the posts go to. At most 10.',
    }),
    captionTemplate: Property.LongText({
      displayName: 'Caption Template',
      required: false,
      description:
        'Post text template. Tokens: {title}, {link}, {excerpt}. Default "{title} {link}". Sources with no public link (ClickUp, Pipedrive, Notion pages that are not public) post no link.',
    }),
    includeFeaturedImage: Property.Checkbox({
      displayName: 'Include Featured Image',
      required: false,
      description: "Attach the item's featured image",
    }),
    publishMode: Property.StaticDropdown({
      displayName: 'Publish Mode',
      required: false,
      description:
        'auto: items are published on their own. draft: items become drafts.',
      options: {
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Draft', value: 'draft' },
        ],
      },
    }),
    contentTypes: Property.StaticMultiSelectDropdown({
      displayName: 'Content Types',
      required: false,
      description:
        'WordPress only: "posts", "pages" or both (default ["posts"]). Every other source uses "items", which is set for you.',
      options: {
        options: [
          { label: 'Posts', value: 'posts' },
          { label: 'Pages', value: 'pages' },
          { label: 'Items', value: 'items' },
        ],
      },
    }),
    sourceFilters: Property.Json({
      displayName: 'Source Filters',
      required: false,
      description:
        'Source filters, keyed by the source platform; the values come from "Get Auto-share Source Options". wordpress: {excludedCategoryIds, excludedTagIds}; webflow: {collectionIds} (none = all); notion: {databaseIds, checkboxProperty} (required: a page is shared when that box is ticked); clickup: {listIds (≤20), status} (required: a task is shared when it reaches that status); shopify: {trigger: "products" | "order_milestones"}. On update the object replaces the stored one; null clears it.',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'update_auto_share_rule',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
