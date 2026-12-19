import { createAction, Property } from '@activepieces/pieces-framework';
import { lobstrIoAuth } from '../auth';
import { lobstrIoApi } from '../common';

export const getOperation = createAction({
  auth: lobstrIoAuth,
  name: 'get_operation',
  classification: 'READ',
  displayName: 'Get Operation',
  description: 'Gets one operation\'s options, the fields of its records and its price.',
  audience: 'both',
  aiMetadata: {
    description:
      'Read one lobstr.io operation\'s contract by its ID (source/resource/verb): when to use it, its options as a JSON schema with the required ones, the field paths of its records, its price per call and its page size. Use it before Run Operation by ID to build the options. Free.',
    idempotent: true,
  },
  props: {
    operation: Property.ShortText({
      displayName: 'Operation ID',
      description: 'The operation, as source/resource/verb, from Find Operations. For example: google_maps/reviews/list.',
      required: true,
    }),
  },
  async run(context) {
    const operationId = context.propsValue.operation.trim();
    if (!lobstrIoApi.splitOperationId({ operationId })) {
      throw new Error(`"${operationId}" is not an operation ID. Use source/resource/verb, such as google_maps/reviews/list.`);
    }
    const contract = await lobstrIoApi.getContract({ operationId });
    return lobstrIoApi.describeOperation({ operationId, contract });
  },
});
