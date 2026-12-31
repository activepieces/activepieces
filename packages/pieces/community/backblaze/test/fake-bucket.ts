import { Readable } from 'node:stream';
import {
  AppConnectionType,
  createMockActionContext,
  createMockPollingTriggerContext,
  InputPropertyMap,
  StaticPropsValue,
  Store,
} from '@activepieces/pieces-framework';

export class FakeBucket {
  calls: S3Call[] = [];
  objects: FakeObject[] = [];
  pageSize = 1000;
  failWith: Record<string, Error> = {};
  beforePage: ((page: number) => void) | undefined;
  readBody: { data: Buffer; contentType: string | undefined } = { data: Buffer.from(''), contentType: undefined };

  sent(method: string): Record<string, unknown>[] {
    return this.calls.filter((call) => call.method === method).map((call) => call.input);
  }

  async handle({ method, input }: S3Call): Promise<Record<string, unknown>> {
    this.calls.push({ method, input });
    const failure = this.failWith[method];
    if (failure) {
      throw failure;
    }
    switch (method) {
      case 'listObjectsV2':
        return this.list(input);
      case 'headObject':
        if (!this.objects.some((object) => object.Key === input['Key'])) {
          throw sdkError({ name: 'NotFound', status: 404 });
        }
        return {
          ContentLength: 5,
          ContentType: 'text/csv',
          ETag: '"e"',
          LastModified: new Date(1000),
          VersionId: 'v1',
          Metadata: { owner: 'jane' },
        };
      case 'getObject': {
        const { data, contentType } = this.readBody;
        const body = Object.assign(Readable.from([data]), { transformToByteArray: async () => new Uint8Array(data) });
        return { Body: body, ContentLength: data.length, ContentType: contentType };
      }
      case 'copyObject':
        return { CopyObjectResult: { ETag: '"copy"' }, VersionId: 'v2' };
      case 'putObject':
        return { ETag: '"put"', VersionId: 'v3' };
      case 'deleteObject':
        return { VersionId: 'marker' };
      default:
        throw new Error(`unexpected call ${method}`);
    }
  }

  private list(input: Record<string, unknown>): Record<string, unknown> {
    const start = Number(input['ContinuationToken'] ?? 0);
    this.beforePage?.(start / this.pageSize);
    const prefix = String(input['Prefix'] ?? '');
    const after = String(input['ContinuationToken'] ?? '') === '' ? '' : this.lastKeyServed;
    const remaining = this.objects
      .filter((object) => object.Key.startsWith(prefix) && object.Key > after)
      .sort((a, b) => (a.Key < b.Key ? -1 : 1));
    const page = remaining.slice(0, Math.min(this.pageSize, Number(input['MaxKeys'] ?? 1000)));
    const truncated = remaining.length > page.length;
    this.lastKeyServed = page[page.length - 1]?.Key ?? '';
    return {
      Contents: page,
      IsTruncated: truncated,
      NextContinuationToken: truncated ? String(start + page.length) : undefined,
    };
  }

  private lastKeyServed = '';
}

export function sdkError({ name, status }: { name: string; status: number }): Error {
  return Object.assign(new Error(name), { name, $metadata: { httpStatusCode: status } });
}

export function uploaded({ key, at }: { key: string; at: string }): FakeObject {
  return { Key: key, LastModified: new Date(at), ETag: '"e"', Size: 1, StorageClass: 'STANDARD' };
}

export function memoryStore({ initial }: { initial: Record<string, unknown> }): MemoryStore {
  const entries = new Map(Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]));
  return {
    entries,
    store: {
      put: async (key, value) => {
        entries.set(key, JSON.stringify(value));
        return value;
      },
      get: async (key) => {
        const value = entries.get(key);
        return value === undefined ? null : JSON.parse(value);
      },
      delete: async (key) => {
        entries.delete(key);
      },
    },
  };
}

export function actionContext<Props extends InputPropertyMap>({ propsValue }: { propsValue: StaticPropsValue<Props> }) {
  const base = createMockActionContext<Props>({ propsValue });
  return {
    ...base,
    auth: AUTH,
    files: { ...base.files, write: async ({ fileName }: { fileName: string }) => `stored:${fileName}` },
  };
}

export function triggerContext<Props extends InputPropertyMap>({
  propsValue,
  store,
  isRepublish,
}: {
  propsValue: StaticPropsValue<Props>;
  store: Store;
  isRepublish: boolean;
}) {
  return { ...createMockPollingTriggerContext<Props>({ propsValue }), auth: AUTH, store, isRepublish };
}

const CUSTOM_AUTH: AppConnectionType.CUSTOM_AUTH = AppConnectionType.CUSTOM_AUTH;

const AUTH = {
  type: CUSTOM_AUTH,
  props: {
    accessKeyId: 'key-id',
    secretAccessKey: 'key',
    bucket: 'demo-bucket',
    region: 'us-west-004',
    endpoint: undefined,
  },
};

export type S3Call = { method: string; input: Record<string, unknown> };

export type MemoryStore = { store: Store; entries: Map<string, string> };

type FakeObject = { Key: string; LastModified: Date; ETag: string; Size: number; StorageClass: string };
