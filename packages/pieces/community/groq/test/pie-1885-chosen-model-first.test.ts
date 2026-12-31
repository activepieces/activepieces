import { afterEach, describe, expect, it, vi } from 'vitest';
import { groqTest } from './helpers';

const LLAMA = 'llama-3.3-70b-versatile';

function ask(model: string) {
  return groqTest.runAction({ name: 'ask-ai', propsValue: { ...groqTest.askInput, model } });
}

function mockGone({ status, code, models }: { status: number; code: string; models: string[] }) {
  return groqTest.mockGroq(({ body }) => {
    if (models.includes(body.model)) {
      throw groqTest.groqError({ status, code, message: `${body.model} is gone` });
    }
    return groqTest.chatReply({ content: 'ok', model: body.model });
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1885 the chosen model comes first', () => {
  it('answers with the chosen model on an account that still has it', async () => {
    const requests = mockGone({ status: 404, code: 'model_not_found', models: [] });
    expect(await ask(LLAMA)).toMatchObject([{ Model: LLAMA }]);
    expect(requests.map(({ body }) => body.model)).toEqual([LLAMA]);
  });

  it.each([
    { status: 404, code: 'model_not_found', model: LLAMA, replacement: 'openai/gpt-oss-120b' },
    { status: 400, code: 'model_decommissioned', model: LLAMA, replacement: 'openai/gpt-oss-120b' },
    { status: 404, code: 'model_not_found', model: 'llama-3.1-8b-instant', replacement: 'openai/gpt-oss-20b' },
    { status: 404, code: 'model_not_found', model: 'qwen/qwen3.6-27b', replacement: 'qwen/qwen3.8-27b' },
  ])('uses the replacement for $model after $status $code', async ({ status, code, model, replacement }) => {
    const requests = mockGone({ status, code, models: [model] });
    expect(await ask(model)).toMatchObject([{ Content: 'ok', Model: replacement }]);
    expect(requests.map(({ body }) => body.model)).toEqual([model, replacement]);
  });

  it.each([
    { status: 404, code: 'other' },
    { status: 400, code: 'invalid_request_error' },
    { status: 403, code: 'model_not_found' },
  ])('keeps the error on $status $code', async ({ status, code }) => {
    const requests = mockGone({ status, code, models: [LLAMA] });
    await expect(ask(LLAMA)).rejects.toThrow(`${LLAMA} is gone`);
    expect(requests).toHaveLength(1);
  });

  it('keeps the error for a model that has no replacement', async () => {
    const requests = mockGone({ status: 404, code: 'model_not_found', models: ['example/model'] });
    await expect(ask('example/model')).rejects.toThrow('example/model is gone');
    expect(requests).toHaveLength(1);
  });

  it('is described to agents without promising a replacement for every retired model', () => {
    const text = groqTest.findAction('ask-ai').aiMetadata?.description;
    expect(text).toContain('a replacement answers for a few older Llama and Qwen models');
    expect(text).toContain("any other retired model fails with Groq's error");
    expect(text).not.toContain('its replacement answers instead');
  });

  it('stops when the replacement is gone too', async () => {
    const requests = mockGone({ status: 404, code: 'model_not_found', models: [LLAMA, 'openai/gpt-oss-120b'] });
    await expect(ask(LLAMA)).rejects.toThrow('openai/gpt-oss-120b is gone');
    expect(requests).toHaveLength(2);
  });
});
