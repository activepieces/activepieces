import {
  MarkdownVariant,
  Property,
  TriggerStrategy,
  createTrigger,
} from '@activepieces/pieces-framework';
import { clickupCommon } from '../common';
import { ClickupEventType } from '../common/models';
import { clickupAuth } from '../auth';
import { taskEventTriggerOutputSchema } from '../output-schemas';
import {
  CLICKUP_CONNECTION_NOTE,
  clickupWebhook,
} from './clickup-webhook';
import { sampleTask } from './sample-task';

const STORE_KEY = 'clickup_task_tag_updated_trigger';

export const triggerTaskTagUpdated = createTrigger({
  auth: clickupAuth,
  name: 'task_tag_updated',
  classification: 'READ',
  displayName: 'Task Tag Updated in Space',
  description: 'Triggered when a tag is added or removed or renamed on a task.',
  aiMetadata: {
    description:
      'Fires when a tag on a ClickUp task changes — a tag is added to the task, removed from it, or renamed. The event represents the updated tag state for that task, useful for reacting to tag-based categorization or status labeling in the selected workspace and space.',
  },
  sampleData: {
    "event": "taskTagUpdated",
    "history_items": [
      {
        "id": "2800797048554170804",
        "type": 1,
        "date": "1642736652800",
        "field": "tag",
        "parent_id": "162641062",
        "data": {},
        "source": null,
        "user": {
          "id": 183,
          "username": "Jane Doe",
          "email": "jane.doe@example.com",
          "color": "#7b68ee",
          "initials": "JD",
          "profilePicture": null
        },
        "before": null,
        "after": [
          {
            "name": "def",
            "tag_fg": "#FF4081",
            "tag_bg": "#FF4081",
            "creator": 2770032
          }
        ]
      }
    ],
    "task": sampleTask,
    "task_id": "8669p1zvv",
    "webhook_id": "7fa3ec74-69a8-4530-a251-8a13730bd204"
  },
  props: {
    workspace_id: clickupCommon.workspace_id(true),
    connection_info: Property.MarkDown({
      value: CLICKUP_CONNECTION_NOTE,
      variant: MarkdownVariant.INFO,
    }),
    space_id: clickupCommon.space_id(true),
    list_id: clickupCommon.list_id(false),
    task_id: clickupCommon.task_id(false),
  },
  outputSchema: taskEventTriggerOutputSchema,
  type: TriggerStrategy.WEBHOOK,
  renewConfiguration: clickupWebhook.renewConfiguration('task_tag_updated_in_space'),
  async onEnable({ auth, propsValue, webhookUrl, store }) {
    await clickupWebhook.enable({
      auth,
      store,
      storeKey: STORE_KEY,
      webhookUrl,
      eventType: ClickupEventType.TASK_TAG_UPDATED,
      workspaceId: propsValue.workspace_id,
      scope: {
        space_id: propsValue.space_id,
        list_id: propsValue.list_id,
        task_id: propsValue.task_id,
      },
    });
  },
  async onRenew({ auth, propsValue, webhookUrl, store }) {
    await clickupWebhook.renew({
      auth,
      store,
      storeKey: STORE_KEY,
      webhookUrl,
      eventType: ClickupEventType.TASK_TAG_UPDATED,
      workspaceId: propsValue.workspace_id,
      scope: {
        space_id: propsValue.space_id,
        list_id: propsValue.list_id,
        task_id: propsValue.task_id,
      },
    });
  },
  async onDisable({ auth, store }) {
    await clickupWebhook.disable({ auth, store, storeKey: STORE_KEY });
  },
  async run({ auth, payload }) {
    return [await clickupWebhook.withTask({ auth, payload: payload.body })];
  },
});
