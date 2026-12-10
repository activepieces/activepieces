import { describe, expect, it } from 'vitest';

import { secretDetector } from '@/features/chat/lib/secret-detector';

// Fake keys are assembled at runtime so no real-looking secret sits in the source.
const fake = (...parts: string[]) => parts.join('');
const x = (n: number) => 'x'.repeat(n);
const X = (n: number) => 'X'.repeat(n);
const mixed = (n: number) => 'x1'.repeat(Math.ceil(n / 2)).slice(0, n);

describe('secretDetector.containsSecret', () => {
  describe('flags text that looks like a key', () => {
    it.each([
      ['OpenAI sk-', fake('sk', '-', x(40))],
      ['OpenAI sk-proj-', fake('sk', '-proj-', x(40))],
      ['Anthropic sk-ant-', fake('sk', '-ant-', 'api03-', x(40))],
      ['AWS AKIA', fake('AK', 'IA', X(16))],
      ['AWS ASIA', fake('AS', 'IA', X(16))],
      ['Google AIza', fake('AI', 'za', x(35))],
      ['GitHub ghp_', fake('gh', 'p_', x(36))],
      ['GitHub github_pat_', fake('github', '_pat_', x(60))],
      ['Slack xoxb-', fake('xo', 'xb-', '1234567890-', x(24))],
      ['Stripe sk_live_', fake('sk', '_live_', x(24))],
      ['Stripe rk_test_', fake('rk', '_test_', x(24))],
      ['SendGrid SG.', fake('S', 'G.', x(22), '.', x(43))],
      ['JWT', fake('ey', 'J', x(20), '.', 'ey', 'J', x(20), '.', x(20))],
      [
        'PEM private key',
        fake('-----BEGIN ', 'RSA PRIVATE', ' KEY-----\nMIIE', x(20)),
      ],
      ['api_key=', fake('api', '_key=', mixed(32))],
      ['apiKey: "..."', fake('apiKey', ': "', mixed(32), '"')],
      ['password =', fake('password', ' = ', mixed(24))],
    ])('%s', (_name, secret) => {
      expect(secretDetector.containsSecret(secret)).toBe(true);
    });

    it('finds a key inside a sentence', () => {
      const text = `here is my key ${fake('sk', '-', x(40))} can you use it?`;
      expect(secretDetector.containsSecret(text)).toBe(true);
    });
  });

  describe('ignores normal text', () => {
    it.each([
      ['empty', ''],
      [
        'sentence',
        'Create a flow that sends me a Slack message every morning.',
      ],
      ['UUID', 'Run 3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b failed'],
      [
        'long URL',
        'See https://www.activepieces.com/docs/install/configuration/environment-variables#queue-settings',
      ],
      ['git SHA', 'Fixed in commit 9dde75de3eb4a1f2c3d4e5f60718293a4b5c6d7e'],
      ['bare sk- prefix', 'my key starts with sk-'],
      ['short token value', 'token: abc'],
      ['hyphenated word', 'risk-management-plan-for-the-quarter'],
      [
        'env lookup in code',
        'const apiKey = process.env.OPENAI_API_KEY;\nconst password = process.env.DATABASE_PASSWORD;',
      ],
      [
        'function call in code',
        'const token = await getAccessTokenForCurrentUser();',
      ],
      ['template placeholder', 'api_key: "{{connection.apiKey}}"'],
    ])('%s', (_name, text) => {
      expect(secretDetector.containsSecret(text)).toBe(false);
    });
  });
});
