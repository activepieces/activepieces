import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeBucket, memoryStore, S3Call, triggerContext, uploaded } from './fake-bucket';

const s3 = vi.hoisted(() => ({ handle: vi.fn() }));

vi.mock('@aws-sdk/client-s3', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  S3: class {
    listObjectsV2 = (input: Record<string, unknown>) => s3.handle({ method: 'listObjectsV2', input });
  },
}));

import '../src/index';
import { newBackBlazeFileTrigger, newFileTriggerInternals } from '../src/lib/triggers/new-file';

let bucket: FakeBucket;

beforeEach(() => {
  bucket = new FakeBucket();
  s3.handle.mockImplementation((call: S3Call) => bucket.handle(call));
});

describe('New File over several polls', () => {
  it('starts one run for each file uploaded after turning on, in upload order', async () => {
    bucket.objects = [uploaded({ key: 'old.txt', at: '2026-01-01T10:00:00Z' })];
    const flow = await turnedOnFlow();
    expect(await flow.poll()).toEqual([]);
    bucket.objects.push(
      uploaded({ key: 'a.txt', at: '2026-01-02T10:00:05Z' }),
      uploaded({ key: 'z.txt', at: '2026-01-02T10:00:01Z' }),
    );
    expect(await flow.poll()).toEqual(['z.txt', 'a.txt']);
    expect(await flow.poll()).toEqual([]);
  });

  it('starts a run for the first file in an empty bucket', async () => {
    const flow = await turnedOnFlow();
    expect(await flow.poll()).toEqual([]);
    bucket.objects = [uploaded({ key: 'first.txt', at: '2026-01-02T10:00:00Z' })];
    expect(await flow.poll()).toEqual(['first.txt']);
    expect(await flow.poll()).toEqual([]);
  });

  it('catches a new file with the same second as the newest old file', async () => {
    bucket.objects = [uploaded({ key: 'old.txt', at: '2026-01-02T12:00:00Z' })];
    const flow = await turnedOnFlow();
    bucket.objects.push(uploaded({ key: 'new.txt', at: '2026-01-02T12:00:00Z' }));
    expect(await flow.poll()).toEqual(['new.txt']);
    expect(await flow.poll()).toEqual([]);
  });

  it('does not depend on the clock of the server', async () => {
    vi.useFakeTimers({ now: new Date('2030-01-01T00:00:00Z') });
    const flow = await turnedOnFlow();
    vi.useRealTimers();
    bucket.objects = [uploaded({ key: 'new.txt', at: '2026-01-02T12:00:00Z' })];
    expect(await flow.poll()).toEqual(['new.txt']);
  });

  it('catches a file uploaded into a page that was already read', async () => {
    bucket.pageSize = 2;
    bucket.objects = ['b', 'c', 'd', 'e'].map((key) => uploaded({ key, at: '2026-01-01T10:00:00Z' }));
    const flow = await turnedOnFlow();
    bucket.beforePage = (page) => {
      if (page === 1) {
        bucket.objects.push(
          uploaded({ key: 'a-early', at: '2026-01-02T10:00:00Z' }),
          uploaded({ key: 'z-late', at: '2026-01-02T10:00:30Z' }),
        );
        bucket.beforePage = undefined;
      }
    };
    expect(await flow.poll()).toEqual(['z-late']);
    expect(await flow.poll()).toEqual(['a-early']);
    expect(await flow.poll()).toEqual([]);
  });

  it('catches a file that shows up 23 hours late, once, but not one from before that', async () => {
    const flow = await turnedOnFlow();
    bucket.objects = [uploaded({ key: 'small.txt', at: '2026-01-02T11:00:00Z' })];
    expect(await flow.poll()).toEqual(['small.txt']);
    bucket.objects.push(
      uploaded({ key: 'video.mp4', at: '2026-01-01T12:00:00Z' }),
      uploaded({ key: 'too-old.mp4', at: '2026-01-01T10:59:59Z' }),
    );
    expect(await flow.poll()).toEqual(['video.mp4']);
    expect(await flow.poll()).toEqual([]);
  });

  it('fires again when a file is overwritten', async () => {
    bucket.objects = [uploaded({ key: 'report.csv', at: '2026-01-02T10:00:00Z' })];
    const flow = await turnedOnFlow();
    bucket.objects = [uploaded({ key: 'report.csv', at: '2026-01-02T10:05:00Z' })];
    expect(await flow.poll()).toEqual(['report.csv']);
    expect(await flow.poll()).toEqual([]);
  });

  it('does not fire old files after the newest file is deleted', async () => {
    bucket.objects = [
      uploaded({ key: 'a', at: '2026-01-01T10:00:00Z' }),
      uploaded({ key: 'b', at: '2026-01-02T10:00:00Z' }),
    ];
    const flow = await turnedOnFlow();
    bucket.objects = [uploaded({ key: 'a', at: '2026-01-01T10:00:00Z' })];
    expect(await flow.poll()).toEqual([]);
    bucket.objects.push(uploaded({ key: 'older.txt', at: '2026-01-01T09:00:00Z' }));
    expect(await flow.poll()).toEqual([]);
  });

  it('does not fire again when a file disappears and comes back unchanged', async () => {
    const flow = await turnedOnFlow();
    const report = uploaded({ key: 'report.csv', at: '2026-01-02T10:00:00Z' });
    bucket.objects = [report];
    expect(await flow.poll()).toEqual(['report.csv']);
    bucket.objects = [];
    expect(await flow.poll()).toEqual([]);
    bucket.objects = [report];
    expect(await flow.poll()).toEqual([]);
  });

  it('starts fresh when nothing was stored', async () => {
    bucket.objects = [uploaded({ key: 'old.txt', at: '2026-01-01T10:00:00Z' })];
    const flow = flowOn({ store: memoryStore({ initial: {} }).store });
    expect(await flow.poll()).toEqual([]);
    bucket.objects.push(uploaded({ key: 'new.txt', at: '2026-01-02T10:00:00Z' }));
    expect(await flow.poll()).toEqual(['new.txt']);
  });

  it('only watches the chosen folder', async () => {
    const flow = await turnedOnFlow({ folderPath: '/docs' });
    bucket.objects = [
      uploaded({ key: 'docs/a.txt', at: '2026-01-02T10:00:00Z' }),
      uploaded({ key: 'docs-old/b.txt', at: '2026-01-02T10:00:00Z' }),
    ];
    expect(await flow.poll()).toEqual(['docs/a.txt']);
  });

  it('loses nothing when one check fails', async () => {
    const flow = await turnedOnFlow();
    bucket.objects = [uploaded({ key: 'new.txt', at: '2026-01-02T10:00:00Z' })];
    bucket.failWith = { listObjectsV2: new Error('SlowDown') };
    await expect(flow.poll()).rejects.toThrow('SlowDown');
    bucket.failWith = {};
    expect(await flow.poll()).toEqual(['new.txt']);
  });
});

