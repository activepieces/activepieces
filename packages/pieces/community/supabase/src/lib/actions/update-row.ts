import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { supabaseAuth } from '../auth';
import { supabaseClient } from "../common/client";
import { rowFilters } from "../common/filters";
import { supabaseCommon } from "../common/props";
import { supabaseRows } from "../common/rows";
import { supabaseSchema } from "../common/schema";
import { updateRowActionOutputSchema } from '../output-schemas';

export const updateRow = createAction({
    name: 'update_row',
    classification: 'WRITE',
    displayName: 'Update Row',
    description: 'Update rows in a table based on filter criteria',
    audience: 'both',
    aiMetadata: { description: 'Updates existing rows in a Supabase table by applying the same field values to every row matching a filter (equals, in-list, or greater-than on a chosen column). Use to modify records you can identify by a filter; it does not create rows that do not exist. Idempotent: re-running with the same filter and values leaves the matched rows in the same state.', idempotent: true },
    auth: supabaseAuth,
    propertyGroups: [
        {
            key: 'target',
            display: 'section',
            label: 'Rows to Update',
            icon: 'filter',
            props: ['table_name', 'schema', 'filter_column', 'filter_type', 'filter_value', 'filter_values'],
        },
        {
            key: 'changes',
            display: 'section',
            label: 'Changes',
            icon: 'text',
            props: ['changes_info', 'update_data', 'columns_to_clear'],
        },
        {
            key: 'output',
            display: 'section',
            label: 'Output',
            icon: 'sliders',
            props: ['return_updated'],
        },
    ],
    props: {
        table_name: supabaseCommon.table_name,
        schema: supabaseCommon.schema,
        filter_column: supabaseCommon.filter_column,
        filter_type: Property.StaticDropdown({
            displayName: 'Condition',
            description: 'How the column is compared with the value.',
            required: true,
            defaultValue: 'eq',
            options: {
                options: [
                    { label: 'Equals', value: 'eq' },
                    { label: 'Is one of', value: 'in' },
                    { label: 'Greater than', value: 'gt' }
                ]
            }
        }),
        filter_value: Property.ShortText({
            displayName: 'Value',
            description: 'Used by every condition except Is one of.',
            required: false,
        }),
        filter_values: Property.Array({
            displayName: 'Values',
            description: 'Used only by Is one of.',
            required: false,
        }),
        changes_info: Property.MarkDown({
            value: 'Empty fields keep their current value, also when an earlier step gives an empty list or {}. To empty a column, pick it in Columns to Clear.',
            variant: MarkdownVariant.INFO,
        }),
        update_data: supabaseCommon.update_fields,
        columns_to_clear: supabaseCommon.columns_to_clear,
        return_updated: Property.Checkbox({
            displayName: 'Return Updated Rows',
            description: 'Adds the updated rows to the output.',
            required: false,
            defaultValue: false,
        })
    },
    outputSchema: updateRowActionOutputSchema,
    async run(context) {
        const {
            table_name,
            schema,
            filter_type,
            filter_column,
            filter_value,
            filter_values,
            update_data,
            columns_to_clear,
            return_updated
        } = context.propsValue;

        const filter = rowFilters.buildForMatch({ operator: filter_type, value: filter_value, values: filter_values });
        const auth = context.auth.props;
        const lookup = supabaseSchema.lookup({ auth, schema, table: table_name });
        const row = await supabaseRows.toUpdate({ data: update_data, columnsToClear: columns_to_clear, lookup });
        const updateQuery = supabaseClient
            .create({ auth, schema })
            .from(table_name)
            .update(row, { count: 'exact' })
            .filter(rowFilters.columnName(filter_column), filter.operator, filter.value);

        const { data, error, count } = return_updated
            ? await updateQuery.select()
            : await updateQuery;

        if (error) {
            throw new Error(supabaseRows.errorMessage(error));
        }

        return {
            success: true,
            updated_count: count,
            ...(return_updated ? { updated_rows: data } : {}),
        };
    }
});
