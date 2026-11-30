import { afterEach, describe, expect, test, vi } from 'vitest';
import { checkDeviceAction } from '../src/lib/actions/check-device';
import {
  checkDevicesAction,
  devicesOf,
} from '../src/lib/actions/check-devices';
import { checkChangesAction } from '../src/lib/actions/check-changes';
import { lookupCveAction } from '../src/lib/actions/lookup-cve';
import { breachspiderAuth } from '../src/lib/auth';
import { API_KEY, context, envelope, stubFetch } from './helpers';
import fixtures from './fixtures.json';

afterEach(() => vi.unstubAllGlobals());

describe('Check Device', () => {
  test('sends vendor, product and version with the Bearer key and summarizes a confirmed result', async () => {
    const seen = stubFetch(() => ({
      body: envelope({ results: [fixtures.resolved] }),
    }));
    const out = await checkDeviceAction.run(
      context({
        vendor: 'Moxa',
        product: 'EDS-518A',
        version: '3.5',
        asset_id: 'SWITCH-01',
        confirmed_only: true,
      })
    );
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe(
      'https://breachspider.com/api/v1/assets/correlate-cves'
    );
    expect(seen[0].method).toBe('POST');
    expect(seen[0].headers.get('authorization')).toBe(`Bearer ${API_KEY}`);
    expect(seen[0].body).toMatchObject({
      assets: [
        {
          asset_id: 'SWITCH-01',
          vendor: 'Moxa',
          product: 'EDS-518A',
          version: '3.5',
        },
      ],
      options: { confirmed_only: true, known_exploited_only: false },
    });
    expect(out.assessment).toBe('affected');
    expect(out.confirmed_cves).toBe(3);
    const first = out.cves.find((c) => c.cve_id === 'CVE-2024-9137');
    expect(first?.fix_action).toContain('3.11.2');
    expect(first?.vendor_advisories.length).toBeGreaterThan(0);
    expect(out.result_hash).toMatch(/^sha256:/);
  });

  test('a family-only or unresolved match is needs_review, never clean', async () => {
    for (const fixture of [fixtures.family_only, fixtures.unresolved]) {
      stubFetch(() => ({ body: envelope({ results: [fixture] }) }));
      const out = await checkDeviceAction.run(
        context({ vendor: 'X', product: 'Y', version: '1' })
      );
      expect(out.assessment).toBe('needs_review');
      expect(out.assessment_note).toContain('not a clean result');
      vi.unstubAllGlobals();
    }
  });

  test('API errors carry the BreachSpider code and message', async () => {
    stubFetch(() => ({
      status: 403,
      body: {
        error: {
          code: 'TRIAL_SCOPE',
          message: 'Trial keys can call correlate-cves only.',
        },
      },
    }));
    await expect(
      checkDeviceAction.run(
        context({ vendor: 'Moxa', product: 'EDS-518A', version: '3.5' })
      )
    ).rejects.toThrow(
      'BreachSpider device check failed (403 TRIAL_SCOPE): Trial keys can call correlate-cves only.'
    );
  });

  test('requires a version', async () => {
    const seen = stubFetch(() => ({ body: {} }));
    await expect(
      checkDeviceAction.run(
        context({ vendor: 'Moxa', product: 'EDS-518A', version: ' ' })
      )
    ).rejects.toThrow('Version is required.');
    expect(seen).toHaveLength(0);
  });
});

describe('Check Devices', () => {
  test('counts assessments across devices', async () => {
    stubFetch(() => ({
      body: envelope({ results: [fixtures.resolved, fixtures.unresolved] }),
    }));
    const out = await checkDevicesAction.run(
      context({
        devices: [
          { vendor: 'Moxa', product: 'EDS-518A', version: '3.5' },
          { vendor: 'Acme', product: 'Widget', version: '1' },
        ],
      })
    );
    expect(out).toMatchObject({
      devices_checked: 2,
      affected: 1,
      needs_review: 1,
      no_confirmed_cves: 0,
    });
  });

  test('validates the device list before sending anything', () => {
    expect(() => devicesOf([])).toThrow('at least one device');
    expect(() => devicesOf([{ vendor: 'Moxa', product: 'EDS-518A' }])).toThrow(
      'Device 1 needs'
    );
    expect(() =>
      devicesOf(
        Array.from({ length: 26 }, () => ({
          vendor: 'a',
          product: 'b',
          version: '1',
        }))
      )
    ).toThrow('At most 25');
    expect(
      devicesOf([{ vendor: 'a', product: 'b', version: '1' }])[0].asset_id
    ).toBe('DEVICE-1');
  });
});

describe('Check for Changes', () => {
  test('sends the earlier hashes to the check endpoint', async () => {
    const seen = stubFetch(() => ({
      body: envelope({
        results: [{ asset_id: 'SWITCH-01', changed: false }],
        changed: [],
      }),
    }));
    const out = await checkChangesAction.run(
      context({
        devices: [
          {
            asset_id: 'SWITCH-01',
            vendor: 'Moxa',
            product: 'EDS-518A',
            version: '3.5',
            result_hash: 'sha256:abc',
          },
        ],
      })
    );
    expect(seen[0].path).toBe('/api/v1/assets/correlate-cves/check');
    expect(seen[0].body).toEqual({
      assets: [
        {
          asset_id: 'SWITCH-01',
          vendor: 'Moxa',
          product: 'EDS-518A',
          version: '3.5',
          result_hash: 'sha256:abc',
        },
      ],
    });
    expect(out).toMatchObject({ changed: [] });
  });
});

describe('Look Up CVE', () => {
  test('normalizes the id and rejects anything that is not a CVE id', async () => {
    const seen = stubFetch(() => ({
      body: envelope({ cve_id: 'CVE-2024-9137' }),
    }));
    await lookupCveAction.run(context({ cve_id: ' cve-2024-9137 ' }));
    expect(seen[0].path).toBe('/api/v1/cves/CVE-2024-9137');
    await expect(
      lookupCveAction.run(context({ cve_id: '../health' }))
    ).rejects.toThrow('is not a CVE id');
    expect(seen).toHaveLength(1);
  });
});

describe('API key check', () => {
  const validate = (
    breachspiderAuth as unknown as {
      validate: (p: {
        auth: unknown;
      }) => Promise<{ valid: boolean; error?: string }>;
    }
  ).validate;

  test('a refused key is reported as invalid', async () => {
    stubFetch(() => ({
      status: 401,
      body: { error: { code: 'UNAUTHORIZED', message: 'Invalid API key' } },
    }));
    expect(await validate({ auth: 'bs_live_wrong' })).toMatchObject({
      valid: false,
    });
  });

  test('an accepted key is valid', async () => {
    const seen = stubFetch(() => ({ body: envelope({ status: 'ok' }) }));
    expect(await validate({ auth: API_KEY })).toEqual({ valid: true });
    expect(seen[0].path).toBe('/api/v1/health');
  });
});
