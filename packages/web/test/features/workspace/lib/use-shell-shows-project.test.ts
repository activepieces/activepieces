// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useShellShowsProject } from '@/features/workspace/lib/use-shell-shows-project';

const embed = vi.hoisted(() => ({ isEmbedded: false }));
vi.mock('@/components/providers/embed-provider', () => ({
  useEmbedding: () => ({ embedState: embed }),
}));

describe('useShellShowsProject', () => {
  afterEach(() => {
    embed.isEmbedded = false;
    vi.stubGlobal('innerWidth', 1440);
  });

  it('lets the shell header name the project on desktop', () => {
    const { result } = renderHook(() => useShellShowsProject());
    expect(result.current).toBe(true);
  });

  it('leaves the project in the page bar when embedded', () => {
    embed.isEmbedded = true;
    const { result } = renderHook(() => useShellShowsProject());
    expect(result.current).toBe(false);
  });

  it('leaves the project in the page bar on phones', () => {
    vi.stubGlobal('innerWidth', 390);
    const { result } = renderHook(() => useShellShowsProject());
    expect(result.current).toBe(false);
  });
});
