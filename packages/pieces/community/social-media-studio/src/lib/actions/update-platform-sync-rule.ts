import { createAction, Property } from '@activepieces/pieces-framework';
import { socialMediaStudioAuth } from '../auth';
import { socialMediaStudioClient } from '../common/client';

export const updatePlatformSyncRule = createAction({
  auth: socialMediaStudioAuth,
  name: 'update_platform_sync_rule',
  classification: 'WRITE',
  displayName: 'Update Platform Sync Rule',
  description: 'Changes a Platform Sync rule.',
  audience: 'both',
  aiMetadata: {
    description:
      "Change a Platform Sync rule. Only the fields sent change; routes replaces the rule's whole route list.",
    idempotent: true,
  },
  props: {
    ruleId: Property.ShortText({
      displayName: 'Rule ID',
      required: true,
      description: 'Platform Sync rule id',
    }),
    name: Property.ShortText({
      displayName: 'Name',
      required: false,
      description: 'Rule name',
    }),
    routes: Property.Json({
      displayName: 'Routes',
      required: false,
      description:
        'Source → destination pairs, all account ids from "Get Platform Sync Overview". A source must have canBeSource, a destination canBeDestination. One rule may hold several sources and destinations.',
    }),
    mode: Property.StaticDropdown({
      displayName: 'Mode',
      required: false,
      description:
        'auto: copies publish on their own. review: copies become drafts.',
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
      tool: 'update_platform_sync_rule',
      values: context.propsValue,
      nullable: [],
      list: undefined,
    });
  },
});
