import { tryCatch } from '@activepieces/pieces-framework';
import { MongoServerError } from 'mongodb';
import type { ClientSession, Collection, Document, MongoClient, WithId } from 'mongodb';

async function findAndUpdateDocuments({
  client,
  collection,
  filter,
  update,
  upsert,
  returnUpdated,
}: {
  client: MongoClient;
  collection: Collection<Document>;
  filter: Document;
  update: Document;
  upsert: boolean;
  returnUpdated: boolean;
}) {
  if (!returnUpdated) {
    const updateResult = await collection.updateMany(filter, update, { upsert });
    return {
      matchedCount: updateResult.matchedCount,
      modifiedCount: updateResult.modifiedCount,
      upsertedCount: updateResult.upsertedCount,
      upsertedId: updateResult.upsertedId,
      documents: undefined,
    };
  }

  const kind = await inspectCollection({ client, collection });
  if (kind === 'timeseries') {
    return updateTimeSeries({ collection, filter, update, upsert });
  }

  const matchedIds = (
    await collection.find(filter, { projection: { _id: 1 } }).toArray()
  ).map((document) => document._id);

  if (matchedIds.length === 0) {
    if (!upsert) {
      return {
        matchedCount: 0,
        modifiedCount: 0,
        upsertedCount: 0,
        upsertedId: null,
        documents: [],
      };
    }
    const upsertAttempt = await tryCatch(() => collection.updateOne(filter, update, { upsert }));
    if (upsertAttempt.error) {
      if (kind === 'unknown' && isTimeSeriesRejection({ error: upsertAttempt.error })) {
        return updateTimeSeries({ collection, filter, update, upsert });
      }
      throw upsertAttempt.error;
    }
    const upsertResult = upsertAttempt.data;
    const upsertedId = upsertResult.upsertedId;
    const upsertedDocument =
      upsertedId === null || upsertedId === undefined
        ? null
        : await collection.findOne({ _id: upsertedId });
    return {
      matchedCount: upsertResult.matchedCount,
      modifiedCount: upsertResult.modifiedCount,
      upsertedCount: upsertResult.upsertedCount,
      upsertedId,
      documents: upsertedDocument === null ? [] : [upsertedDocument],
    };
  }

  const firstId = matchedIds[0];
  if (kind === 'unknown' && firstId !== undefined) {
    const probe = await tryCatch(() =>
      updateOneById({ collection, filter, update, id: firstId }),
    );
    if (probe.error) {
      if (isTimeSeriesRejection({ error: probe.error })) {
        return updateTimeSeries({ collection, filter, update, upsert });
      }
      throw probe.error;
    }
    const rest = await updateEachById({
      client,
      collection,
      filter,
      update,
      ids: matchedIds.slice(1),
      mode: 'per-document',
    });
    const first = probe.data;
    return {
      matchedCount: rest.matchedCount + (first.matched ? 1 : 0),
      modifiedCount: rest.modifiedCount + first.modifiedCount,
      upsertedCount: 0,
      upsertedId: null,
      documents:
        first.matched && first.document !== null
          ? [first.document, ...rest.documents]
          : rest.documents,
    };
  }

  const mode = await chooseUpdateMode({ client, kind });
  const batchResult = await updateEachById({
    client,
    collection,
    filter,
    update,
    ids: matchedIds,
    mode,
  });
  return {
    matchedCount: batchResult.matchedCount,
    modifiedCount: batchResult.modifiedCount,
    upsertedCount: 0,
    upsertedId: null,
    documents: batchResult.documents,
  };
}

async function updateEachById({
  client,
  collection,
  filter,
  update,
  ids,
  mode,
}: {
  client: MongoClient;
  collection: Collection<Document>;
  filter: Document;
  update: Document;
  ids: WithId<Document>['_id'][];
  mode: UpdateMode;
}): Promise<BatchResult> {
  let currentMode = mode;
  let matchedCount = 0;
  let modifiedCount = 0;
  const documents: Document[] = [];
  for (let start = 0; start < ids.length; start += ID_BATCH_SIZE) {
    const batch = ids.slice(start, start + ID_BATCH_SIZE);
    const transactionResult =
      currentMode === 'transaction'
        ? await tryBatchInTransaction({ client, collection, filter, update, batch })
        : null;
    if (currentMode === 'transaction' && transactionResult === null) {
      currentMode = 'per-document';
    }
    const batchResult =
      transactionResult ?? (await updateBatchPerDocument({ collection, filter, update, batch }));
    matchedCount += batchResult.matchedCount;
    modifiedCount += batchResult.modifiedCount;
    documents.push(...batchResult.documents);
  }
  return { matchedCount, modifiedCount, documents };
}

