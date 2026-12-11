import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { lobstrIoAuth } from '../auth';
import { lobstrIoApi, RunAnswer } from '../common';

export const runOperationById = createAction({
  auth: lobstrIoAuth,
  name: 'run_operation_by_id',
  classification: 'READ',
  displayName: 'Run Operation by ID',
  description: 'Runs one lobstr.io operation by its ID, with its options as JSON, and returns one page of records.',
  audience: 'ai',
  aiMetadata: {
    description:
      'Run one lobstr.io operation (source/resource/verb, from Find Operations) with its options as a JSON object (from Get Operation), and get one page of records. When the answer has a `next`, call again with its operation, options, fields and limit for the following page; stop when you have enough. Each call costs the operation\'s credits, so a retry is billed again; an empty page and a failed call are free.',
    idempotent: false,
  },
  props: {
    operation: Property.ShortText({
      displayName: 'Operation ID',
      description: 'The operation, as source/resource/verb, from Find Operations. For example: google_maps/places/search.',
      required: true,
    }),
    options: Property.Json({
      displayName: 'Options',
      description: 'The operation\'s options as one JSON object, as Get Operation lists them. For example: {"query": "bakeries in Austin, TX"}.',
      required: true,
    }),
    fields: Property.ShortText({
      displayName: 'Fields',
      description: 'The record fields to keep, comma-separated, such as name,rating.value,phone. Leave empty for every field; a full page can be large.',
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Keep only the first N records of this page. Same price, smaller answer.',
      required: false,
    }),
  },
  async run(context) {
    const { operation, options, fields, limit } = context.propsValue;
    const target = lobstrIoApi.splitOperationId({ operationId: operation });
    if (!target) {
      throw new Error(`"${operation}" is not an operation ID. Use source/resource/verb, such as google_maps/places/search, from Find Operations.`);
    }
    const fieldList = lobstrIoApi.fieldList({ fields });
    const answer = await lobstrIoApi.call<RunAnswer>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/v2/run',
      body: {
        ...target,
        options: lobstrIoApi.parseJsonObject({ value: options, name: 'Options' }),
        ...(fieldList ? { fields: fieldList } : {}),
        ...(limit ? { limit } : {}),
      },
    });
    return {
      ...answer,
      next: lobstrIoApi.nextCall({ next: answer.next }),
    };
  },
});
