import { createAction } from '@activepieces/pieces-framework';
import { supabaseAuth } from '../auth';
import { supabaseCommon } from '../common/props';
import { supabaseSchema } from '../common/schema';
import { getTableSchemaActionOutputSchema } from '../output-schemas';

export const getTableSchema = createAction({
    name: 'get_table_schema',
    classification: 'READ',
    displayName: 'Get Table Schema',
    description: 'Returns the column definitions for a specific table',
    audience: 'both',
    aiMetadata: { description: 'Returns the column definitions (name, data type, format, description) for a named Supabase table. Use to learn a table\'s structure before constructing inserts, updates, or filters. Read-only and idempotent.', idempotent: true },
    auth: supabaseAuth,
    props: {
        table_name: supabaseCommon.table_name,
        schema: supabaseCommon.schema,
    },
    outputSchema: getTableSchemaActionOutputSchema,
    async run(context) {
        const { table_name, schema } = context.propsValue;
        const columns = await supabaseSchema.columns({ auth: context.auth.props, schema, table: table_name });
        return columns.map(({ name, dataType, format, description }) => ({
            column_name: name,
            data_type: dataType,
            format,
            description,
        }));
    },
});