describe('New File when a flow is published', () => {
  it('keeps the checkpoint on a republish, so files uploaded meanwhile still fire', async () => {
    const flow = await turnedOnFlow();
    bucket.objects = [uploaded({ key: 'between.txt', at: '2026-01-02T10:00:00Z' })];
    await flow.republish();
    expect(await flow.poll()).toEqual(['between.txt']);
  });

  it('keeps the checkpoint on servers that turn the trigger off first on a republish', async () => {
    const flow = await turnedOnFlow();
    bucket.objects = [uploaded({ key: 'between.txt', at: '2026-01-02T10:00:00Z' })];
    await flow.turnOff();
    await flow.republish();
    expect(await flow.poll()).toEqual(['between.txt']);
  });

  it('starts fresh after an upgrade from the old version, without firing files already there', async () => {
    bucket.objects = [
      uploaded({ key: 'a.txt', at: '2026-01-01T10:00:00Z' }),
      uploaded({ key: 'z.txt', at: '2026-01-02T10:00:00Z' }),
    ];
    const { store, entries } = memoryStore({ initial: { [newFileTriggerInternals.LEGACY_KEY]: 'a.txt' } });
    const flow = flowOn({ store });
    await flow.republish();
    expect(entries.has(newFileTriggerInternals.LEGACY_KEY)).toBe(false);
    expect(await flow.poll()).toEqual([]);
    bucket.objects.push(uploaded({ key: 'b.txt', at: '2026-01-02T10:01:00Z' }));
    expect(await flow.poll()).toEqual(['b.txt']);
  });

  it('starts fresh when the flow is turned off and on again', async () => {
    const flow = await turnedOnFlow();
    await flow.turnOff();
    bucket.objects = [uploaded({ key: 'while-off.txt', at: '2026-01-02T10:00:00Z' })];
    await flow.turnOn();
    expect(await flow.poll()).toEqual([]);
  });

  it('refuses to turn on when the listing goes past the page limit', async () => {
    bucket.pageSize = 1;
    bucket.objects = Array.from({ length: 51 }, (_, index) =>
      uploaded({ key: `file-${index}`, at: '2026-01-01T10:00:00Z' }),
    );
    await expect(turnedOnFlow()).rejects.toThrow('Set a narrower Folder Path');
  });
});

describe('checkpoint size', () => {
  it('stays under the storage limit after a huge upload, and fires each file once', () => {
    const objects = Array.from({ length: 30000 }, (_, index) =>
      uploaded({
        key: `folder/a-long-file-name-${index}.png`,
        at: new Date(Date.UTC(2026, 0, 2) + index * 50).toISOString(),
      }),
    );
    const { items, nextState } = newFileTriggerInternals.selectNewObjects({ objects, state: { cutoffMs: 0, seen: [] } });
    expect(items).toHaveLength(30000);
    expect(nextState.seen).toHaveLength(newFileTriggerInternals.MAX_SEEN);
    expect(JSON.stringify(nextState).length).toBeLessThan(512 * 1024);
    expect(newFileTriggerInternals.selectNewObjects({ objects, state: nextState }).items).toEqual([]);
  });
});

async function turnedOnFlow({ folderPath }: { folderPath?: string } = {}) {
  const flow = flowOn({ store: memoryStore({ initial: {} }).store, folderPath });
  await flow.turnOn();
  return flow;
}

function flowOn({ store, folderPath }: { store: ReturnType<typeof memoryStore>['store']; folderPath?: string }) {
  const context = (isRepublish: boolean) => triggerContext({ propsValue: { folderPath }, store, isRepublish });
  return {
    turnOn: () => newBackBlazeFileTrigger.onEnable(context(false)),
    republish: () => newBackBlazeFileTrigger.onEnable(context(true)),
    turnOff: () => newBackBlazeFileTrigger.onDisable(context(false)),
    poll: async () => (await newBackBlazeFileTrigger.run(context(false))).map(keyOf),
  };
}

function keyOf(item: unknown): unknown {
  return typeof item === 'object' && item !== null && 'Key' in item ? item.Key : undefined;
}
