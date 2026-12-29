import { isEmpty, isNil } from '@activepieces/pieces-framework';
import type { ApFile } from '@activepieces/pieces-framework';

function isSet(value: unknown): boolean {
  return typeof value === 'string' ? value.trim().length > 0 : !isEmpty(value);
}

function requestBody({
  additionalFields,
  fields,
}: {
  additionalFields?: Record<string, unknown> | null;
  fields: Record<string, unknown>;
}): Record<string, unknown> {
  return {
    ...additionalFields,
    ...Object.fromEntries(Object.entries(fields).filter(([, value]) => isSet(value))),
  };
}

function audioForm({
  file,
  url,
  fields,
}: {
  file: ApFile | undefined;
  url?: string;
  fields: Record<string, string | number | null | undefined>;
}): FormData {
  if ((file && url) || (!file && !url)) {
    throw new Error('Provide exactly one of Audio File and Audio URL.');
  }
  const formData = new FormData();
  if (file) {
    formData.append('file', new Blob([new Uint8Array(file.data)]), audioFileName({ file }));
  }
  if (url) {
    formData.append('url', url);
  }
  for (const [key, value] of Object.entries(fields)) {
    if (isSet(value)) {
      formData.append(key, String(value));
    }
  }
  return formData;
}

function audioFileForm({
  file,
  fields,
}: {
  file: ApFile | undefined;
  fields: Record<string, string | number | null | undefined>;
}): FormData {
  if (!file) {
    throw new Error('Audio File is empty. Add or map an audio file.');
  }
  return audioForm({ file, fields });
}

function audioFileName({ file }: { file: ApFile }): string {
  const { name, ending } = splitFileName({ filename: file.filename });
  if (ACCEPTED_ENDINGS.includes(ending.toLowerCase())) {
    return file.filename;
  }
  const detected = audioEnding({ data: file.data });
  return isNil(detected) ? file.filename : `${name || 'audio'}.${detected}`;
}

function splitFileName({ filename }: { filename: string }): { name: string; ending: string } {
  const dot = filename.lastIndexOf('.');
  return dot === -1
    ? { name: filename, ending: '' }
    : { name: filename.slice(0, dot), ending: filename.slice(dot + 1) };
}

function audioEnding({ data }: { data: Buffer }): string | undefined {
  const start = data.subarray(0, 12).toString('latin1');
  if (start.startsWith('\x1a\x45\xdf\xa3')) return 'webm';
  if (start.startsWith('fLaC')) return 'flac';
  if (start.startsWith('OggS')) return 'ogg';
  if (start.startsWith('RIFF') && start.slice(8) === 'WAVE') return 'wav';
  if (start.slice(4, 8) === 'ftyp') return 'm4a';
  if (start.startsWith('ID3') || isMp3Frame({ data })) return 'mp3';
  return undefined;
}

function isMp3Frame({ data }: { data: Buffer }): boolean {
  return data.length > 1 && data[0] === 0xff && (data[1] & 0xe6) === 0xe2;
}

const ACCEPTED_ENDINGS = ['flac', 'mp3', 'mp4', 'mpeg', 'mpga', 'm4a', 'ogg', 'opus', 'wav', 'webm'];

export const groqUtils = { isSet, requestBody, audioForm, audioFileForm };
