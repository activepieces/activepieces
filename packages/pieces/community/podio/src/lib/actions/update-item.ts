import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { HttpMethod, QueryParams } from '@activepieces/pieces-common';
import { podioApi } from '../common/api';
import { podioClient } from '../common/client';
import { podioProps } from '../common/props';
import { podioUtils } from '../common/utils';
import { podioAuth } from '../auth';
import { podioUpdateItemOutputSchema } from '../output-schemas';

export const updateItemAction = createAction({
  auth: podioAuth,
  name: 'update_item',
  outputSchema: podioUpdateItemOutputSchema,
  classification: 'WRITE',
  displayName: 'Update Item',
  description: 'Update an existing record in a Podio app with specified field values. Only provided fields will be updated.',
  audience: 'human',
  aiMetadata: { description: 'Updates fields on an existing Podio item identified by item id; only the fields you supply are changed (via structured app-field inputs or a raw legacy-fields JSON map). Use when modifying an existing record rather than creating one; requires the app id and item id. Idempotent — repeating with the same values leaves the item in the same state.', idempotent: true },
  propertyGroups: [
    { key: 'item', display: 'section', label: 'Item to update', icon: 'file', props: ['appId', 'itemId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'text', props: ['changesNote', 'appFields', 'tags', 'fileIds'] },
  ],
  props: {
    appId: podioProps.appId({ required: true, description: 'Shows up to 100 apps. For another one, map its ID.' }),
    itemId: podioProps.itemId({ required: true }),
    changesNote: Property.MarkDown({
      value: 'Empty fields keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    appFields: podioProps.itemUpdateFields({ required: false }),
    tags: Property.Array({
      displayName: 'Tags',
      required: false,
    }),
    fileIds: Property.Array({
      displayName: 'Attach Files',
      description: 'IDs of files already uploaded to Podio. Include the current files too, they may be replaced.',
      required: false,
    }),
    externalId: Property.ShortText({
      displayName: 'External ID',
      description: 'Your own ID for this item, from another system.',
      required: false,
      advanced: true,
    }),
    revision: Property.Number({
      displayName: 'Revision',
      description: 'Stops the update if the item has changed since this revision.',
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
      appId,
      itemId, 
      appFields,
      revision, 
      externalId, 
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
      throw new Error('App selection is required to update an item. Please select an app first.');
    }

    if (!itemId) {
      throw new Error('Item selection is required to update an item. Please select an item from the dropdown.');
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

    if (fileIds && !Array.isArray(fileIds)) {
      throw new Error('Attach Files must be provided as an array of numbers.');
    }

    if (tags && !Array.isArray(tags)) {
      throw new Error('Tags must be provided as an array of strings.');
    }

    const parsedReminder = podioUtils.reminder({ value: reminder });
    if (linkedAccountId && typeof linkedAccountId !== 'number') {
      throw new Error('Linked Account ID must be a number.');
    }

    if (ref && Object.keys(ref).length > 0 && (!ref['type'] || !ref['id'])) {
      throw new Error('Reference must include both "type" and "id" properties.');
    }

    const body: UpdateItemBody = {};

    if (revision !== undefined) {
      if (typeof revision !== 'number') {
        throw new Error('Revision must be a number.');
      }
      body.revision = revision;
    }

    if (externalId && externalId.trim()) {
      body.external_id = externalId.trim();
    }

    if (Object.keys(formattedFields).length > 0) {
      body.fields = formattedFields;
    }

    if (fileIds && Array.isArray(fileIds) && fileIds.length > 0) {
      body.file_ids = fileIds;
    }

    if (tags && Array.isArray(tags) && tags.length > 0) {
      body.tags = tags;
    }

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

    if (Object.keys(body).every((key) => key === 'revision')) {
      throw new Error('Nothing to update. Fill in at least one field to change.');
    }

    const queryParams: QueryParams = {};
    if (typeof hook === 'boolean') {
      queryParams['hook'] = hook.toString();
    }
    if (typeof silent === 'boolean') {
      queryParams['silent'] = silent.toString();
    }

    return await podioClient.request<{
      revision: number;
      title: string;
    }>({
      method: HttpMethod.PUT,
      auth: context.auth,
      path: `/item/${itemId}`,
      body,
      query: queryParams,
    });
  },
});

type UpdateItemBody = {
  revision?: number;
  external_id?: string;
  fields?: Record<string, unknown>;
  file_ids?: unknown[];
  tags?: unknown[];
  reminder?: Record<string, unknown>;
  recurrence?: Record<string, unknown>;
  linked_account_id?: number;
  ref?: Record<string, unknown>;
};
