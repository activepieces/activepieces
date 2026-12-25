import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';
import { socialMediaStudioProps } from '../common/props';

export const createAutoShareRule = createAction({
  auth: socialMediaStudioAuth,
  name: 'create_auto_share_rule',
  classification: 'WRITE',
  displayName: 'Create Auto-share Rule',
  description:
    'Shares the new items of a source, such as blog posts, to social accounts.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create an Auto-share rule on a connected source. Only items published (or, for Notion and ClickUp, marked ready) after the rule is created are shared; the source is checked about every 10 minutes. Notion and ClickUp rules need sourceFilters; read the choices with "Get Auto-share Source Options".',
    idempotent: false,
  },
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      required: true,
      description: 'Rule name',
    }),
    sourceId: Property.ShortText({
      displayName: 'Source ID',
      required: true,
      description: 'Source id from "List Auto-share Sources"',
    }),
    targetAccountIds: socialMediaStudioProps.accounts({
      displayName: 'Target Account IDs',
      required: true,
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
      description: "Attach the item's featured image (default true)",
    }),
    publishMode: Property.StaticDropdown({
      displayName: 'Publish Mode',
      required: false,
      description:
        'auto: each item is published on its own. draft: each item becomes a draft a person reviews. Defaults to draft over MCP.',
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
      tool: 'create_auto_share_rule',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
