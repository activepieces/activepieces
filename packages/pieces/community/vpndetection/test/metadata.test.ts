import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, test } from 'vitest';
import { vpndetection } from '../src/index';
import { PIECE_VERSION } from '../src/lib/common';

describe('piece metadata', () => {
  const actions = Object.values(vpndetection.actions());

  test('two read-only actions, each with an outputSchema and aiMetadata', () => {
    expect(actions.map((a) => a.name).sort()).toEqual(['lookup_ip', 'lookup_ips']);
    for (const action of actions) {
      expect(action.outputSchema, action.name).toBeDefined();
      expect(action.aiMetadata?.description, action.name).toBeTruthy();
      expect(action.aiMetadata?.idempotent, action.name).toBe(true);
      expect(action.classification, action.name).toBe('READ');
    }
  });

  test("Lookup IP's output and AI hint name every proxy flag the API answers", () => {
    const lookupIp = actions.find((a) => a.name === 'lookup_ip');
    const keys = lookupIp?.outputSchema?.fields.map((field) => field.key);
    const proxyFlags = ['is_resproxy', 'is_dcproxy', 'is_mobproxy', 'is_ispproxy', 'is_pubproxy'];
    expect(keys).toEqual(expect.arrayContaining(proxyFlags));
    const hint = lookupIp?.aiMetadata?.description;
    expect(hint).toContain('five proxy flags (residential, datacenter, mobile, ISP, public)');
  });

  test("the User-Agent's version is package.json's", () => {
    const pkg = JSON.parse(readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8')) as { version: string };
    expect(PIECE_VERSION).toBe(pkg.version);
  });
});
