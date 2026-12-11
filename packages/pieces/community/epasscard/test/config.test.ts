import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { epassCardConfig } from '../src/lib/common/config';

afterEach(() => vi.unstubAllEnvs());

describe('base url', () => {
  test('uses the dev host when EPASSCARD_ENV is not set', () => {
    vi.stubEnv('EPASSCARD_ENV', '');
    expect(epassCardConfig.resolveBaseUrl()).toBe('https://dev-api.epasscard.com');
  });

  test('uses the production host only when EPASSCARD_ENV is production', () => {
    vi.stubEnv('EPASSCARD_ENV', 'production');
    expect(epassCardConfig.resolveBaseUrl()).toBe('https://api.epasscard.com');
  });

  test('falls back to the dev host for any other value', () => {
    vi.stubEnv('EPASSCARD_ENV', 'staging');
    expect(epassCardConfig.resolveBaseUrl()).toBe('https://dev-api.epasscard.com');
  });
});

describe('api urls', () => {
  test('build every endpoint from the resolved host', () => {
    vi.stubEnv('EPASSCARD_ENV', '');
    const { apiUrls } = epassCardConfig;
    expect(apiUrls.userData()).toBe('https://dev-api.epasscard.com/api/public/v1/get-user-data');
    expect(apiUrls.passTemplates()).toBe('https://dev-api.epasscard.com/api/public/v1/get-pass-templates');
    expect(apiUrls.passFields({ templateUid: 't-1' })).toBe('https://dev-api.epasscard.com/api/public/v1/pass-fields/t-1');
    expect(apiUrls.stampCards()).toBe('https://dev-api.epasscard.com/api/public/v2/stamp-cards');
    expect(apiUrls.stampCard({ templateUid: 't-1' })).toBe('https://dev-api.epasscard.com/api/public/v2/stamp-cards/t-1');
    expect(apiUrls.hooks()).toBe('https://dev-api.epasscard.com/api/public/v2/hooks');
    expect(apiUrls.hookById({ hookId: 'h-1' })).toBe('https://dev-api.epasscard.com/api/public/v2/hooks/h-1');
    expect(apiUrls.hooksSample()).toBe('https://dev-api.epasscard.com/api/public/v2/hooks/sample');
    expect(apiUrls.passSearch()).toBe('https://dev-api.epasscard.com/api/public/v2/passes/search');
    expect(apiUrls.createWalletPasses({ templateUid: 't-1' })).toBe(
      'https://dev-api.epasscard.com/api/public/v2/create-wallet-passes/t-1',
    );
    expect(apiUrls.updateSinglePass()).toBe('https://dev-api.epasscard.com/api/public/v1/update-single-pass');
    expect(apiUrls.passStatus({ passUid: 'p-1' })).toBe('https://dev-api.epasscard.com/api/public/v1/pass-status/p-1');
    expect(apiUrls.passExpire({ passUid: 'p-1' })).toBe('https://dev-api.epasscard.com/api/public/v1/pass-expire/p-1');
    expect(apiUrls.sendPassNotification({ passUid: 'p-1' })).toBe(
      'https://dev-api.epasscard.com/api/public/v1/send-pass-notification/p-1',
    );
    expect(apiUrls.createStampPass({ templateUid: 't-1' })).toBe(
      'https://dev-api.epasscard.com/api/public/v2/stamp-cards/t-1/passes',
    );
    expect(apiUrls.stampPass({ pass: 'p-1' })).toBe('https://dev-api.epasscard.com/api/public/v2/stamp-passes/p-1');
    expect(apiUrls.stampPassStamp({ pass: 'p-1' })).toBe(
      'https://dev-api.epasscard.com/api/public/v2/stamp-passes/p-1/stamp',
    );
    expect(apiUrls.stampPassRedeem({ pass: 'p-1' })).toBe(
      'https://dev-api.epasscard.com/api/public/v2/stamp-passes/p-1/redeem',
    );
    expect(apiUrls.stampPassUnstamp({ pass: 'p-1' })).toBe(
      'https://dev-api.epasscard.com/api/public/v2/stamp-passes/p-1/unstamp',
    );
    expect(apiUrls.stampPassReset({ pass: 'p-1' })).toBe(
      'https://dev-api.epasscard.com/api/public/v2/stamp-passes/p-1/reset',
    );
  });

  test('encode path values so a slash or space cannot change the path', () => {
    vi.stubEnv('EPASSCARD_ENV', '');
    expect(epassCardConfig.apiUrls.stampPassStamp({ pass: 'card 7/../x' })).toBe(
      'https://dev-api.epasscard.com/api/public/v2/stamp-passes/card%207%2F..%2Fx/stamp',
    );
  });
});

describe('piece version', () => {
  test('matches the version in package.json', () => {
    const packageJson = JSON.parse(readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    expect(epassCardConfig.pieceVersion).toBe(packageJson.version);
  });
});

describe('url strings stay in config.ts', () => {
  test('no other source file contains an EpassCard host or API path', () => {
    const sourceFolder = path.join(__dirname, '..', 'src');
    const sourceFiles = readdirSync(sourceFolder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.ts') && entry.name !== 'config.ts')
      .map((entry) => path.join(entry.parentPath, entry.name));
    expect(sourceFiles.length).toBeGreaterThan(0);
    for (const sourceFile of sourceFiles) {
      const content = readFileSync(sourceFile, 'utf8');
      expect(content, sourceFile).not.toMatch(/epasscard\.com/);
      expect(content, sourceFile).not.toMatch(/\/api\/public\//);
    }
  });
});
