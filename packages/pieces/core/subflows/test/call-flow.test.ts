/// <reference types="vitest/globals" />

import { createMockActionContext } from '@activepieces/pieces-framework';
import { callFlow } from '../src/lib/actions/call-flow';

function resumeWith(body: Record<string, unknown>) {
  return createMockActionContext<typeof callFlow.props>({
    propsValue: { flowId: 'subflow', mode: 'simple', flowProps: { payload: {} }, waitForResponse: true },
    resumePayload: { body, headers: {}, queryParams: {} },
  });
}

describe('Call Flow on resume', () => {
  test('keeps the subflow run id when the subflow responds', async () => {
    const context = resumeWith({ status: 'success', data: { tier: 'gold' }, runId: 'subflow_run' });

    await expect(callFlow.run(context)).resolves.toEqual({
      status: 'success',
      data: { tier: 'gold' },
      runId: 'subflow_run',
    });
  });

  test('fails with the subflow message and run id when the subflow failed', async () => {
    const data = { message: 'Customer not found', status: 'FAILED' };
    const context = resumeWith({ status: 'error', data, runId: 'subflow_run' });

    const error = await callFlow.run(context).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      message: 'Customer not found',
      response: { body: { status: 'error', runId: 'subflow_run' } },
    });
  });

  test('fails with the whole subflow data when it carries no message', async () => {
    const data = { status: 'TIMEOUT' };
    const context = resumeWith({ status: 'error', data, runId: 'subflow_run' });

    const error = await callFlow.run(context).catch((e: unknown) => e);

    expect(error).toMatchObject({ message: JSON.stringify(data, null, 2) });
  });
});
