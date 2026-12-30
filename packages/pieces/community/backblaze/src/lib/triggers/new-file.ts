import { createHash } from 'node:crypto';
import { _Object, ListObjectsV2CommandOutput, S3 } from '@aws-sdk/client-s3';
import {
  Property,
  Store,
  TriggerStrategy,
  createTrigger,
} from '@activepieces/pieces-framework';
import { backBlazeS3Auth } from '../..';
import { BackBlazeAuthProps, backblazeCommon } from '../common';
import { backblazeNewFileOutputSchema } from '../output-schemas';

export const newBackBlazeFileTrigger = createTrigger({
  auth: backBlazeS3Auth,
  name: 'new_backblaze_file',
  classification: 'READ',
  displayName: 'New File',
  description: 'Triggers when a file is uploaded. Uploading over an existing file triggers again. A file that appears with an upload time over 24 hours older than the newest one, e.g. from bucket replication, does not.',
  aiMetadata: {
    description:
      'Fires when a new object appears in the configured Backblaze B2 (S3-compatible) bucket, discovered by polling the bucket listing and comparing last-modified times. An optional folder path restricts watching to objects inside that folder. Each event represents one newly seen object; an overwritten object fires again. An object that appears with an upload time more than 24 hours older than the newest one, such as a replicated file, does not fire. Files that were there when the flow was turned on do not fire, and a folder with more than 50,000 files cannot be watched.',
  },
  outputSchema: backblazeNewFileOutputSchema,
  props: {
    folderPath: Property.ShortText({
      displayName: 'Folder Path',
      description: 'Only watch files inside this folder, e.g. "invoices" or "invoices/2024". Set one if the bucket holds more than 50,000 files, the most this trigger can check.',
      required: false,
    }),
  },
  type: TriggerStrategy.POLLING,
  onEnable: async (context) => {
    const existing = await readState({ store: context.store });
    if (context.isRepublish && existing) {
      return;
    }
    await saveBaseline(context);
  },
  onDisable: async () => {
    return;
  },
  run: async (context) => {
    const state = await readState({ store: context.store });
    if (!state) {
      await saveBaseline(context);
      return [];
    }
    const objects = await listAllObjects({
      auth: context.auth.props,
      folderPath: context.propsValue.folderPath,
    });
    const { items, nextState } = selectNewObjects({ objects, state });
    await context.store.put<PollState>(STATE_KEY, nextState);
    return items;
  },
  test: async (context) => {
    const objects = await listAllObjects({
      auth: context.auth.props,
      folderPath: context.propsValue.folderPath,
    });
    return [...objects]
      .sort((a, b) => toMs(b.LastModified) - toMs(a.LastModified))
      .slice(0, 5)
      .map(toItem);
  },
  sampleData: {
    Key: 'myfolder/100-3.png',
    LastModified: '2023-08-04T13:51:26.000Z',
    ETag: '"e9f16cce12352322272525f5af65a2e"',
    Size: 40239,
    StorageClass: 'STANDARD',
  },
});

function normalizePrefix(folderPath: string | undefined): string | undefined {
  const trimmed = (folderPath ?? '').trim().replace(/^\/+/, '');
  if (trimmed === '') {
    return undefined;
  }
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

async function listAllObjects({
  auth,
  folderPath,
}: {
  auth: BackBlazeAuthProps;
  folderPath: string | undefined;
}): Promise<_Object[]> {
  const s3: S3 = backblazeCommon.createBackBlazeS3(auth);
  const prefix = normalizePrefix(folderPath);
  const pages: _Object[][] = [];
  let continuationToken: string | undefined = undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const response: ListObjectsV2CommandOutput = await s3.listObjectsV2({
      Bucket: auth.bucket,
      Prefix: prefix,
      MaxKeys: 1000,
      ContinuationToken: continuationToken,
    });
    pages.push(response.Contents ?? []);
    if (!response.IsTruncated || !response.NextContinuationToken) {
      return pages.flat();
    }
    continuationToken = response.NextContinuationToken;
  }
  throw new Error(
    `Backblaze New File: the watched folder holds more than ${MAX_PAGES * 1000} files, too many to scan each poll. Set a narrower Folder Path.`,
  );
}

