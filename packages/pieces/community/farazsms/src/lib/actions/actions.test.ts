import { HttpError, HttpMethod, HttpRequest, httpClient } from '@activepieces/pieces-common';
import {
  AppConnectionType,
  createMockActionContext,
} from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getBalanceAction } from './get-balance';
import { sendPatternSmsAction } from './send-pattern-sms';
import { sendSmsAction } from './send-sms';

const SIMPLE_URL = 'https://api.iranpayamak.com/ws/v1/sms/simple';
const PATTERN_URL = 'https://api.iranpayamak.com/ws/v1/sms/pattern';
const BALANCE_URL = 'https://api.iranpayamak.com/ws/v1/account/balance';

const AUTH = {
  type: AppConnectionType.CUSTOM_AUTH,
  props: {
    apiKey: 'live-key',
    lineNumber: '90008361',
  },
};

function mockSuccess(body: unknown) {
  return vi.spyOn(httpClient, 'sendRequest').mockResolvedValue({
    status: 200,
    headers: {},
    body,
  });
}

function lastRequest(sendRequest: ReturnType<typeof mockSuccess>): HttpRequest {
  const call = sendRequest.mock.calls.at(-1);
  if (call === undefined) {
    throw new Error('expected an HTTP request');
  }
  return call[0];
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('sendSmsAction', () => {
  it('posts a simple SMS with the Api-Key header and formatted payload', async () => {
    const sendRequest = mockSuccess({
      status: 'success',
      message: '',
      data: {
        id: 6976329,
        type: 'simple',
        status: 'in-queue',
        schedule: null,
      },
    });

    const result = await sendSmsAction.run({
      ...createMockActionContext({
        propsValue: {
          text: 'Hello',
          recipients: [{ phone: '09121234567' }, { phone: ' 09129876543 ' }],
          line_number: undefined,
          number_format: undefined,
        },
      }),
      auth: AUTH,
      propsValue: {
        text: 'Hello',
        recipients: [{ phone: '09121234567' }, { phone: ' 09129876543 ' }],
        line_number: undefined,
        number_format: undefined,
      },
    });

    expect(lastRequest(sendRequest)).toEqual(
      expect.objectContaining({
        method: HttpMethod.POST,
        url: SIMPLE_URL,
        headers: {
          'Api-Key': 'live-key',
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: {
          text: 'Hello',
          recipients: ['09121234567', '09129876543'],
          line_number: '90008361',
          number_format: 'english',
        },
      }),
    );
    expect(result).toEqual({
      status: 'success',
      message: '',
      request_id: 6976329,
      request_type: 'simple',
      request_status: 'in-queue',
      schedule: null,
    });
  });

  it('prefers the action line number over the connection default', async () => {
    const sendRequest = mockSuccess({
      status: 'success',
      message: '',
      data: { id: 1, type: 'simple', status: 'in-queue', schedule: null },
    });

    await sendSmsAction.run({
      ...createMockActionContext({
        propsValue: {
          text: 'Hi',
          recipients: ['09120000000'],
          line_number: '3000505',
          number_format: 'persian',
        },
      }),
      auth: AUTH,
      propsValue: {
        text: 'Hi',
        recipients: ['09120000000'],
        line_number: '3000505',
        number_format: 'persian',
      },
    });

    expect(lastRequest(sendRequest).body).toEqual({
      text: 'Hi',
      recipients: ['09120000000'],
      line_number: '3000505',
      number_format: 'persian',
    });
  });

  it('throws when no line number is available', async () => {
    const sendRequest = vi.spyOn(httpClient, 'sendRequest');

    await expect(
      sendSmsAction.run({
        ...createMockActionContext({
          propsValue: {
            text: 'Hi',
            recipients: [{ phone: '09120000000' }],
            line_number: undefined,
            number_format: 'english',
          },
        }),
        auth: {
          type: AppConnectionType.CUSTOM_AUTH,
          props: { apiKey: 'live-key' },
        },
        propsValue: {
          text: 'Hi',
          recipients: [{ phone: '09120000000' }],
          line_number: undefined,
          number_format: 'english',
        },
      }),
    ).rejects.toThrow('A sender line number is required');
    expect(sendRequest).not.toHaveBeenCalled();
  });

  it('surfaces API error messages', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new HttpError(
        {},
        {
          status: 422,
          responseBody: {
            status: 'error',
            message: 'Invalid recipient',
            data: null,
          },
        },
      ),
    );

    await expect(
      sendSmsAction.run({
        ...createMockActionContext({
          propsValue: {
            text: 'Hi',
            recipients: [{ phone: '09120000000' }],
            line_number: '90008361',
            number_format: 'english',
          },
        }),
        auth: AUTH,
        propsValue: {
          text: 'Hi',
          recipients: [{ phone: '09120000000' }],
          line_number: '90008361',
          number_format: 'english',
        },
      }),
    ).rejects.toThrow('Invalid recipient');
  });
});

