import { createMockActionContext } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { action, json, run, stubTelegram } from './helpers';

const props = { chat_id: '1', message: 'ok?' };

afterEach(() => vi.unstubAllGlobals());

describe('PIE-1745 Request Approval Message', () => {
  test('it is not offered as a direct agent tool', () => {
    expect(action('request_approval_message').audience).toBe('human');
  });

  test('a direct run stops before the message is sent', async () => {
    const requests = stubTelegram();
    const context = createMockActionContext({ propsValue: props });
    const createWaitpoint = async () => {
      throw new Error('This action pauses the run (waitpoint)');
    };
    await expect(
      run({
        name: 'request_approval_message',
        props,
        extra: { run: { ...context.run, createWaitpoint } },
      })
    ).rejects.toThrow(/waitpoint/);
    expect(requests).toEqual([]);
  });

  test('as a flow step it sends the message and waits', async () => {
    const requests = stubTelegram(() => ({ body: { ok: true, result: { message_id: 5 } } }));
    const waitForWaitpoint = vi.fn();
    const context = createMockActionContext({ propsValue: props });
    const output = await run({
      name: 'request_approval_message',
      props,
      extra: { run: { ...context.run, waitForWaitpoint } },
    });
    expect(output).toEqual({ approved: false, messageId: 5, chatId: '1' });
    expect(json(requests[0])).toMatchObject({ chat_id: '1', text: 'ok?' });
    expect(waitForWaitpoint).toHaveBeenCalledExactlyOnceWith('test-waitpoint-id');
  });
});
