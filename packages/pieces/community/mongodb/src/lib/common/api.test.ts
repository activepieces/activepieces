import type { Collection, Document, MongoClient } from 'mongodb';
import { describe, expect, it, vi } from 'vitest';
import { mongodbApi } from './api';

function buildFixtures({ collectionType }: { collectionType: string }) {
  const filter = { meta: 'sensor-1' };
  const update = { $set: { meta: 'sensor-2' } };
  const docs = [{ _id: 1, meta: 'sensor-2' }];
  const updateMany = vi.fn().mockResolvedValue({
    matchedCount: 1,
    modifiedCount: 1,
    upsertedCount: 0,
    upsertedId: null,
  });
  const updateOne = vi.fn().mockResolvedValue({
    matchedCount: 1,
    modifiedCount: 1,
    upsertedCount: 0,
    upsertedId: null,
  });
  const find = vi.fn().mockReturnValue({ toArray: vi.fn().mockResolvedValue(docs) });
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
        next: vi.fn().mockResolvedValue({ name: 'readings', type: collectionType }),
      }),
    }),
  };
  return { filter, update, docs, updateMany, updateOne, find, collection, client };
}

describe('findAndUpdateDocuments with returnUpdated', () => {
  it('keeps the updateMany path for time-series collections', async () => {
    const fixtures = buildFixtures({ collectionType: 'timeseries' });
    const result = await mongodbApi.findAndUpdateDocuments({
      client: fixtures.client as unknown as MongoClient,
      collection: fixtures.collection as unknown as Collection<Document>,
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
      client: fixtures.client as unknown as MongoClient,
      collection: fixtures.collection as unknown as Collection<Document>,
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
});
