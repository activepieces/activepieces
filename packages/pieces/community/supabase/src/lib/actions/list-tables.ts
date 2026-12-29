import { createAction } from '@activepieces/pieces-framework';
import { supabaseAuth } from '../auth';
import { supabaseCommon } from '../common/props';
import { supabaseSchema } from '../common/schema';
import { listTablesActionOutputSchema } from '../output-schemas';

export const listTables = createAction({
    name: 'list_tables',
    classification: 'SEARCH',
    displayName: 'List Tables',
    description: 'Returns a list of the tables and views in a schema',
    audience: 'both',
    aiMetadata: { description: 'Lists the names of the tables and views in one schema (public by default) of the connected Supabase database. Use this first to discover which tables exist before reading or writing rows. Read-only and idempotent.', idempotent: true },
    auth: supabaseAuth,
    props: {
        schema: supabaseCommon.schema,
    },
    outputSchema: listTablesActionOutputSchema,
    async run(context) {
        const tables = await supabaseSchema.tables({
            auth: context.auth.props,
            schema: context.propsValue.schema,
        });
        return tables.map((name) => ({ name }));
    },
});
