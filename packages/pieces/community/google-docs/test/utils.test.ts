import { describe, expect, it } from 'vitest';
import { googleDocsUtils } from '../src/lib/common/utils';

describe('googleDocsUtils.escapeDriveQueryLiteral', () => {
  it('leaves plain text unchanged', () => {
    expect(googleDocsUtils.escapeDriveQueryLiteral('Q3 budget')).toBe('Q3 budget');
  });

  it('escapes single quotes', () => {
    expect(googleDocsUtils.escapeDriveQueryLiteral("Talal's report")).toBe("Talal\\'s report");
  });

  it('escapes backslashes before quotes so the quote escape is not undone', () => {
    expect(googleDocsUtils.escapeDriveQueryLiteral("a\\'b")).toBe("a\\\\\\'b");
  });
});