describe('sendPatternSmsAction', () => {
  it('posts a pattern SMS with attributes and the Api-Key header', async () => {
    const sendRequest = mockSuccess({
      status: 'success',
      message: '',
      data: {
        id: 42,
        type: 'pattern',
        status: 'in-queue',
        schedule: null,
      },
    });

    const result = await sendPatternSmsAction.run({
      ...createMockActionContext({
        propsValue: {
          code: 'SJ3FgPrE0C',
          recipient: '09120000000',
          attributes: { code: 12345, name: 'Ada' },
          line_number: undefined,
          number_format: 'english',
        },
      }),
      auth: AUTH,
      propsValue: {
        code: 'SJ3FgPrE0C',
        recipient: '09120000000',
        attributes: { code: 12345, name: 'Ada' },
        line_number: undefined,
        number_format: 'english',
      },
    });

    expect(lastRequest(sendRequest)).toEqual(
      expect.objectContaining({
        method: HttpMethod.POST,
        url: PATTERN_URL,
        headers: {
          'Api-Key': 'live-key',
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: {
          code: 'SJ3FgPrE0C',
          recipient: '09120000000',
          attributes: { code: '12345', name: 'Ada' },
          line_number: '90008361',
          number_format: 'english',
        },
      }),
    );
    expect(result).toEqual({
      status: 'success',
      message: '',
      request_id: 42,
      request_type: 'pattern',
      request_status: 'in-queue',
      schedule: null,
    });
  });

  it('throws when the API returns status error', async () => {
    mockSuccess({
      status: 'error',
      message: 'Pattern not found',
      data: null,
    });

    await expect(
      sendPatternSmsAction.run({
        ...createMockActionContext({
          propsValue: {
            code: 'missing',
            recipient: '09120000000',
            attributes: {},
            line_number: '90008361',
            number_format: 'english',
          },
        }),
        auth: AUTH,
        propsValue: {
          code: 'missing',
          recipient: '09120000000',
          attributes: {},
          line_number: '90008361',
          number_format: 'english',
        },
      }),
    ).rejects.toThrow('Pattern not found');
  });
});

describe('getBalanceAction', () => {
  it('gets the account balance with the Api-Key header', async () => {
    const sendRequest = mockSuccess({
      status: 'success',
      message: '',
      data: {
        balanceAmount: 150000,
        balanceCount: 320,
        details: [{ count: 320, rate: 468, amount: 150000 }],
      },
    });

    const result = await getBalanceAction.run({
      ...createMockActionContext({ propsValue: {} }),
      auth: AUTH,
      propsValue: {},
    });

    expect(lastRequest(sendRequest)).toEqual(
      expect.objectContaining({
        method: HttpMethod.GET,
        url: BALANCE_URL,
        headers: {
          'Api-Key': 'live-key',
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
      }),
    );
    expect(result).toEqual({
      status: 'success',
      message: '',
      balance_amount: 150000,
      balance_count: 320,
      details: JSON.stringify([{ count: 320, rate: 468, amount: 150000 }]),
    });
  });

  it('throws a readable error when the balance request fails', async () => {
    vi.spyOn(httpClient, 'sendRequest').mockRejectedValue(
      new Error('network down'),
    );

    await expect(
      getBalanceAction.run({
        ...createMockActionContext({ propsValue: {} }),
        auth: AUTH,
        propsValue: {},
      }),
    ).rejects.toThrow('network down');
  });
});
