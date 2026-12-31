import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { podioApi } from '../common/api';
import { podioClient } from '../common/client';
import { podioProps } from '../common/props';
import { podioUtils } from '../common/utils';
import { podioAuth } from '../auth';
import { createItemOutputSchema } from '../output-schemas';

export const createItemAction = createAction({
  auth: podioAuth,
  name: 'create_item',
  outputSchema: createItemOutputSchema,
  classification: 'WRITE',
  displayName: 'Create Item',
  description: 'Create a new record in a Podio app with specified field values.',
  audience: 'human',
  aiMetadata: { description: 'Creates a new item (record) in a specified Podio app, populating its fields. Field values can be supplied via the structured app-field inputs or, for complex cases, a raw legacy-fields JSON map keyed by field id. Use when adding a record to a Podio app; requires an app id and at least one field value. Not idempotent — each call creates a separate item.', idempotent: false },
  propertyGroups: [
    { key: 'where', display: 'section', label: 'Where to create it', icon: 'inbox', props: ['orgId', 'spaceId', 'appId'] },
    { key: 'details', display: 'section', label: 'Item details', icon: 'text', props: ['appFields', 'tags', 'fileIds'] },
  ],
  props: {
    orgId: podioProps.orgId({
      required: false,
      description: 'Narrows the list of workspaces.',
    }),
    spaceId: podioProps.spaceId({
      required: false,
      description: 'Narrows the list of apps. Empty: up to 100 of your apps.',
    }),
    appId: podioProps.appId({ required: true }),
    appFields: podioProps.itemFields({ required: true }),
    tags: Property.Array({
      displayName: 'Tags',
      required: false,
    }),
    fileIds: Property.Array({
      displayName: 'Attach Files',
      description: 'IDs of files already uploaded to Podio.',
      required: false,
    }),
    externalId: Property.ShortText({
      displayName: 'External ID',
      description: 'Your own ID for this item, from another system.',
      required: false,
      advanced: true,
    }),
    legacyFields: Property.Object({
      displayName: 'Fields by ID',
      description: 'Field ID and value. Lists and objects go in as JSON: [1, 2] or {"value": "text"}. Replaces the same field filled in above.',
      required: false,
      advanced: true,
    }),
    reminder: Property.Object({
      displayName: 'Reminder',
      description: 'Key: remind_delta, in minutes before the due date.',
      required: false,
      advanced: true,
    }),
    recurrence: Property.Object({
      displayName: 'Recurrence',
      description: 'Keys: name (weekly, monthly or yearly), config, step and until. For config, weekly takes {"days": ["monday"]} and monthly {"repeat_on": "day_of_month"}.',
      required: false,
      advanced: true,
    }),
    linkedAccountId: Property.Number({
      displayName: 'Linked Account ID',
      description: 'Used when the item creates a meeting.',
      required: false,
      advanced: true,
    }),
    ref: Property.Object({
      displayName: 'Reference',
      description: 'Keys: type (item) and id.',
      required: false,
      advanced: true,
    }),
    hook: podioProps.hook({ required: false, advanced: true }),
    silent: podioProps.silent({ required: false, advanced: true }),
  },
  async run(context) {
    const { 
      orgId,
      spaceId,
      appId, 
      externalId, 
      appFields,
      legacyFields, 
      fileIds, 
      tags, 
      reminder, 
      recurrence, 
      linkedAccountId, 
      ref, 
      hook, 
      silent 
    } = context.propsValue;


    if (!appId) {
      throw new Error('App selection is required. Please select a Podio app from the dropdown.');
    }

    let formattedFields: Record<string, unknown> = {};
    
    if (appFields && Object.keys(appFields).length > 0) {
      try {
        const app = await podioApi.getApp({ auth: context.auth, appId });
        
        const fieldDefinitions = app.fields || [];
        
        formattedFields = podioUtils.formatFieldValues({ appFields: fieldDefinitions, formData: appFields });
      } catch (error) {
        throw new Error(`Failed to process app fields: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    }

    if (legacyFields && typeof legacyFields === 'object' && Object.keys(legacyFields).length > 0) {
      formattedFields = { ...formattedFields, ...podioUtils.structuredEntries({ values: legacyFields }) };
    }

    if (Object.keys(formattedFields).length === 0) {
      throw new Error('At least one field value is required to create an item. Please configure the App Fields or provide Fields by ID.');
    }

    if (fileIds && !Array.isArray(fileIds)) {
      throw new Error('Attach Files must be provided as an array of numbers.');
    }

    if (tags && !Array.isArray(tags)) {
      throw new Error('Tags must be provided as an array of strings.');
    }

    const body: CreateItemBody = {
      fields: formattedFields,
    };

    if (externalId) {
      body.external_id = externalId;
    }

    if (fileIds && Array.isArray(fileIds) && fileIds.length > 0) {
      body.file_ids = fileIds;
    }

    if (tags && Array.isArray(tags) && tags.length > 0) {
      body.tags = tags;
    }

    const parsedReminder = podioUtils.reminder({ value: reminder });
    if (parsedReminder) {
      body.reminder = parsedReminder;
    }

    const parsedRecurrence = podioUtils.recurrence({ value: recurrence });
    if (parsedRecurrence) {
      body.recurrence = parsedRecurrence;
    }

    if (linkedAccountId) {
      body.linked_account_id = linkedAccountId;
    }

    if (ref && typeof ref === 'object' && Object.keys(ref).length > 0) {
      if (ref['type'] && ref['id']) {
        body.ref = ref;
      }
    }

    const queryParams: QueryParams = {};
    if (typeof hook === 'boolean') {
      queryParams['hook'] = hook.toString();
    }
    if (typeof silent === 'boolean') {
      queryParams['silent'] = silent.toString();
    }

    return await podioClient.request<{
      item_id: number;
      title: string;
    }>({
      method: HttpMethod.POST,
      auth: context.auth,
      path: `/item/app/${appId}/`,
      body,
      query: queryParams,
    });
  },
});

type CreateItemBody = {
  fields: Record<string, unknown>;
  external_id?: string;
  file_ids?: unknown[];
  tags?: unknown[];
  reminder?: Record<string, unknown>;
  recurrence?: Record<string, unknown>;
  linked_account_id?: number;
  ref?: Record<string, unknown>;
};
