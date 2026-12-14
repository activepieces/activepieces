import { describe, expect, it } from 'vitest';

import { lockedHtmlPage } from '@/app/routes/chat-with-ai/components/previews/locked-html-page';

describe('lockedHtmlPage', () => {
  it('keeps hostile html inside a sandboxed srcdoc attribute', () => {
    const page = lockedHtmlPage(
      '"><script>alert(1)</script><p a="&',
      'Preview" onload="x',
    );
    expect(page).toContain('sandbox=""');
    expect(page).toContain("script-src 'none'");
    expect(page).not.toContain('<script>');
    expect(page).not.toContain('onload="x');
  });
});
