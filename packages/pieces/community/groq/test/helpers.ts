import { httpClient, HttpError, HttpRequest } from '@activepieces/pieces-common';
import { AppConnectionType, createMockActionContext, Store } from '@activepieces/pieces-framework';
import { vi } from 'vitest';
import { groq } from '../src/index';

function mockGroq(answer: (request: HttpRequest) => unknown): HttpRequest[] {
  const requests: HttpRequest[] = [];
  vi.spyOn(httpClient, 'sendRequest').mockImplementation(async (request) => {
    requests.push(request);
    return { status: 200, headers: {}, body: answer(request) };
  });
  return requests;
}

async function runAction({ name, propsValue, store, files }: RunActionParams): Promise<unknown> {
  const action = findAction(name);
  const mock = createMockActionContext({ propsValue });
  const context = {
    ...mock,
    auth,
    store: store ?? mock.store,
    files: files ?? mock.files,
  };
  return await Reflect.apply(action.run, action, [context]);
}

function findAction(name: string) {
  const action = groq.getAction(name);
  if (!action) {
    throw new Error(`no action ${name}`);
  }
  return action;
}

function describeProp({ action, prop }: { action: string; prop: string }): string {
  return findAction(action).props[prop].description ?? '';
}

function chatReply({ finishReason = 'stop', model, ...message }: ChatReplyParams) {
  return {
    ...(model ? { model } : {}),
    choices: [{ message: { role: 'assistant', content: '', ...message }, finish_reason: finishReason }],
  };
}

function groqError({ status, code, message }: { status: number; code: string; message: string }): HttpError {
  return new HttpError({}, { status, responseBody: { error: { message, type: 'invalid_request_error', code } } });
}

function memoryStore(initial: unknown): { store: Store; saved: () => ChatMessage[] } {
  let value = JSON.stringify(initial);
  return {
    saved: () => JSON.parse(value),
    store: {
      async get<T>(): Promise<T | null> {
        return JSON.parse(value);
      },
      async put<T>(_key: string, next: T): Promise<T> {
        value = JSON.stringify(next);
        return next;
      },
      async delete(): Promise<void> {
        value = 'null';
      },
    },
  };
}

function conversation({ count, words }: { count: number; words: number }): ChatMessage[] {
  return Array.from({ length: count }, (_, index) => ({
    role: index % 2 ? 'assistant' : 'user',
    content: `${index} ${'word '.repeat(words)}`,
  }));
}

const auth = { type: AppConnectionType.SECRET_TEXT, secret_text: 'test-key' };

const askInput = { model: 'openai/gpt-oss-120b', prompt: 'hi', maxTokens: 2048, roles: [] };

export const groqTest = {
  auth,
  askInput,
  mockGroq,
  runAction,
  findAction,
  describeProp,
  chatReply,
  groqError,
  memoryStore,
  conversation,
};

export type ChatMessage = { role: string; content: string };

type RunActionParams = {
  name: string;
  propsValue: Record<string, unknown>;
  store?: Store;
  files?: { write: (params: { fileName: string; data: unknown }) => Promise<string> };
};

type ChatReplyParams = {
  content?: string | null;
  reasoning?: string;
  finishReason?: string;
  model?: string;
};
