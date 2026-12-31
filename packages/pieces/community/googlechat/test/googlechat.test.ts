import { httpClient, HttpRequest } from '@activepieces/pieces-common';
import {
  AppConnectionType,
  AppConnectionValueForAuthProperty,
  InputPropertyMap,
  StaticPropsValue,
} from '@activepieces/pieces-framework';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createMockActionContext } from '../../../framework/src/lib/test';
import { findMember } from '../src/lib/actions/find-member';
import { sendAMessage } from '../src/lib/actions/send-a-message';
import { googleChatApiAuth } from '../src/lib/common/constants';
import { chatEvents } from '../src/lib/common/events';
import { googleChatAPIService } from '../src/lib/common/requests';

const SPACE = 'spaces/AAAA';
const THREAD = 'spaces/AAAA/threads/BBBB';

let sent: HttpRequest[] = [];
let respond: (request: HttpRequest) => unknown = () => ({});

beforeEach(() => {
  sent = [];
  respond = () => ({});
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    sent.push(request);
    return { status: 200, headers: {}, body: respond(request) };
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Send a Message', () => {
  test.each([undefined, '', '  '])(
    'a private message with recipient %j stops before anything is sent',
    async (privateMessageViewer) => {
      await expect(send({ isPrivate: true, privateMessageViewer })).rejects.toThrow(
        'a private message needs a recipient'
      );
      expect(sent).toHaveLength(0);
    }
  );

  test('a private message names its recipient', async () => {
    await send({ isPrivate: true, privateMessageViewer: 'people/123' });

    expect(sent[0].body).toEqual({
      text: 'Hello',
      privateMessageViewer: { name: 'users/123' },
    });
  });

  test('a public message ignores the recipient', async () => {
    await send({ isPrivate: false, privateMessageViewer: 'people/123' });

    expect(sent[0].body).toEqual({ text: 'Hello' });
  });

  test.each([undefined, '', '  '])(
    'reply only with thread %j stops before anything is sent',
    async (thread) => {
      await expect(
        send({ thread, messageReplyOption: 'REPLY_MESSAGE_OR_FAIL' })
      ).rejects.toThrow('Thread is empty');
      expect(sent).toHaveLength(0);
    }
  );

  test('reply or start new thread without a thread posts a new message', async () => {
    await send({ thread: '', messageReplyOption: 'REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD' });

    expect(sent[0].url).toBe('https://chat.googleapis.com/v1/spaces/AAAA/messages');
    expect(sent[0].body).toEqual({ text: 'Hello' });
  });

  test('the reply option and the message ID are query parameters, not body fields', async () => {
    await send({
      thread: THREAD,
      messageReplyOption: 'REPLY_MESSAGE_OR_FAIL',
      customMessageId: 'order-1042',
    });

    const url = new URL(sent[0].url);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      messageReplyOption: 'REPLY_MESSAGE_OR_FAIL',
      messageId: 'client-order-1042',
    });
    expect(sent[0].body).toEqual({ text: 'Hello', thread: { name: THREAD } });
  });

  test('a message ID that already has the prefix is not prefixed twice', async () => {
    await send({ customMessageId: 'client-order-1042' });

    expect(new URL(sent[0].url).searchParams.get('messageId')).toBe('client-order-1042');
  });
});

describe('Find Member', () => {
  test('finds a person and a member beyond the first ten pages', async () => {
    respond = (request) =>
      pageOf({
        request,
        lastPage: 12,
        items: isPeopleRequest(request)
          ? { people: [{ resourceName: 'people/7', emailAddresses: [{ value: 'Jane@Example.com' }] }] }
          : { memberships: [{ name: 'spaces/AAAA/members/7', member: { name: 'users/7' } }] },
      });

    const result = await find('jane@example.com');

    expect(result).toEqual({ name: 'spaces/AAAA/members/7', member: { name: 'users/7' } });
    expect(sent).toHaveLength(24);
  });

  test('stops reading once the person and the member are found', async () => {
    respond = (request) => ({
      nextPageToken: 'more',
      ...(isPeopleRequest(request)
        ? { people: [{ resourceName: 'people/7', emailAddresses: [{ value: 'jane@example.com' }] }] }
        : { memberships: [{ member: { name: 'users/7' } }] }),
    });

    await find('jane@example.com');

    expect(sent).toHaveLength(2);
  });

  test('says so when the email is not in the directory', async () => {
    expect(await find('nobody@example.com')).toEqual({
      error: 'No user found with email nobody@example.com',
    });
  });
});

