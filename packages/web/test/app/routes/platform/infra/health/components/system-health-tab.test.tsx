/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-unnecessary-act */
import {
  ApEdition,
  GetSystemHealthChecksResponse,
  ReleaseFeedStatus,
} from '@activepieces/shared';
import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const versions = vi.hoisted(() => ({
  running: '0.88.1',
  staleFlag: '0.88.0',
}));

const systemHealthMock = vi.hoisted(() => ({
  data: undefined as GetSystemHealthChecksResponse | undefined,
}));

vi.mock('i18next', () => ({ t: (key: string) => key }));

vi.mock('lucide-react', () => ({
  Boxes: () => null,
  Cpu: () => null,
  ExternalLink: () => null,
  GitCompareArrows: () => null,
  HardDrive: () => null,
  Info: () => null,
  MemoryStick: () => null,
  Package: () => null,
  Server: () => null,
}));

vi.mock(
  '@/app/routes/platform/infra/health/components/daily-health-strip',
  () => ({ DailyHealthStrip: () => null }),
);

vi.mock('@/features/platform-admin', () => ({
  healthQueries: {
    useSystemHealth: () => ({ data: systemHealthMock.data, isPending: false }),
  },
}));

const editionMock = vi.hoisted(() => ({ value: '' }));

vi.mock('@/hooks/flags-hooks', () => ({
  flagsHooks: {
    useFlag: (flagId: string) => ({
      data: flagId === 'EDITION' ? editionMock.value : versions.staleFlag,
    }),
  },
}));

// eslint-disable-next-line import/first
import { SystemHealthTab } from '@/app/routes/platform/infra/health/components/system-health-tab';

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('SystemHealthTab version row', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const readTabText = (
    current: string,
    feed: Partial<FeedFields> = { latestVersion: versions.running },
  ) => {
    systemHealthMock.data = buildHealth({ current, ...feed });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root!.render(<SystemHealthTab onSeeRuns={() => {}} />);
    });
    return container.textContent ?? '';
  };

  beforeEach(() => {
    editionMock.value = ApEdition.COMMUNITY;
  });

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    container = null;
    root = null;
  });

  it('renders the release from the health payload, never the cached flag', () => {
    const text = readTabText(versions.running);

    expect(text).toContain(`Current ${versions.running}`);
    expect(text).not.toContain(`Current ${versions.staleFlag}`);
  });

  it('shows the full running tag on a hotfix build and still compares the base release', () => {
    const text = readTabText(versions.running, {
      latestVersion: versions.running,
      runningTag: `${versions.running}-hotfix.1`,
    });

    expect(text).toContain(`Current ${versions.running}-hotfix.1`);
    expect(text).not.toContain('Needs attention');
  });

  it('passes when the payload release matches the latest release', () => {
    const text = readTabText(versions.running);

    expect(text).not.toContain('Needs attention');
  });

  it('needs attention when the payload release is behind the latest release', () => {
    const text = readTabText(versions.staleFlag);

    expect(text).toContain(`Current ${versions.staleFlag}`);
    expect(text).toContain('Needs attention');
  });

  it('shows Unknown instead of passing when the release feed is unavailable', () => {
    const text = readTabText(versions.running, { latestVersion: null });

    expect(text).toContain('Latest Unknown');
    expect(text.match(/Unknown/g)).toHaveLength(2);
    expect(text).not.toContain('Needs attention');
  });

  it('shows Unknown instead of crashing when the latest version is not valid semver', () => {
    const text = readTabText(versions.running, { latestVersion: '0.094.0' });

    expect(text.match(/Unknown/g)).toHaveLength(1);
    expect(text).not.toContain('Needs attention');
  });

  it('shows a hotfix released on the running line', () => {
    const text = readTabText(versions.running, {
      latestVersion: versions.running,
      hotfixOnYourLine: `${versions.running}-hotfix.1`,
    });

    expect(text).toContain('Hotfix {tag} is available on your line');
  });

  it('shows Feed signature invalid and needs attention when the feed signature does not verify', () => {
    const text = readTabText(versions.running, {
      latestVersion: versions.running,
      releaseFeedStatus: ReleaseFeedStatus.SIGNATURE_INVALID,
    });

    expect(text).toContain('Feed signature invalid');
    expect(text).toContain('Needs attention');
    expect(text).toContain(`Latest ${versions.running}`);
  });

  it.each([
    ReleaseFeedStatus.OK,
    ReleaseFeedStatus.UNVERIFIED,
    ReleaseFeedStatus.UNREACHABLE,
  ])('keeps the Version row unchanged when the feed status is %s', (status) => {
    const text = readTabText(versions.running, {
      latestVersion: null,
      releaseFeedStatus: status,
    });

    expect(text).not.toContain('Feed signature invalid');
    expect(text).toContain('Latest Unknown');
    expect(text).not.toContain('Needs attention');
  });

  it('hides the version and release integrity rows on cloud edition', () => {
    editionMock.value = ApEdition.CLOUD;

    const text = readTabText(versions.staleFlag);

    expect(text).not.toContain('Current');
    expect(text).not.toContain('Needs attention');
    expect(text).not.toContain('Release Integrity');
    expect(text).toContain('Disk');
  });

  it('keeps the version row on enterprise edition', () => {
    editionMock.value = ApEdition.ENTERPRISE;

    const text = readTabText(versions.staleFlag);

    expect(text).toContain(`Current ${versions.staleFlag}`);
    expect(text).toContain('Needs attention');
  });
});

function buildHealth({
  current,
  latestVersion = null,
  hotfixOnYourLine = null,
  runningTag = current,
  releaseFeedStatus = ReleaseFeedStatus.OK,
}: { current: string } & Partial<FeedFields>): GetSystemHealthChecksResponse {
  return {
    latestVersion,
    hotfixOnYourLine,
    releaseFeedStatus,
    runningTag,
    appCpu: true,
    appRam: true,
    disk: true,
    workerCpu: true,
    workerRam: true,
    database: true,
    release: {
      current,
      workers: { total: 1, versionMismatched: 0, mismatchedVersions: [] },
    },
    backgroundMigrations: {
      pendingCount: 0,
      completedCount: 0,
      error: null,
      failedMigration: null,
    },
  };
}

type FeedFields = Pick<
  GetSystemHealthChecksResponse,
  'latestVersion' | 'hotfixOnYourLine' | 'runningTag' | 'releaseFeedStatus'
>;
