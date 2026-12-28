import {
  createAction,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { snowflakeAuth } from '../auth';
import { snowflakeCommonProps, toAuthValue, withSnowflake } from '../common';
import { mapCopyFile } from '../common/mappers';
import { legacyLoadOutputSchema } from '../common/output-schemas';
import { buildCopyInto, stageReference } from '../common/stage';

export const loadDataFromStageAction = createAction({
  name: 'load_data_from_stage',
  classification: 'WRITE',
  displayName: 'Load Data from Stage',
  description: 'Load files from a Snowflake stage into a table with COPY INTO.',
  audience: 'human',
  aiMetadata: {
    description:
      'COPY INTO a table picked from dropdowns from a named stage path. Human-only; agents use Copy Stage Files into Table. Snowflake skips files it already loaded in the last 64 days, but new files in the path are loaded on a re-run.',
    idempotent: false,
  },
  outputSchema: legacyLoadOutputSchema,
  auth: snowflakeAuth,
  propertyGroups: [
    {
      key: 'table',
      display: 'section',
      label: 'Table',
      icon: 'inbox',
      props: ['database', 'schema', 'table'],
    },
    {
      key: 'source',
      display: 'section',
      label: 'Source Files',
      icon: 'file',
      props: ['stage_path', 'file_format_type', 'file_pattern', 'on_error'],
    },
    {
      key: 'csv',
      display: 'section',
      label: 'CSV Options',
      icon: 'sliders',
      props: ['csv_note', 'skip_header', 'error_on_column_count_mismatch'],
    },
  ],
  props: {
    database: snowflakeCommonProps.database,
    schema: snowflakeCommonProps.schema,
    table: snowflakeCommonProps.table,
    stage_path: Property.ShortText({
      displayName: 'Stage Path',
      description:
        'A named stage, then an optional folder. @~ and @% are not supported.',
      placeholder: '@my_stage/data/',
      required: true,
    }),
    file_format_type: Property.StaticDropdown({
      displayName: 'File Format',
      required: true,
      defaultValue: 'CSV',
      options: {
        options: [
          { label: 'CSV', value: 'CSV' },
          { label: 'JSON', value: 'JSON' },
          { label: 'Parquet', value: 'PARQUET' },
          { label: 'Avro', value: 'AVRO' },
          { label: 'ORC', value: 'ORC' },
          { label: 'XML', value: 'XML' },
        ],
      },
    }),
    file_pattern: Property.ShortText({
      displayName: 'File Pattern',
      description:
        'Regex on file names. Empty: load every file under the stage path.',
      placeholder: '.*\\.csv',
      required: false,
    }),
    on_error: Property.StaticDropdown({
      displayName: 'On Error',
      description: 'What to do when a row cannot be loaded.',
      required: false,
      defaultValue: 'ABORT_STATEMENT',
      options: {
        options: [
          { label: 'Stop the load', value: 'ABORT_STATEMENT' },
          { label: 'Skip bad rows', value: 'CONTINUE' },
          { label: 'Skip the whole file', value: 'SKIP_FILE' },
        ],
      },
    }),
    csv_note: Property.MarkDown({
      value:
        'These options are for CSV files. Keep Skip Header Rows at 0 for other formats.',
      variant: MarkdownVariant.INFO,
    }),
    skip_header: Property.Number({
      displayName: 'Skip Header Rows',
      description: 'Rows to skip at the top of each file, 0 to 1000.',
      required: false,
      defaultValue: 0,
    }),
    error_on_column_count_mismatch: Property.Checkbox({
      displayName: 'Fail on Column Count Mismatch',
      description:
        'Stop the load when a file has a different number of columns.',
      required: false,
      defaultValue: true,
    }),
  },
  async run(context) {
    const p = context.propsValue;
    const sql = buildCopyInto({
      table: p.table,
      stage: stageReference({ stage: p.stage_path }),
      fileFormat: p.file_format_type,
      pattern: p.file_pattern,
      skipHeader: p.skip_header,
      errorOnColumnCountMismatch: p.error_on_column_count_mismatch,
      onError: p.on_error,
    });
    const result = await withSnowflake({
      auth: toAuthValue(context.auth),
      fn: (session) => session.query({ sql }),
    });
    const files = result.rows
      .filter((row) => row['file'] !== undefined)
      .map(mapCopyFile);
    return {
      success: true,
      files_processed: files.length,
      rows_loaded: files.reduce(
        (sum, file) => sum + (Number(file.rows_loaded) || 0),
        0
      ),
      files,
    };
  },
});
