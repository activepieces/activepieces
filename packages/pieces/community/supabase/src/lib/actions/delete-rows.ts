import { createAction, MarkdownVariant, Property } from "@activepieces/pieces-framework";
import { supabaseAuth } from '../auth';
import { supabaseClient } from "../common/client";
import { rowFilters } from "../common/filters";
import { supabaseCommon } from "../common/props";
import { deleteRowsActionOutputSchema } from '../output-schemas';

export const deleteRows = createAction({
    name: 'delete_rows',
    classification: 'DESTRUCTIVE',
    displayName: 'Delete Rows',
    description: 'Remove rows matching filter criteria from a table',
    audience: 'both',
    aiMetadata: { description: 'Deletes rows from a Supabase table that match a single filter condition (equals, not-equals, in-list, range comparisons, null checks, or LIKE pattern on a chosen column). Use to remove records you can identify by one filter; a filter is required so it will not blindly clear a table. Idempotent: re-running deletes nothing further once the matching rows are gone.', idempotent: true },
    auth: supabaseAuth,
    propertyGroups: [
        {
            key: 'target',
            display: 'section',
            label: 'Rows to Delete',
            icon: 'trash',
            props: ['table_name', 'schema', 'delete_warning', 'filter_column', 'filter_type', 'filter_value', 'filter_values'],
        },
        {
            key: 'output',
            display: 'section',
            label: 'Output',
            icon: 'sliders',
            props: ['return_deleted'],
        },
    ],
    props: {
        table_name: supabaseCommon.table_name,
        schema: supabaseCommon.schema,
        delete_warning: Property.MarkDown({
            value: 'Every row that matches is deleted. This cannot be undone.',
            variant: MarkdownVariant.WARNING,
        }),
        filter_column: supabaseCommon.filter_column,
        filter_type: Property.StaticDropdown({
            displayName: 'Condition',
            description: 'How the column is compared with the value.',
            required: true,
            defaultValue: 'in',
            options: {
                options: [
                    { label: 'Equals', value: 'eq' },
                    { label: 'Does not equal', value: 'neq' },
                    { label: 'Is one of', value: 'in' },
                    { label: 'Greater than', value: 'gt' },
                    { label: 'Greater than or equal to', value: 'gte' },
                    { label: 'Less than', value: 'lt' },
                    { label: 'Less than or equal to', value: 'lte' },
                    { label: 'Is null', value: 'is_null' },
                    { label: 'Is not null', value: 'is_not_null' },
                    { label: 'Matches pattern', value: 'like' },
                    { label: 'Matches pattern, any case', value: 'ilike' }
                ]
            }
        }),
        filter_value: Property.ShortText({
            displayName: 'Value',
            description: 'Not used by Is one of, Is null or Is not null.',
            required: false,
        }),
        filter_values: Property.Array({
            displayName: 'Values',
            description: 'Used only by Is one of.',
            required: false,
        }),
        return_deleted: Property.Checkbox({
            displayName: 'Return Deleted Rows',
            description: 'Adds the deleted rows to the output.',
            required: false,
            defaultValue: false,
        })
    },
    outputSchema: deleteRowsActionOutputSchema,
    async run(context) {
        const {
            table_name,
            schema,
            filter_type,
            filter_column,
            filter_value,
            filter_values,
            return_deleted
        } = context.propsValue;

        const filter = rowFilters.buildForMatch({ operator: filter_type, value: filter_value, values: filter_values });
        const deleteQuery = supabaseClient
            .create({ auth: context.auth.props, schema })
            .from(table_name)
            .delete({ count: 'exact' })
            .filter(rowFilters.columnName(filter_column), filter.operator, filter.value);

        const { data, error, count } = return_deleted
            ? await deleteQuery.select()
            : await deleteQuery;

        if (error) {
            throw new Error(`Failed to delete rows: ${error.message}`);
        }

        return {
            success: true,
            deleted_count: count,
            ...(return_deleted ? { deleted_rows: data } : {}),
        };
    }
});
