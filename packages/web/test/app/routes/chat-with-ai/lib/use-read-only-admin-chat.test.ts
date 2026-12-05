// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  shell: 'platform' as string,
  server: undefined as { disabledTools: string[] | null } | undefined,
  projects: [] as unknown[],
}));

vi.mock('@/features/projects', () => ({
  projectCollectionUtils: { useAll: () => ({ data: mocks.projects }) },
}));
vi.mock('@/lib/shell-handle', () => ({
  useShellHandle: () => ({ shell: mocks.shell }),
}));
vi.mock('@/app/routes/platform/setup/mcp/platform-mcp-hooks', () => ({
  platformMcpHooks: {
    usePlatformMcpServer: () => ({ data: mocks.server }),
  },
}));

import { useReadOnlyAdminChat } from '@/app/routes/chat-with-ai/lib/use-read-only-admin-chat';

const WRITE = 'ap_platform_write';
const READ = 'ap_platform_read';

describe('useReadOnlyAdminChat', () => {
  it.each([
    ['no projects, write off', 'platform', 0, [WRITE], 'read-only'],
    ['no projects, reads off', 'platform', 0, [READ], 'no-reads'],
    ['no projects, both off', 'platform', 0, [READ, WRITE], 'nothing'],
    ['a project, write off', 'platform', 1, [WRITE], null],
  ])('%s', (_name, shell, projectCount, disabledTools, expected) => {
    mocks.shell = shell;
    mocks.projects = Array.from({ length: projectCount }, () => ({}));
    mocks.server = disabledTools && { disabledTools };
    const { result } = renderHook(() => useReadOnlyAdminChat());
    expect(result.current).toBe(expected);
  });
});
