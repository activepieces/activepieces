import {
  MarkdownVariant,
  Property,
  TriggerStrategy,
  createTrigger,
} from '@activepieces/pieces-framework';
import { clickupCommon } from '../common';
import { ClickupEventType } from '../common/models';
import { clickupAuth } from '../auth';
import { clickupTriggerOutputSchemas } from '../output-schemas';
import { clickupWebhook } from './clickup-webhook';
import { triggerPlaces } from './trigger-places';

export const clickupRegisterTrigger = ({
  name,
  displayName,
  eventType,
  description,
  aiMetadata,
  sampleData,
}: {
  name: string;
  displayName: string;
  eventType: ClickupEventType;
  description: string;
  aiMetadata?: { description: string };
  sampleData: unknown;
}) => {
  const places = triggerPlaces.forEvent(eventType);
  const storeKey = `clickup_${name}_trigger`;

  return createTrigger({
    auth: clickupAuth,
    name: `clickup_trigger_${name}`,
    classification: 'READ',
    displayName,
    description,
    aiMetadata,
    props: {
      workspace_id: clickupCommon.workspace_id(true),
      scope_info: Property.MarkDown({
        value: triggerPlaces.info(places),
        variant: MarkdownVariant.INFO,
      }),
      ...triggerPlaces.props(places),
    },
    propertyGroups: [
      {
        key: 'scope',
        display: 'section',
        label: 'Listen In',
        icon: 'inbox',
        props: ['workspace_id', 'scope_info', ...places],
      },
    ],
    outputSchema: clickupTriggerOutputSchemas[name],
    sampleData,
    type: TriggerStrategy.WEBHOOK,
    renewConfiguration: clickupWebhook.renewConfiguration(name),
    async onEnable({ auth, propsValue, webhookUrl, store }) {
      await clickupWebhook.enable({
        auth,
        store,
        storeKey,
        webhookUrl,
        eventType,
        workspaceId: propsValue.workspace_id,
        scope: triggerPlaces.scope({ places, propsValue }),
      });
    },
    async onRenew({ auth, propsValue, webhookUrl, store }) {
      await clickupWebhook.renew({
        auth,
        store,
        storeKey,
        webhookUrl,
        eventType,
        workspaceId: propsValue.workspace_id,
        scope: triggerPlaces.scope({ places, propsValue }),
      });
    },
    async onDisable({ auth, store }) {
      await clickupWebhook.disable({ auth, store, storeKey });
    },
    async run({ auth, payload }) {
      if (
        eventType === ClickupEventType.TASK_STATUS_UPDATED &&
        clickupWebhook.isStatusOfNewTask(payload.body)
      ) {
        return [];
      }
      if (EVENTS_WITH_TASK.includes(eventType)) {
        return [await clickupWebhook.withTask({ auth, payload: payload.body })];
      }
      return [payload.body];
    },
  });
};

const EVENTS_WITH_TASK = [
  ClickupEventType.TASK_CREATED,
  ClickupEventType.TASK_UPDATED,
  ClickupEventType.TASK_COMMENT_POSTED,
  ClickupEventType.TASK_COMMENT_UPDATED,
];
