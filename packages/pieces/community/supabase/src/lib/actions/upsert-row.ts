import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { supabaseAuth } from '../auth';
import { supabaseClient } from "../common/client";
import { supabaseCommon } from "../common/props";
import { supabaseRows } from "../common/rows";
import { supabaseSchema } from "../common/schema";
import { upsertRowActionOutputSchema } from '../output-schemas';

export const upsertRow = createAction({
    name: 'upsert_row',
    classification: 'WRITE',
    displayName: 'Upsert Row',
    description: 'Insert or update a row in a table',
    audience: 'both',
    aiMetadata: { description: 'Inserts a row into a Supabase table, or updates the existing row when it collides on the specified unique conflict column. Use when you want to write a record without first checking whether it exists. Idempotent: requires a unique conflict column, and re-running with the same data converges to the same single row.', idempotent: true },
    auth: supabaseAuth,
    propertyGroups: [
        {
            key: 'match',
            display: 'section',
            label: 'Match Existing Rows',
            icon: 'filter',
            props: ['table_name', 'schema', 'on_conflict'],
        },
        {
            key: 'values',
            display: 'section',
            label: 'Values',
            icon: 'text',
            props: ['match_info', 'row_data', 'columns_to_clear'],
        },
        {
            key: 'output',
            display: 'section',
            label: 'Output',
            icon: 'sliders',
            props: ['return_upserted'],
        },
    ],
    props: {
        table_name: supabaseCommon.table_name,
        schema: supabaseCommon.schema,
        on_conflict: supabaseCommon.match_column,
        match_info: Property.MarkDown({
            value: 'Rows with an existing match column value are updated; others are added. On an update, empty fields keep their current value. To empty a column, pick it in Columns to Clear.',
            variant: MarkdownVariant.INFO,
        }),
        row_data: supabaseCommon.upsert_fields,
        columns_to_clear: supabaseCommon.columns_to_clear,
        return_upserted: Property.Checkbox({
            displayName: 'Return Upserted Rows',
            description: 'Adds the written rows to the output.',
            required: false,
            defaultValue: false,
        })
    },
    outputSchema: upsertRowActionOutputSchema,
    async run(context) {
        const {
            table_name,
            schema,
            row_data,
            columns_to_clear,
            on_conflict,
            return_upserted
        } = context.propsValue;

        const auth = context.auth.props;
        const row = await supabaseRows.toUpsert({
            data: row_data,
            columnsToClear: columns_to_clear,
            matchColumns: on_conflict.split(',').map((column) => column.trim()),
            lookup: supabaseSchema.lookup({ auth, schema, table: table_name }),
        });

        const upsertQuery = supabaseClient
            .create({ auth, schema })
            .from(table_name)
            .upsert(row, { onConflict: on_conflict, count: 'exact' });

        const { data, error, count } = return_upserted
            ? await upsertQuery.select()
            : await upsertQuery;

        if (error) {
            throw new Error(supabaseRows.errorMessage(error));
        }

        return {
            success: true,
            upserted_count: count,
            ...(return_upserted ? { upserted_rows: data } : {}),
        };
    }
});
