import { ApFile } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { groqTest } from './helpers';

const chat = {
  name: 'groq_create_chat_completion',
  required: { modelId: 'm', messages: [{ role: 'user', content: 'x' }] },
  requiredBody: { model: 'm', messages: [{ role: 'user', content: 'x' }] },
};
const response = {
  name: 'groq_create_response',
  required: { modelId: 'm', input: 'x' },
  requiredBody: { model: 'm', input: 'x' },
};
const both = [chat, response];
const jsonSchema = { name: 's', schema: {} };
const tools = [{ type: 'function' }];

async function sentBody({ name, propsValue }: { name: string; propsValue: Record<string, unknown> }) {
  const requests = groqTest.mockGroq(() => groqTest.chatReply({ content: 'ok' }));
  await groqTest.runAction({ name, propsValue });
  return requests[0].body;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1853 the token limit help text', () => {
  it.each([
    { action: chat.name, prop: 'maxCompletionTokens' },
    { action: response.name, prop: 'maxOutputTokens' },
  ])('$action says what an empty limit does', ({ action, prop }) => {
    const description = groqTest.describeProp({ action, prop });
    expect(description).not.toMatch(/defaults to the model maximum/i);
    expect(description).toMatch(/when empty/i);
  });
});

describe('PIE-1887 Additional Fields', () => {
  it('chat keeps them when the own input is empty', async () => {
    const additionalFields = { response_format: { type: 'json_object' }, max_completion_tokens: 5 };
    const body = await sentBody({ name: chat.name, propsValue: { ...chat.required, additionalFields } });
    expect(body).toEqual({ ...chat.requiredBody, ...additionalFields });
  });

  it('response keeps them when the own input is empty', async () => {
    const additionalFields = { max_output_tokens: 20, temperature: 0.1 };
    const body = await sentBody({ name: response.name, propsValue: { ...response.required, additionalFields } });
    expect(body).toEqual({ ...response.requiredBody, ...additionalFields });
  });

  it('response takes a list of input items from them', async () => {
    const input = [{ role: 'user', content: 'x' }];
    const propsValue = { modelId: 'm', input: '', additionalFields: { input } };
    expect(await sentBody({ name: response.name, propsValue })).toEqual({ model: 'm', input });
  });

  it.each([{}, { input: '  ' }, { additionalFields: { input: [] } }])('response asks for an input with %j', async (propsValue) => {
    await expect(sentBody({ name: response.name, propsValue: { modelId: 'm', ...propsValue } })).rejects.toThrow('Set Input');
  });

  it.each(both)('$name keeps null, false and {} that were set there on purpose', async ({ name, required }) => {
    const additionalFields = { user: null, store: false, metadata: {} };
    expect(await sentBody({ name, propsValue: { ...required, additionalFields } })).toMatchObject(additionalFields);
  });

  it.each(both)('control: $name lets a filled input win, 0 included', async ({ name, required }) => {
    const propsValue = { ...required, temperature: 0, additionalFields: { temperature: 1, user: 'u' } };
    expect(await sentBody({ name, propsValue })).toMatchObject({ temperature: 0, user: 'u' });
  });
});

describe('PIE-1890 an empty input counts as not set', () => {
  it.each(both.flatMap((step) => [{}, [], null, ''].map((empty) => ({ ...step, empty }))))(
    '$name leaves out $empty in Tools and JSON Schema',
    async ({ name, required, requiredBody, empty }) => {
      const propsValue = { ...required, tools: empty, jsonSchema: empty, temperature: null, stop: [] };
      const body = await sentBody({ name, propsValue });
      expect(body).toStrictEqual(requiredBody);
    }
  );

  it('control: chat sends a real schema and tools', async () => {
    expect(await sentBody({ name: chat.name, propsValue: { ...chat.required, jsonSchema, tools } })).toEqual({
      ...chat.requiredBody,
      response_format: { type: 'json_schema', json_schema: jsonSchema },
      tools,
    });
  });

  it('control: response sends a real schema and tools', async () => {
    expect(await sentBody({ name: response.name, propsValue: { ...response.required, jsonSchema, tools } })).toEqual({
      ...response.requiredBody,
      text: { format: { type: 'json_schema', ...jsonSchema } },
      tools,
    });
  });

  it.each([{ roles: {} }, { roles: [] }, { roles: null }])('Ask AI accepts $roles in Roles', async ({ roles }) => {
    const body = await sentBody({ name: 'ask-ai', propsValue: { ...groqTest.askInput, roles } });
    expect(body.messages).toEqual([{ role: 'user', content: 'hi' }]);
  });

  it.each([
    { name: 'transcribe-audio', modelProp: 'model', fileProp: 'file' },
    { name: 'translate-audio', modelProp: 'model', fileProp: 'file' },
    { name: 'groq_create_transcription', modelProp: 'modelId', fileProp: 'audioFile' },
    { name: 'groq_create_translation', modelProp: 'modelId', fileProp: 'audioFile' },
  ])('$name leaves out a null Temperature and keeps 0', async ({ name, modelProp, fileProp }) => {
    const required = { [modelProp]: 'whisper-large-v3', [fileProp]: new ApFile('a.wav', Buffer.from('x')) };
    const empty = await sentBody({ name, propsValue: { ...required, temperature: null } });
    expect(empty.has('temperature')).toBe(false);
    vi.restoreAllMocks();
    const zero = await sentBody({ name, propsValue: { ...required, temperature: 0 } });
    expect(zero.get('temperature')).toBe('0');
  });
});
