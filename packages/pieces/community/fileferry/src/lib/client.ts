import { tryCatch } from '@activepieces/pieces-framework';
import { createHash } from 'node:crypto';

const gateway = 'https://gateway.ephemeral-files.appcache.net/v1/files/';
const chunkSize = 4 * 1024 * 1024;

function apiKey(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(value.trim())) {
    throw new Error('Enter a valid FileFerry upload token.');
  }
  return value.trim();
}

async function request({
  url,
  key,
  operation,
  body,
}: RequestOptions): Promise<Json> {
  const { data: response, error } = await tryCatch(() =>
    fetch(url, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      headers: {
        'X-Api-Key': key,
        Accept: 'application/json',
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(120_000),
    })
  );
  if (error) {
    throw new Error(operation + ' failed. Check network access to FileFerry.');
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    switch (response.status) {
      case 401:
      case 403:
        throw new Error(
          operation + ' denied. Check your FileFerry token and permissions.'
        );
      case 402:
        throw new Error(
          'Insufficient FileFerry credits. Check the Usage screen in FileFerry.'
        );
      case 413:
        throw new Error('The file exceeds the upload limit.');
      case 429:
        throw new Error('FileFerry rate limit reached. Try again later.');
      default:
        throw new Error(operation + ' failed (HTTP ' + response.status + ').');
    }
  }
  const result: unknown = await response.json().catch(() => null);
  if (!isRecord(result) || result['success'] !== true)
    throw new Error('FileFerry did not confirm ' + operation + '.');
  return result;
}

function isRecord(value: unknown): value is Json {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function getCredits(token: string) {
  const { remainingStorageByteDays, remainingBandwidthBytes } = await request({
    url: gateway + 'quota',
    key: apiKey(token),
    operation: 'Credit check',
  });
  if (
    !isBalance(remainingStorageByteDays) ||
    !isBalance(remainingBandwidthBytes)
  ) {
    throw new Error('FileFerry returned an invalid credit balance.');
  }
  return { remainingStorageByteDays, remainingBandwidthBytes };
}

function isBalance(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function ticket(result: Json) {
  const { objectId, satelliteToken, satelliteUriToUploadParts: part } = result;
  const allowed =
    /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.ephemeral-files\.appcache\.net\/v1\/files\/part$/;
  if (
    typeof part !== 'string' ||
    !allowed.test(part) ||
    typeof objectId !== 'string' ||
    !/^[A-Za-z0-9_.-]+$/.test(objectId)
  ) {
    throw new Error('Invalid FileFerry upload destination.');
  }
  const base = part.slice(0, -4);
  if (
    result.satelliteUriToCalculateHash !== base + 'hash' ||
    result.satelliteUriToFinishUpload !== base + 'finish'
  ) {
    throw new Error('Mismatched FileFerry upload endpoints.');
  }
  return { base, objectId, key: apiKey(satelliteToken) };
}

async function shareFile({
  token,
  options,
}: {
  token: string;
  options: ShareOptions;
}) {
  const { file, keepForDays = 1, directDownload = false } = options;
  const key = apiKey(token);
  if (!Buffer.isBuffer(file?.data) || !file.data.length)
    throw new Error('Select a non-empty file.');
  const fileName = options.fileName?.trim() || file.filename?.trim();
  if (
    !fileName ||
    /[\x00-\x1f<>:"/\\|?*]/.test(fileName) ||
    /^\.{1,2}$/.test(fileName)
  ) {
    throw new Error(
      'Provide a file name without a directory or reserved characters.'
    );
  }
  if (!Number.isInteger(keepForDays) || keepForDays < 1 || keepForDays > 365) {
    throw new Error('Keep File for Days must be a whole number from 1 to 365.');
  }
  if (typeof directDownload !== 'boolean')
    throw new Error('Choose whether to download directly.');
  const password = options.password?.trim() ? options.password : undefined;
  if (password?.trim() === key)
    throw new Error(
      'Choose a download password different from your upload token.'
    );
  const logoUri = options.logoUrl?.trim() || undefined;
  if (logoUri) {
    const url = URL.canParse(logoUri) ? new URL(logoUri) : null;
    if (
      !url ||
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      /[\s\\]/.test(logoUri)
    ) {
      throw new Error('Enter an absolute HTTPS logo URL without credentials.');
    }
  }
  const length = file.data.length;
  const upload = ticket(
    await request({
      url: gateway + 'reserve',
      key,
      operation: 'File reservation',
      body: {
        fileName,
        length,
        daysToExpire: keepForDays,
        password,
        logoUri,
        whiteLabelId: directDownload ? undefined : 'FileFerry',
      },
    })
  );
  const { base, objectId } = upload;
  const digest = createHash('sha256');
  for (let offset = 0; offset < length; offset += chunkSize) {
    const chunk = file.data.subarray(offset, offset + chunkSize);
    digest.update(chunk);
    await request({
      url: base + 'part',
      key: upload.key,
      operation: 'Part upload',
      body: {
        objectId,
        offset,
        data: chunk.toString('base64'),
      },
    });
  }
  const { hash } = await request({
    url: base + 'hash',
    key: upload.key,
    operation: 'Hash verification',
    body: { objectId },
  });
  if (typeof hash !== 'string' || hash.toLowerCase() !== digest.digest('hex')) {
    throw new Error('SHA-256 verification failed. The file was not published.');
  }
  const { downloadUri } = await request({
    url: base + 'finish',
    key: upload.key,
    operation: 'File publication',
    body: { objectId },
  });
  if (
    typeof downloadUri !== 'string' ||
    downloadUri !== base + 'download?id=' + objectId
  ) {
    throw new Error('FileFerry returned an unexpected download URL.');
  }
  return { downloadUrl: downloadUri, fileName, fileSize: length, keepForDays };
}

export const fileFerryClient = { getCredits, shareFile };

type Json = Record<string, unknown>;

type RequestOptions = {
  url: string;
  key: string;
  operation: string;
  body?: Json;
};

type ShareOptions = {
  file: { filename: string; data: Buffer };
  fileName?: string;
  keepForDays?: number;
  directDownload?: boolean;
  password?: string;
  logoUrl?: string;
};
