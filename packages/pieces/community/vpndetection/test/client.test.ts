import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, globalAgent, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { send, usesEnvProxy } from '../src/lib/client';

const folder = mkdtempSync(path.join(tmpdir(), 'vpndetection-client-'));
const seen: string[] = [];
let server: Server;
let url: string;

// A server that made its own certificate, as somebody between Activepieces and the API would.
beforeAll(async () => {
  const [key, cert] = [path.join(folder, 'key.pem'), path.join(folder, 'cert.pem')];
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=DNS:localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (request, response) => {
    seen.push(String(request.headers.authorization));
    response.setHeader('content-type', 'application/json');
    response.end('{"is_vpn":false}');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `https://localhost:${(server.address() as AddressInfo).port}/8.8.8.8`;
});

afterAll(() => {
  delete globalAgent.options.rejectUnauthorized;
  vi.unstubAllEnvs();
  server.close();
  rmSync(folder, { recursive: true });
});

test('refuses a certificate nobody vouches for, though the process is set to take any, and never sends it the key', async () => {
  vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');
  globalAgent.options.rejectUnauthorized = false;
  expect(await (await fetch(url, { headers: { Authorization: 'the setting holds' } })).json()).toEqual({ is_vpn: false });
  await expect(send(url, { method: 'GET', headers: { Authorization: 'Bearer test-key' } })).rejects.toThrow('VPNDetection could not be reached: ');
  expect(seen).toEqual(['the setting holds']);
});

test('takes the proxy from the environment wherever the process is told to', () => {
  expect(usesEnvProxy({ NODE_USE_ENV_PROXY: '1' }, [])).toBe(true);
  expect(usesEnvProxy({}, ['--use-env-proxy'])).toBe(true);
  expect(usesEnvProxy({ NODE_OPTIONS: '--max-old-space-size=512 --use-env-proxy' }, [])).toBe(true);
  expect(usesEnvProxy({ HTTPS_PROXY: 'http://127.0.0.1:3128', NODE_OPTIONS: '--no-warnings' }, [])).toBe(false);
});
