import { ApFile } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { groqTest } from './helpers';

const steps = [
  { name: 'transcribe-audio', fileProp: 'file', modelProp: 'model' },
  { name: 'translate-audio', fileProp: 'file', modelProp: 'model' },
  { name: 'groq_create_transcription', fileProp: 'audioFile', modelProp: 'modelId' },
  { name: 'groq_create_translation', fileProp: 'audioFile', modelProp: 'modelId' },
];

const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]);

async function uploadedFile({ step = steps[0], filename, data }: UploadParams): Promise<File> {
  const requests = groqTest.mockGroq(() => ({ text: 'ok' }));
  await groqTest.runAction({
    name: step.name,
    propsValue: { [step.fileProp]: new ApFile(filename, data), [step.modelProp]: 'whisper-large-v3' },
  });
  const file: unknown = requests[0].body.get('file');
  if (!(file instanceof File)) {
    throw new Error('no file was uploaded');
  }
  return file;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PIE-1851 a generated file name gets an ending that Groq accepts', () => {
  it.each(steps)('$name names a .weba recording .webm and keeps its bytes', async (step) => {
    const file = await uploadedFile({ step, filename: 'unknown.weba', data: webm });
    expect(file.name).toBe('unknown.webm');
    expect(Buffer.from(await file.arrayBuffer())).toEqual(webm);
  });

  it.each([
    { ending: 'webm', data: webm },
    { ending: 'flac', data: Buffer.from('fLaC\x00\x00\x00\x22', 'latin1') },
    { ending: 'ogg', data: Buffer.from('OggS\x00\x02\x00\x00', 'latin1') },
    { ending: 'wav', data: Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1') },
    { ending: 'm4a', data: Buffer.from('\x00\x00\x00\x20ftypM4A ', 'latin1') },
    { ending: 'mp3', data: Buffer.from('ID3\x04\x00\x00\x00\x00', 'latin1') },
    { ending: 'mp3', data: Buffer.from([0xff, 0xfb, 0x90, 0x64]) },
    { ending: 'mp3', data: Buffer.from([0xff, 0xf3, 0x40, 0xc4]) },
  ])('reads $ending from the first bytes', async ({ ending, data }) => {
    expect((await uploadedFile({ filename: 'unknown.bin', data })).name).toBe(`unknown.${ending}`);
  });

  it.each([
    { filename: 'unknown', expected: 'unknown.webm' },
    { filename: 'recording.', expected: 'recording.webm' },
    { filename: 'Call.WEBA', expected: 'Call.webm' },
    { filename: 'call.2026.bin', expected: 'call.2026.webm' },
    { filename: '.bin', expected: 'audio.webm' },
    { filename: 'voice.oga', data: Buffer.from('OggS\x00\x02\x00\x00', 'latin1'), expected: 'voice.ogg' },
    { filename: 'clip.mov', data: Buffer.from('\x00\x00\x00\x14ftypqt  ', 'latin1'), expected: 'clip.m4a' },
  ])('names $filename $expected', async ({ filename, data = webm, expected }) => {
    expect((await uploadedFile({ filename, data })).name).toBe(expected);
  });

  it.each(['a.mp3', 'a.webm', 'A.MP3', 'a.mpga', 'a.opus'])('leaves the accepted name %s alone', async (filename) => {
    expect((await uploadedFile({ filename, data: webm })).name).toBe(filename);
  });

  it.each([
    { content: 'text', data: Buffer.from('hello, not audio') },
    { content: 'a RIFF file that is not WAV', data: Buffer.from('RIFF\x24\x00\x00\x00AVI LIST', 'latin1') },
    { content: 'raw AAC', data: Buffer.from([0xff, 0xf1, 0x50, 0x80]) },
    { content: 'UTF-16 text', data: Buffer.from([0xff, 0xfe, 0x41, 0x00]) },
    { content: 'empty', data: Buffer.alloc(0) },
  ])('keeps the name when the content is $content', async ({ data }) => {
    expect((await uploadedFile({ filename: 'unknown.bin', data })).name).toBe('unknown.bin');
  });
});

describe('an audio step without a file', () => {
  it.each(steps.slice(0, 2))('$name asks for the Audio File, its only audio input', async ({ name, modelProp }) => {
    const requests = groqTest.mockGroq(() => ({ text: 'ok' }));
    const output = groqTest.runAction({ name, propsValue: { [modelProp]: 'whisper-large-v3' } });
    await expect(output).rejects.toThrow(/^Audio File is empty\. Add or map an audio file\.$/);
    expect(requests).toHaveLength(0);
  });

  it.each(steps.slice(2))('control: $name asks for exactly one of its two inputs', async ({ name, modelProp }) => {
    const requests = groqTest.mockGroq(() => ({ text: 'ok' }));
    const output = groqTest.runAction({ name, propsValue: { [modelProp]: 'whisper-large-v3' } });
    await expect(output).rejects.toThrow('Provide exactly one of Audio File and Audio URL.');
    expect(requests).toHaveLength(0);
  });
});

type UploadParams = { step?: (typeof steps)[number]; filename: string; data: Buffer };
