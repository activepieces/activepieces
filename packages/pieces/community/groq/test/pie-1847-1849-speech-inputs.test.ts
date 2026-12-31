import { afterEach, describe, expect, it, vi } from 'vitest';
import { groqTest } from './helpers';

const name = 'groq_create_speech';

async function speak(propsValue: Record<string, unknown>) {
  const requests = groqTest.mockGroq(() => new Uint8Array([1, 2, 3]).buffer);
  const output = await groqTest.runAction({
    name,
    propsValue: { modelId: 'canopylabs/orpheus-v1-english', input: 'x', voice: 'troy', ...propsValue },
    files: { write: async () => 'file-url' },
  });
  return { body: requests[0].body, output };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PIE-1847 Audio Format', () => {
  it('offers only WAV', () => {
    const { responseFormat } = groqTest.findAction(name).props;
    expect(responseFormat).toHaveProperty('options.options', [{ label: 'WAV', value: 'wav' }]);
  });

  it('control: sends wav when the input is empty', async () => {
    const { body, output } = await speak({});
    expect(body).toEqual({ model: 'canopylabs/orpheus-v1-english', input: 'x', voice: 'troy', response_format: 'wav' });
    expect(output).toEqual({ file: 'file-url', fileName: 'speech.wav', format: 'wav', size: 3 });
  });

  it("passes on a saved MP3, so that Groq's own message shows", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const vendorBody = { error: { message: 'response_format must be one of [wav]', type: 'invalid_request_error' } };
    const fetchMock = vi.fn(async (_url: string, _init: { body: string }) => new Response(JSON.stringify(vendorBody), { status: 400 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      groqTest.runAction({ name, propsValue: { modelId: 'm', input: 'x', voice: 'troy', responseFormat: 'mp3' } })
    ).rejects.toMatchObject({ response: { status: 400, body: vendorBody } });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ response_format: 'mp3' });
  });

  it('says that the text may have at most 200 characters', () => {
    expect(groqTest.describeProp({ action: name, prop: 'input' })).toContain('200 characters');
  });
});

describe('PIE-1849 Speed and Sample Rate', () => {
  it('are not sent', async () => {
    const { body } = await speak({ sampleRate: 8000, speed: 2 });
    expect(body).not.toHaveProperty('sample_rate');
    expect(body).not.toHaveProperty('speed');
  });

  it.each(['sampleRate', 'speed'])('%s is still there and says that it has no effect', (prop) => {
    expect(groqTest.describeProp({ action: name, prop })).toMatch(/no effect/i);
  });
});