test('dropdown lists stop after ten pages', async () => {
  respond = () => ({ people: [{ resourceName: 'people/1' }], nextPageToken: 'more' });

  expect(await googleChatAPIService.fetchPeople('token')).toHaveLength(10);
  expect(sent).toHaveLength(10);
});

describe('trigger events', () => {
  const hello = { message: { name: 'spaces/AAAA/messages/1', text: 'Hello' } };
  const mention = {
    message: {
      name: 'spaces/AAAA/messages/2',
      annotations: [{ type: 'USER_MENTION', userMention: { user: { name: 'users/7' } } }],
    },
  };

  test('one message starts one run', () => {
    expect(chatEvents.readMessages(push(hello))).toEqual([hello]);
  });

  test('a batch starts one run per message', () => {
    expect(chatEvents.readMessages(push({ messages: [hello, mention] }))).toEqual([hello, mention]);
  });

  test('an expiry reminder starts no run', () => {
    expect(
      chatEvents.readMessages(push({ subscription: { name: 'subscriptions/1' } }))
    ).toEqual([]);
  });

  test('mentions match any person, or only the chosen one', () => {
    expect(chatEvents.mentionsUser({ event: hello })).toBe(false);
    expect(chatEvents.mentionsUser({ event: mention })).toBe(true);
    expect(chatEvents.mentionsUser({ event: mention, userName: 'users/7' })).toBe(true);
    expect(chatEvents.mentionsUser({ event: mention, userName: 'users/8' })).toBe(false);
  });
});

function send(props: {
  thread?: string;
  messageReplyOption?: string;
  customMessageId?: string;
  isPrivate?: boolean;
  privateMessageViewer?: string;
}) {
  return sendAMessage.run(
    context({
      propsValue: {
        spaceId: SPACE,
        text: 'Hello',
        thread: undefined,
        messageReplyOption: undefined,
        customMessageId: undefined,
        isPrivate: undefined,
        privateMessageViewer: undefined,
        ...props,
      },
    })
  );
}

function find(email: string) {
  return findMember.run(context({ propsValue: { spaceId: SPACE, email } }));
}

function context<Props extends InputPropertyMap>({
  propsValue,
}: {
  propsValue: StaticPropsValue<Props>;
}) {
  return { ...createMockActionContext<Props>({ propsValue }), auth: AUTH };
}

function isPeopleRequest(request: HttpRequest) {
  return new URL(request.url).hostname === 'people.googleapis.com';
}

function pageOf({
  request,
  lastPage,
  items,
}: {
  request: HttpRequest;
  lastPage: number;
  items: Record<string, unknown>;
}) {
  const page = Number(new URL(request.url).searchParams.get('pageToken') ?? '1');

  return page === lastPage ? items : { nextPageToken: String(page + 1) };
}

function push(data: unknown) {
  return { message: { data: Buffer.from(JSON.stringify(data)).toString('base64') } };
}

const AUTH: AppConnectionValueForAuthProperty<typeof googleChatApiAuth> = {
  type: AppConnectionType.OAUTH2,
  access_token: 'token',
  refresh_token: '',
  client_id: '',
  client_secret: '',
  redirect_url: '',
  token_type: 'Bearer',
  token_url: '',
  scope: '',
  claimed_at: 0,
  data: {},
};
