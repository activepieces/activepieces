import { httpClient, HttpMethod } from '@activepieces/pieces-common';
import { ApFile } from '@activepieces/pieces-framework';
import { xpostClient } from './client';

async function uploadFile({
  token,
  file,
  altText,
}: {
  token: string;
  file: ApFile;
  altText?: string;
}): Promise<StoredMedia> {
  if (file.data.length > MAX_BYTES) {
    throw new Error(`${file.filename} is larger than 100 MB, the most xpost takes for one file.`);
  }
  if (file.data.length <= DIRECT_UPLOAD_BYTES) {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(file.data)]), file.filename);
    if (altText) {
      form.append('alt_text', altText);
    }
    return xpostClient.request<StoredMedia>({ token, method: HttpMethod.POST, path: '/media', body: form });
  }
  const slot = await xpostClient.request<UploadSlot>({ token, method: HttpMethod.POST, path: '/media/ticket' });
  if (!slot.url || !slot.fields) {
    throw new Error(
      `${file.filename} is over 4 MB and this xpost server takes larger files only by link. Upload it somewhere public and use Media URLs instead.`,
    );
  }
  const form = new FormData();
  for (const [name, value] of Object.entries(slot.fields)) {
    form.append(name, value);
  }
  form.append('file', new Blob([new Uint8Array(file.data)]), file.filename);
  await httpClient.sendRequest({ method: HttpMethod.POST, url: slot.url, body: form });
  return xpostClient.request<StoredMedia>({
    token,
    method: HttpMethod.POST,
    path: '/media',
    body: { ticket: slot.ticket, ...(altText ? { alt_text: altText } : {}) },
  });
}

async function uploadUrl({
  token,
  url,
  altText,
}: {
  token: string;
  url: string;
  altText?: string;
}): Promise<StoredMedia> {
  return xpostClient.request<StoredMedia>({
    token,
    method: HttpMethod.POST,
    path: '/media',
    body: { url, ...(altText ? { alt_text: altText } : {}) },
  });
}

const DIRECT_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_BYTES = 100 * 1024 * 1024;

export const xpostMedia = { uploadFile, uploadUrl };

export type StoredMedia = { id: string; kind: string };

type UploadSlot = {
  ticket: string;
  url?: string;
  fields?: Record<string, string>;
};
