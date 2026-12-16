/// <reference types="vitest/globals" />

import { TableV2RecordEventSourceType } from '@activepieces/pieces-framework';
import { tablesV2RecordTrigger } from '../src/lib/common/record-trigger';

const record = { id: 'r1', created: 'c', updated: 'u', fields: { name: 'Ada' } };

describe('record trigger events', () => {
  test('skips a change made by this same flow when ignoring own changes', () => {
    const body = { record, metadata: { source: { type: TableV2RecordEventSourceType.FLOW, flowId: 'flow_1', flowRunId: 'run_1' } } };

    expect(tablesV2RecordTrigger.parseEventToHandle({ body, currentFlowId: 'flow_1', ignoreOwnChanges: true })).toBeNull();
    expect(tablesV2RecordTrigger.parseEventToHandle({ body, currentFlowId: 'flow_1', ignoreOwnChanges: false })).toEqual(body);
  });

  test('keeps a change made by another flow, a user or an API key', () => {
    const sources = [
      { type: TableV2RecordEventSourceType.FLOW, flowId: 'flow_2', flowRunId: 'run_2' },
      { type: TableV2RecordEventSourceType.FLOW, flowId: null, flowRunId: null },
      { type: TableV2RecordEventSourceType.USER, userId: 'user_1' },
      { type: TableV2RecordEventSourceType.API_KEY, apiKeyId: 'key_1' },
    ];

    for (const source of sources) {
      const body = { record, metadata: { source } };
      expect(tablesV2RecordTrigger.parseEventToHandle({ body, currentFlowId: 'flow_1', ignoreOwnChanges: true })).toEqual(body);
    }
  });

  test('refuses an event that is not a record event', () => {
    expect(() => tablesV2RecordTrigger.parseEventToHandle({ body: { record }, currentFlowId: 'flow_1', ignoreOwnChanges: true })).toThrow('unexpected shape');
  });
});
