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
  const flat = tables.map((table) => ({
    ...table,
    name: flatFileName(table.name),
    projectName: flatFileName(table.projectName),
  }));
  const plain = flat.map(({ name }) => name);
  const withProject = flat.map((table) =>
    countOf({ values: plain, value: table.name }) > 1
      ? `${table.name} (${table.projectName})`
      : table.name,
  );
  return flat.map((table, index) =>
    countOf({ values: withProject, value: withProject[index] }) > 1
      ? `${table.name} (${table.projectName}, ${table.id})`
      : withProject[index],
  );
}

function flatFileName(name: string): string {
  return name.replace(/[/\\]/g, '-');
}

function countOf({ values, value }: { values: string[]; value: string }) {
  const key = value.toLowerCase();
  return values.filter((candidate) => candidate.toLowerCase() === key).length;
}

export const bulkUtils = { settleAll, uniqueExportNames };

type ExportedTableName = { id: string; name: string; projectName: string };