async function tryBatchInTransaction({
  client,
  collection,
  filter,
  update,
  batch,
}: {
  client: MongoClient;
  collection: Collection<Document>;
  filter: Document;
  update: Document;
  batch: WithId<Document>['_id'][];
}): Promise<BatchResult | null> {
  const session = client.startSession();
  try {
    return await session.withTransaction((activeSession) =>
      updateBatch({ collection, filter, update, batch, session: activeSession }),
    );
  } catch (error) {
    if (isTransactionUnsupported({ error })) {
      return null;
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

async function updateBatch({
  collection,
  filter,
  update,
  batch,
  session,
}: {
  collection: Collection<Document>;
  filter: Document;
  update: Document;
  batch: WithId<Document>['_id'][];
  session: ClientSession;
}): Promise<BatchResult> {
  const stillMatching = (
    await collection
      .find({ $and: [filter, { _id: { $in: batch } }] }, { projection: { _id: 1 }, session })
      .toArray()
  ).map((document) => document._id);
  if (stillMatching.length === 0) {
    return { matchedCount: 0, modifiedCount: 0, documents: [] };
  }
  const result = await collection.updateMany(
    { $and: [filter, { _id: { $in: stillMatching } }] },
    update,
    { session },
  );
  const documents = await collection.find({ _id: { $in: stillMatching } }, { session }).toArray();
  return { matchedCount: result.matchedCount, modifiedCount: result.modifiedCount, documents };
}

async function updateBatchPerDocument({
  collection,
  filter,
  update,
  batch,
}: {
  collection: Collection<Document>;
  filter: Document;
  update: Document;
  batch: WithId<Document>['_id'][];
}): Promise<BatchResult> {
  let matchedCount = 0;
  let modifiedCount = 0;
  const documents: Document[] = [];
  for (let start = 0; start < batch.length; start += PER_DOCUMENT_CONCURRENCY) {
    const slice = batch.slice(start, start + PER_DOCUMENT_CONCURRENCY);
    const outcomes = await Promise.all(
      slice.map((id) => updateOneById({ collection, filter, update, id })),
    );
    for (const outcome of outcomes) {
      if (outcome.matched) {
        matchedCount += 1;
        modifiedCount += outcome.modifiedCount;
        if (outcome.document !== null) {
          documents.push(outcome.document);
        }
      }
    }
  }
  return { matchedCount, modifiedCount, documents };
}

async function updateOneById({
  collection,
  filter,
  update,
  id,
}: {
  collection: Collection<Document>;
  filter: Document;
  update: Document;
  id: WithId<Document>['_id'];
}): Promise<DocumentOutcome> {
  const result = await collection.updateOne({ $and: [filter, { _id: id }] }, update);
  if (result.matchedCount === 0) {
    return { matched: false, modifiedCount: 0, document: null };
  }
  const document = await collection.findOne({ _id: id });
  return { matched: true, modifiedCount: result.modifiedCount, document };
}

async function updateTimeSeries({
  collection,
  filter,
  update,
  upsert,
}: {
  collection: Collection<Document>;
  filter: Document;
  update: Document;
  upsert: boolean;
}) {
  const updateResult = await collection.updateMany(filter, update, { upsert });
  const updatedDocuments = await collection.find(filter).toArray();
  return {
    matchedCount: updateResult.matchedCount,
    modifiedCount: updateResult.modifiedCount,
    upsertedCount: updateResult.upsertedCount,
    upsertedId: updateResult.upsertedId,
    documents: updatedDocuments,
  };
}

async function inspectCollection({
  client,
  collection,
}: {
  client: MongoClient;
  collection: Collection<Document>;
}): Promise<CollectionKind> {
  const { data: info, error } = await tryCatch(() =>
    client
      .db(collection.dbName)
      .listCollections({ name: collection.collectionName }, { nameOnly: false })
      .next(),
  );
  if (error || info === null || info === undefined) {
    return 'unknown';
  }
  if (info.type === 'timeseries') {
    return 'timeseries';
  }
  if (info.type === 'collection' && info.options?.['capped'] !== true) {
    return 'plain';
  }
  return 'restricted';
}

async function chooseUpdateMode({
  client,
  kind,
}: {
  client: MongoClient;
  kind: CollectionKind;
}): Promise<UpdateMode> {
  const hello = await client.db('admin').command({ hello: 1 });
  const replicated = typeof hello['setName'] === 'string' || hello['msg'] === 'isdbgrid';
  return replicated && kind === 'plain' ? 'transaction' : 'per-document';
}

function isTimeSeriesRejection({ error }: { error: unknown }): boolean {
  return error instanceof MongoServerError && /time-?series/i.test(error.message);
}

function isTransactionUnsupported({ error }: { error: unknown }): boolean {
  return error instanceof MongoServerError && (error.code === 20 || error.code === 263);
}

async function findAndReplaceDocument({
  collection,
  filter,
  replacement,
  upsert,
  returnDocumentPreference,
}: {
  collection: Collection<Document>;
  filter: Document;
  replacement: Document;
  upsert: boolean;
  returnDocumentPreference: string;
}) {
  const result = await collection.findOneAndReplace(filter, replacement, {
    upsert,
    returnDocument: returnDocumentPreference === 'before' ? 'before' : 'after',
    includeResultMetadata: true,
  });

  const matchedCount = result.lastErrorObject?.['updatedExisting'] ? 1 : 0;

  return {
    matchedCount,
    modifiedCount: matchedCount,
    upsertedId: result.lastErrorObject?.['upserted'] ?? null,
    document: result.value,
  };
}

export const mongodbApi = { findAndUpdateDocuments, findAndReplaceDocument };

const ID_BATCH_SIZE = 500;

const PER_DOCUMENT_CONCURRENCY = 50;

type BatchResult = {
  matchedCount: number;
  modifiedCount: number;
  documents: Document[];
};

type UpdateMode = 'transaction' | 'per-document';

type CollectionKind = 'timeseries' | 'plain' | 'restricted' | 'unknown';

type DocumentOutcome = {
  matched: boolean;
  modifiedCount: number;
  document: Document | null;
};
