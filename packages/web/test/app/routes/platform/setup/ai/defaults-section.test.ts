/**
 * @vitest-environment jsdom
 */
import { AiToolCapability, ApEdition } from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { defaultsJobs } from '@/app/routes/platform/setup/ai/providers-tab/defaults-section';

describe('defaultsJobs.forEdition', () => {
  it('shows the web search and images rows in the community edition', () => {
    expect(defaultsJobs.forEdition(ApEdition.COMMUNITY)).toEqual([
      AiToolCapability.WEB_SEARCH,
      AiToolCapability.IMAGE_GENERATION,
    ]);
  });

  it('shows every job outside the community edition', () => {
    expect(defaultsJobs.forEdition(ApEdition.ENTERPRISE)).toEqual([
      AiToolCapability.WEB_SEARCH,
      AiToolCapability.IMAGE_GENERATION,
      AiToolCapability.WEB_SCRAPING,
      AiToolCapability.EMBEDDINGS,
    ]);
  });
});
