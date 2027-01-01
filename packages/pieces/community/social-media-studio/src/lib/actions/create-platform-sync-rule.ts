import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const createPlatformSyncRule = createAction({
  auth: socialMediaStudioAuth,
  name: 'create_platform_sync_rule',
  classification: 'WRITE',
  displayName: 'Create Platform Sync Rule',
  description: 'Copies the posts published on one account to other accounts.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a rule that copies native posts from source accounts to destination accounts. Only posts published after the rule is created are copied. Sources: Facebook Page, Instagram, LinkedIn Page, X, Threads. Destinations: Facebook, Instagram, LinkedIn (profile or Page), X, Threads, TikTok (TikTok copies are always drafts). At most 20 rules per workspace. Not on the Lite plan.',
    idempotent: false,
  },
  props: {
    name: Property.ShortText({
      displayName: 'Name',
      required: true,
      description: 'Rule name',
    }),
    routes: Property.Json({
      displayName: 'Routes',
      required: true,
      description:
        'Source → destination pairs, all account ids from "Get Platform Sync Overview". A source must have canBeSource, a destination canBeDestination. One rule may hold several sources and destinations.',
    }),
    mode: Property.StaticDropdown({
      displayName: 'Mode',
      required: false,
      description:
        'auto: copies publish on their own. review: copies become drafts a person publishes. Defaults to review over MCP.',
      options: {
        options: [
          { label: 'Auto', value: 'auto' },
          { label: 'Review', value: 'review' },
        ],
      },
    }),
    contentTypes: Property.StaticMultiSelectDropdown({
      displayName: 'Content Types',
      required: false,
      description: 'Kinds of native posts to copy (default: all four).',
      options: {
        options: [
          { label: 'Text', value: 'text' },
          { label: 'Image', value: 'image' },
          { label: 'Gallery', value: 'gallery' },
          { label: 'Video', value: 'video' },
        ],
      },
    }),
    incompatiblePolicy: Property.StaticDropdown({
      displayName: 'Incompatible Policy',
      required: false,
      description:
        'What happens to a copy the destination cannot take as is (for example a text-only post to Instagram): skip it, or save it as a draft for review. Default skip.',
      options: {
        options: [
          { label: 'Skip', value: 'skip' },
          { label: 'Review', value: 'review' },
        ],
      },
    }),
    delayMinutes: Property.Number({
      displayName: 'Delay Minutes',
      required: false,
      description: 'Minutes to wait before a copy is sent (default 0).',
    }),
  },
  async run(context) {
    return socialMediaStudioClient.runTool({
      apiKey: context.auth.secret_text,
      tool: 'create_platform_sync_rule',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
