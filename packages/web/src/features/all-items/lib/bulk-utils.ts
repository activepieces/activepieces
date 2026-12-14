async function settleAll(tasks: Promise<unknown>[]): Promise<void> {
  const results = await Promise.allSettled(tasks);
  const failure = results.find(
    (result): result is PromiseRejectedResult => result.status === 'rejected',
  );
  if (failure) {
    throw failure.reason;
  }
}

function uniqueExportNames(tables: ExportedTableName[]): string[] {
  const withProject = tables.map((table) =>
    countOf({ values: tables.map(({ name }) => name), value: table.name }) > 1
      ? `${table.name} (${table.projectName})`
      : table.name,
  );
  return tables.map((table, index) =>
    countOf({ values: withProject, value: withProject[index] }) > 1
      ? `${table.name} (${table.projectName}, ${table.id})`
      : withProject[index],
  );
}

function countOf({ values, value }: { values: string[]; value: string }) {
  return values.filter((candidate) => candidate === value).length;
}

export const bulkUtils = { settleAll, uniqueExportNames };

type ExportedTableName = { id: string; name: string; projectName: string };
