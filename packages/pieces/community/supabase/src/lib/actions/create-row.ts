import { createAction, Property } from "@activepieces/pieces-framework";
import { supabaseAuth } from '../auth';
import { supabaseClient } from "../common/client";
import { supabaseCommon } from "../common/props";
import { supabaseRows } from "../common/rows";
import { supabaseSchema } from "../common/schema";
import { createRowActionOutputSchema } from '../output-schemas';

export const createRow = createAction({
    name: 'create_row',
    classification: 'WRITE',
    displayName: 'Create Row',
    description: 'Create a new row in a table',
    audience: 'both',
    aiMetadata: { description: 'Inserts a new row into a Postgres table via the Supabase REST API, mapping provided field values to columns. Use to add a record when you do not need to match or replace an existing one (use Upsert Row for insert-or-update). Not idempotent: each call appends another row and will error on unique-constraint, foreign-key, or not-null violations.', idempotent: false },
    auth: supabaseAuth,
    props: {
        table_name: supabaseCommon.table_name,
        schema: supabaseCommon.schema,
        row_data: supabaseCommon.table_columns,
        return_row: Property.Checkbox({
            displayName: 'Return Created Row',
            description: 'When off, the step outputs nothing.',
            required: false,
            defaultValue: true,
        }),
    },
    outputSchema: createRowActionOutputSchema,
    async run(context) {
        const { table_name, schema, row_data, return_row } = context.propsValue;

        const auth = context.auth.props;
        const lookup = supabaseSchema.lookup({ auth, schema, table: table_name });
        const insertQuery = supabaseClient
            .create({ auth, schema })
            .from(table_name)
            .insert(await supabaseRows.toInsert({ data: row_data, lookup }));

        const { data, error } = return_row
            ? await insertQuery.select()
            : await insertQuery;

        if (error) {
            throw new Error(supabaseRows.errorMessage(error));
        }

        return data;
    },
});
