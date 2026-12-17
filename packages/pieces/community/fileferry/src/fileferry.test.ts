import { createHash } from 'node:crypto';
import { afterEach, expect, test, vi } from 'vitest';
import { fileFerry } from './index';
import { fileFerryClient } from './lib/client';

const token = 'example-upload-token';
const base = 'https://demo.ephemeral-files.appcache.net/v1/files/';
const file = { filename: 'report.csv', data: Buffer.from('name,qty\na,5\n') };
const ticket = {
  satelliteToken: 'upload-ticket',
  objectId: 'report-1',
  satelliteUriToUploadParts: base + 'part',
  satelliteUriToCalculateHash: base + 'hash',
  satelliteUriToFinishUpload: base + 'finish',
};

function reply(fields: Record<string, unknown>) {
  return Response.json({ success: true, ...fields });
}

afterEach(() => {
  vi.restoreAllMocks();
});

test('exposes both actions and returns only the two credit balances', async () => {
  expect(fileFerry.getAction('get_credits')?.displayName).toBe('Get Credits');
  expect(fileFerry.getAction('share_file')?.displayName).toBe('Share File');
  const balance = { remainingStorageByteDays: 0, remainingBandwidthBytes: 320 };
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(reply({ ...balance, extra: 'ignored' }));
  await expect(fileFerryClient.getCredits(token)).resolves.toEqual(balance);
  expect(fetch).toHaveBeenCalledWith(
    'https://gateway.ephemeral-files.appcache.net/v1/files/quota',
    expect.objectContaining({
      method: 'GET',
      headers: expect.objectContaining({ 'X-Api-Key': token }),
    })
  );
});

test('sends only the upload ticket to the satellite and verifies each byte before finishing', async () => {
  const data = Buffer.alloc(4 * 1024 * 1024 + 17, 42);
  const hash = createHash('sha256').update(data).digest('hex');
  const downloadUrl = base + 'download?id=' + ticket.objectId;
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(reply(ticket))
    .mockResolvedValueOnce(reply({}))
    .mockResolvedValueOnce(reply({}))
    .mockResolvedValueOnce(reply({ hash }))
    .mockResolvedValueOnce(reply({ downloadUri: downloadUrl }))
    .mockRejectedValue(new Error('Unexpected request'));
  const options = {
    file: { ...file, data },
    keepForDays: 365,
    directDownload: false,
    password: 'guest',
    logoUrl: 'https://example.org/logo.svg',
  };
  await expect(fileFerryClient.shareFile({ token, options })).resolves.toEqual({
    fileName: file.filename,
    fileSize: data.length,
    keepForDays: 365,
    downloadUrl,
  });
  const calls = fetch.mock.calls;
  expect(calls.map(([url]) => String(url).split('/').pop())).toEqual([
    'reserve',
    'part',
    'part',
    'hash',
    'finish',
  ]);
  for (const [index, [, request]] of calls.entries()) {
    expect(request?.redirect).toBe('error');
    expect(request?.headers).toMatchObject({
      'X-Api-Key': index === 0 ? token : ticket.satelliteToken,
    });
  }
  expect(JSON.parse(String(calls[0][1]?.body))).toMatchObject({
    daysToExpire: 365,
    password: 'guest',
    logoUri: options.logoUrl,
    whiteLabelId: 'FileFerry',
  });
  const chunks = calls
    .slice(1, 3)
    .map(([, req]) => JSON.parse(String(req?.body)));
  expect(chunks.map((part) => part.offset)).toEqual([0, 4194304]);
  expect(
    Buffer.concat(
      chunks.map((part) => Buffer.from(part.data, 'base64'))
    ).equals(data)
  ).toBe(true);
});

test('omits blank passwords and stops on a hash mismatch', async () => {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(reply(ticket))
    .mockResolvedValueOnce(reply({}))
    .mockResolvedValueOnce(reply({ hash: 'bad' }))
    .mockRejectedValue(new Error('Unexpected request'));
  await expect(
    fileFerryClient.shareFile({ token, options: { file, password: '  ' } })
  ).rejects.toThrow('SHA-256');
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({
    fileName: file.filename,
    length: file.data.length,
    daysToExpire: 1,
    whiteLabelId: 'FileFerry',
  });
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('Direct Download defaults to off and can be explicitly enabled', async () => {
  const action = fileFerry.getAction('share_file');
  expect(action?.props['directDownload'].defaultValue).toBe(false);
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(null, { status: 402 }));
  await expect(
    fileFerryClient.shareFile({
      token,
      options: { file, directDownload: true },
    })
  ).rejects.toThrow('Insufficient');
  expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).not.toHaveProperty(
    'whiteLabelId'
  );
});

test('rejects a different upload destination before sending any bytes', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    reply({
      ...ticket,
      satelliteUriToUploadParts: 'https://example.org/v1/files/part',
    })
  );
  await expect(
    fileFerryClient.shareFile({ token, options: { file } })
  ).rejects.toThrow('destination');
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('rejects invalid inputs before reserving storage', async () => {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockRejectedValue(new Error('Unexpected request'));
  for (const values of [
    { keepForDays: 0 },
    { keepForDays: 366 },
    { keepForDays: 1.1 },
    { password: token },
    { fileName: '../secret' },
    { logoUrl: 'http://example.org' },
  ]) {
    await expect(
      fileFerryClient.shareFile({ token, options: { file, ...values } })
    ).rejects.toThrow();
  }
  expect(fetch).not.toHaveBeenCalled();
});

test('keeps provider diagnostics out of errors', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(token, { status: 401 })
  );
  await expect(fileFerryClient.getCredits(token)).rejects.toThrow(
    'Credit check denied. Check your FileFerry token and permissions.'
  );
});
