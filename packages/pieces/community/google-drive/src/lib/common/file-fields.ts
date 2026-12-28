import { OutputSchema } from '@activepieces/pieces-framework';

export function driveFileFields({
  schema,
  listKey,
}: {
  schema: OutputSchema;
  listKey?: string;
}): string {
  if (listKey === undefined) {
    return uniqueFields([
      ...FILE_FIELDS,
      ...DRIVE_ID_FIELDS,
      ...declaredKeys(schema.fields),
    ]);
  }
  const list = schema.fields.find((field) => field.key === listKey);
  return uniqueFields([...FILE_FIELDS, ...declaredKeys(list?.listItems ?? [])]);
}

function declaredKeys(fields: OutputSchema['fields']): string[] {
  return fields
    .map((field) => field.key)
    .filter((key) => !PIECE_FIELDS.includes(key));
}

function uniqueFields(fields: string[]): string {
  return [...new Set(fields)].join(',');
}

const FILE_FIELDS = ['kind', 'id', 'name', 'mimeType'];
const DRIVE_ID_FIELDS = ['driveId', 'teamDriveId'];
const PIECE_FIELDS = ['downloadedFile', 'downloadError'];
