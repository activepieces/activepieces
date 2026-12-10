import { MongoServerError } from 'mongodb';
import type { Collection, Document, MongoClient } from 'mongodb';
import { describe, expect, it, vi } from 'vitest';
import { mongodbApi } from './api';

function buildFixtures({
  collectionType,
  listCollectionsFails,
  updateOneError,
  noMatches,
}: {
  collectionType: string;
  listCollectionsFails?: boolean;
  updateOneError?: Error;
  noMatches?: boolean;
}) {
  const filter = { meta: 'sensor-1' };
  const update = { $set: { meta: 'sensor-2' } };
  const docs = [{ _id: 1, meta: 'sensor-2' }];
  const updateMany = vi.fn().mockResolvedValue({
    matchedCount: 1,
    modifiedCount: 1,
    upsertedCount: 0,
    upsertedId: null,
  });
  const updateOne = updateOneError
    ? vi.fn().mockRejectedValue(updateOneError)
    : vi.fn().mockResolvedValue({
        matchedCount: 1,
        modifiedCount: 1,
        upsertedCount: 0,
        upsertedId: null,
      });
  const find = vi
    .fn()
    .mockReturnValue({ toArray: vi.fn().mockResolvedValue(noMatches ? [] : docs) });
  const findOne = vi.fn().mockResolvedValue(docs[0]);
  const collection = {
    dbName: 'db',
    collectionName: 'readings',
    updateMany,
    updateOne,
    find,
    findOne,
  };
  const client = {
    db: vi.fn().mockReturnValue({
      command: vi.fn().mockResolvedValue({}),
      listCollections: vi.fn().mockReturnValue({
        next: listCollectionsFails
          ? vi.fn().mockRejectedValue(new Error('not authorized to execute command listCollections'))
          : vi.fn().mockResolvedValue({ name: 'readings', type: collectionType }),
      }),
    }),
  };
  return { filter, update, docs, updateMany, updateOne, find, collection, client };
}

function fake<T>({ value }: { value: object }): T {
  return Object.assign(Object.create(null), value);
}

describe('findAndUpdateDocuments with returnUpdated', () => {
  it('keeps the updateMany path for time-series collections', async () => {
    const fixtures = buildFixtures({ collectionType: 'timeseries' });
    const result = await mongodbApi.findAndUpdateDocuments({
      client: fake<MongoClient>({ value: fixtures.client }),
      collection: fake<Collection<Document>>({ value: fixtures.collection }),
      filter: fixtures.filter,
      update: fixtures.update,
      upsert: false,
      returnUpdated: true,
    });
    expect(fixtures.updateMany).toHaveBeenCalledWith(fixtures.filter, fixtures.update, {
      upsert: false,
    });
    expect(fixtures.updateOne).not.toHaveBeenCalled();
    expect(fixtures.find).toHaveBeenCalledWith(fixtures.filter);
    expect(result.documents).toEqual(fixtures.docs);
    expect(result.matchedCount).toBe(1);
  });

  it('keeps the per-document path for regular collections', async () => {
    const fixtures = buildFixtures({ collectionType: 'collection' });
    const result = await mongodbApi.findAndUpdateDocuments({
      client: fake<MongoClient>({ value: fixtures.client }),
      collection: fake<Collection<Document>>({ value: fixtures.collection }),
      filter: fixtures.filter,
      update: fixtures.update,
      upsert: false,
      returnUpdated: true,
    });
    expect(fixtures.updateMany).not.toHaveBeenCalled();
    expect(fixtures.updateOne).toHaveBeenCalledWith(
      { $and: [fixtures.filter, { _id: 1 }] },
      fixtures.update,
    );
    expect(result.documents).toEqual(fixtures.docs);
  });

  it('falls back to updateMany when the collection cannot be listed and the update is rejected as time-series', async () => {
    const fixtures = buildFixtures({
      collectionType: 'collection',
      listCollectionsFails: true,
      updateOneError: new MongoServerError({
        message: 'Cannot perform a non-multi update on a time-series collection',
        code: 72,
      }),
    });
    const result = await mongodbApi.findAndUpdateDocuments({
      client: fake<MongoClient>({ value: fixtures.client }),
      collection: fake<Collection<Document>>({ value: fixtures.collection }),
      filter: fixtures.filter,
      update: fixtures.update,
      upsert: false,
      returnUpdated: true,
    });
    expect(fixtures.updateMany).toHaveBeenCalledWith(fixtures.filter, fixtures.update, {
      upsert: false,
    });
    expect(fixtures.find).toHaveBeenCalledWith(fixtures.filter);
    expect(result.documents).toEqual(fixtures.docs);
  });

  it('returns nothing without writing when no document matches and upsert is off', async () => {
    const fixtures = buildFixtures({
      collectionType: 'collection',
      listCollectionsFails: true,
      noMatches: true,
    });
    const result = await mongodbApi.findAndUpdateDocuments({
      client: fake<MongoClient>({ value: fixtures.client }),
      collection: fake<Collection<Document>>({ value: fixtures.collection }),
      filter: fixtures.filter,
      update: fixtures.update,
      upsert: false,
      returnUpdated: true,
    });
    expect(fixtures.updateOne).not.toHaveBeenCalled();
    expect(fixtures.updateMany).not.toHaveBeenCalled();
    expect(result.matchedCount).toBe(0);
    expect(result.documents).toEqual([]);
  });

  it('falls back to updateMany when an upsert is rejected as time-series and the collection cannot be listed', async () => {
    const fixtures = buildFixtures({
      collectionType: 'collection',
      listCollectionsFails: true,
      noMatches: true,
      updateOneError: new MongoServerError({
        message: 'Cannot perform a non-multi update on a time-series collection',
        code: 72,
      }),
    });
    await mongodbApi.findAndUpdateDocuments({
      client: fake<MongoClient>({ value: fixtures.client }),
      collection: fake<Collection<Document>>({ value: fixtures.collection }),
      filter: fixtures.filter,
      update: fixtures.update,
      upsert: true,
      returnUpdated: true,
    });
    expect(fixtures.updateMany).toHaveBeenCalledWith(fixtures.filter, fixtures.update, {
      upsert: true,
    });
  });

  it('updates per document when the collection cannot be listed and the update succeeds', async () => {
    const fixtures = buildFixtures({ collectionType: 'collection', listCollectionsFails: true });
    const result = await mongodbApi.findAndUpdateDocuments({
      client: fake<MongoClient>({ value: fixtures.client }),
      collection: fake<Collection<Document>>({ value: fixtures.collection }),
      filter: fixtures.filter,
      update: fixtures.update,
      upsert: false,
      returnUpdated: true,
    });
    expect(fixtures.updateMany).not.toHaveBeenCalled();
    expect(fixtures.updateOne).toHaveBeenCalledWith(
      { $and: [fixtures.filter, { _id: 1 }] },
      fixtures.update,
    );
    expect(result.documents).toEqual(fixtures.docs);
    expect(result.matchedCount).toBe(1);
  });
});