async function saveBaseline({
  auth,
  propsValue,
  store,
}: {
  auth: { props: BackBlazeAuthProps };
  propsValue: { folderPath?: string };
  store: Store;
}): Promise<void> {
  const objects = await listAllObjects({ auth: auth.props, folderPath: propsValue.folderPath });
  await store.put<PollState>(STATE_KEY, checkpointOf({ objects, previous: { cutoffMs: 0, seen: [] } }));
  await store.delete(LEGACY_KEY);
}

function selectNewObjects({
  objects,
  state,
}: {
  objects: _Object[];
  state: PollState;
}): { items: NewFileItem[]; nextState: PollState } {
  const seen = new Set(state.seen);
  const fresh = objects
    .filter((object) => toMs(object.LastModified) >= state.cutoffMs && !seen.has(uploadId(object)))
    .sort((a, b) => toMs(a.LastModified) - toMs(b.LastModified));
  return {
    items: fresh.map(toItem),
    nextState: checkpointOf({ objects, previous: state }),
  };
}

function checkpointOf({
  objects,
  previous,
}: {
  objects: _Object[];
  previous: PollState;
}): PollState {
  const newestFirst = [...new Set([...previous.seen, ...objects.map(uploadId)])]
    .map((id) => ({ id, ms: uploadMs(id) }))
    .sort((a, b) => b.ms - a.ms);
  const overlapStartMs = (newestFirst[0]?.ms ?? 0) - OVERLAP_MS;
  const firstDropped = newestFirst[MAX_SEEN];
  const capStartMs = firstDropped ? firstDropped.ms + 1 : 0;
  const cutoffMs = Math.max(previous.cutoffMs, overlapStartMs, capStartMs, 0);
  return {
    cutoffMs,
    seen: newestFirst.filter(({ ms }) => ms >= cutoffMs).map(({ id }) => id),
  };
}

function uploadId(object: _Object): string {
  const keyHash = createHash('sha256').update(object.Key ?? '').digest('base64url').slice(0, KEY_HASH_LENGTH);
  return `${toMs(object.LastModified).toString(36)}.${keyHash}`;
}

function uploadMs(id: string): number {
  return parseInt(id.split('.')[0], 36);
}

function toMs(date: Date | undefined): number {
  return date ? date.getTime() : 0;
}

function toItem(object: _Object): NewFileItem {
  return {
    Key: object.Key ?? '',
    LastModified: object.LastModified ? object.LastModified.toISOString() : null,
    ETag: object.ETag ?? null,
    Size: object.Size ?? null,
    StorageClass: object.StorageClass ?? null,
  };
}

async function readState({ store }: { store: Store }): Promise<PollState | null> {
  const value = await store.get<unknown>(STATE_KEY);
  if (
    typeof value === 'object' &&
    value !== null &&
    'cutoffMs' in value &&
    typeof value.cutoffMs === 'number' &&
    'seen' in value &&
    Array.isArray(value.seen)
  ) {
    return {
      cutoffMs: value.cutoffMs,
      seen: value.seen.filter((id): id is string => typeof id === 'string'),
    };
  }
  return null;
}

const STATE_KEY = 'backblaze_new_file_state';
const LEGACY_KEY = 'lastItem';
const MAX_PAGES = 50;
const OVERLAP_MS = 24 * 60 * 60 * 1000;
const MAX_SEEN = 20000;
const KEY_HASH_LENGTH = 11;

export const newFileTriggerInternals = { selectNewObjects, MAX_SEEN, LEGACY_KEY };

type PollState = {
  cutoffMs: number;
  seen: string[];
};

type NewFileItem = {
  Key: string;
  LastModified: string | null;
  ETag: string | null;
  Size: number | null;
  StorageClass: string | null;
};
