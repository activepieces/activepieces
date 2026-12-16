import { randomInt } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { APIRequestContext, APIResponse } from '@playwright/test';
import { e2eApi, E2eSession } from '../../../fixtures/api';
import { expect, test } from '../../../fixtures/platform-pieces';
import privateEcho from '../../../fixtures/templates/private-echo.json';
import { BuilderPage } from '../../../pages/builder.page';

test.describe('Piece isolation', { tag: ['@feature:pieces', '@platform-state'] }, () => {
  test.describe.configure({ timeout: 180_000 });

  test('a piece that fails to install does not stop the next piece install or its flow', async ({ page, request, session, privatePiece }) => {
    const failed = await installArchive({
      request,
      session,
      pieceName: BROKEN_PIECE.name,
      pieceVersion: BROKEN_PIECE.version,
      archive: gzipTar([{ name: PACKAGE_JSON, content: Buffer.from(JSON.stringify(BROKEN_PIECE.packageJson)) }]),
    });
    expect(failed.status()).toBe(400);
    expect(await failed.json(), 'The upload must fail in the install, not in the request validation').toMatchObject({
      code: 'ENGINE_OPERATION_FAILURE',
      params: { message: expect.stringContaining(BROKEN_PIECE.unresolvableDependency) },
    });
    expect(await e2eApi.callApiStatus({
      request,
      session,
      method: 'GET',
      path: `/api/v1/pieces/${BROKEN_PIECE.name}?projectId=${session.projectId}`,
    })).toBe(404);

    const freshVersion = `0.0.${Date.now()}`;
    const installed = await installArchive({
      request,
      session,
      pieceName: privatePiece.name,
      pieceVersion: freshVersion,
      archive: withVersion({ archive: privatePiece.archive.buffer, version: freshVersion }),
    });
    expect(installed.status(), `A new piece did not install after the failed one: ${await installed.text()}`).toBe(201);
    expect(await privatePiece.trackInstalled()).toMatchObject({ name: privatePiece.name, version: freshVersion });

    const { webhookUrl } = await privatePiece.seedFlow({ template: privateEcho });
    const value = randomInt(1, 1_000_000);
    await new BuilderPage(page).expectSyncWebhookResponse({
      url: `${webhookUrl}/sync?value=${value}`,
      expected: { message: 'custom-piece-works', value: String(value) },
    });
  });
});

async function installArchive({ request, session, pieceName, pieceVersion, archive }: {
  request: APIRequestContext;
  session: E2eSession;
  pieceName: string;
  pieceVersion: string;
  archive: Buffer;
}): Promise<APIResponse> {
  return request.post('/api/v1/pieces', {
    headers: { Authorization: `Bearer ${session.token}` },
    timeout: INSTALL_TIMEOUT_MS,
    multipart: {
      packageType: 'ARCHIVE',
      scope: 'PLATFORM',
      pieceName,
      pieceVersion,
      pieceArchive: { name: `${pieceName}-${pieceVersion}.tgz`, mimeType: 'application/gzip', buffer: archive },
    },
  });
}

function withVersion({ archive, version }: { archive: Buffer; version: string }): Buffer {
  return gzipTar(readTar(gunzipSync(archive)).map((entry) => entry.name === PACKAGE_JSON
    ? { name: entry.name, content: Buffer.from(JSON.stringify({ ...JSON.parse(entry.content.toString('utf8')), version })) }
    : entry));
}

function readTar(tar: Buffer): TarEntry[] {
  const entries: TarEntry[] = [];
  let offset = 0;
  while (offset + TAR_BLOCK <= tar.length && tar[offset] !== 0) {
    const name = readTarField({ tar, start: offset, length: 100 });
    const size = parseInt(readTarField({ tar, start: offset + 124, length: 12 }), 8);
    entries.push({ name, content: tar.subarray(offset + TAR_BLOCK, offset + TAR_BLOCK + size) });
    offset += TAR_BLOCK + Math.ceil(size / TAR_BLOCK) * TAR_BLOCK;
  }
  return entries;
}

function readTarField({ tar, start, length }: { tar: Buffer; start: number; length: number }): string {
  return tar.toString('utf8', start, start + length).split('\0')[0].trim();
}

function gzipTar(entries: TarEntry[]): Buffer {
  return gzipSync(Buffer.concat([...entries.flatMap(tarBlocks), Buffer.alloc(2 * TAR_BLOCK)]));
}

function tarBlocks({ name, content }: TarEntry): Buffer[] {
  const header = Buffer.alloc(TAR_BLOCK);
  header.write(name, 0, 100, 'utf8');
  header.write('0000644\0', 100, 8, 'utf8');
  header.write(`${content.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'utf8');
  header.write('0', 156, 1, 'utf8');
  header.write('ustar\0', 257, 6, 'utf8');
  header.write('00', 263, 2, 'utf8');
  header.fill(' ', 148, 156);
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'utf8');
  return [header, content, Buffer.alloc((TAR_BLOCK - (content.length % TAR_BLOCK)) % TAR_BLOCK)];
}

const PACKAGE_JSON = 'package/package.json';
const TAR_BLOCK = 512;
const INSTALL_TIMEOUT_MS = 120_000;
const BROKEN_PIECE = {
  name: 'e2e-broken-piece',
  version: '0.0.1',
  unresolvableDependency: 'some-internal-package',
  packageJson: {
    name: 'e2e-broken-piece',
    version: '0.0.1',
    main: './src/index.js',
    dependencies: { 'some-internal-package': 'workspace:*' },
  },
};

type TarEntry = { name: string; content: Buffer };
