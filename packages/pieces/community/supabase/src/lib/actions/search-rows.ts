import { createAction, Property } from "@activepieces/pieces-framework";
import { supabaseAuth } from '../auth';
import { supabaseClient } from "../common/client";
import { rowFilters } from "../common/filters";
import { isRecord } from "../common/is-record";
import { supabaseCommon } from "../common/props";
import { searchRowsActionOutputSchema } from '../output-schemas';
import { supabaseSchema } from '../common/schema';

export const searchRows = createAction({
    name: 'search_rows',
    classification: 'SEARCH',
    displayName: 'Search Rows',
    description: 'Search for rows in a table with filters and pagination',
    audience: 'both',
    aiMetadata: { description: 'Queries rows from a Supabase table, applying an optional list of column filters (equality, comparison, LIKE, in-list, JSON containment) with column selection and page-based pagination. Use to look up or list records before acting on them, or to fetch a specific subset. Read-only and idempotent.', idempotent: true },
    auth: supabaseAuth,
    propertyGroups: [
        {
            key: 'query',
            display: 'section',
            label: 'Query',
            icon: 'filter',
            props: ['table_name', 'schema', 'columns', 'filters', 'order_by', 'order_direction'],
        },
        {
            key: 'paging',
            display: 'section',
            label: 'Pagination',
            icon: 'sliders',
            props: ['page', 'pageSize', 'countOption'],
        },
    ],
    props: {
        table_name: supabaseCommon.table_name,
        schema: supabaseCommon.schema,
        columns: Property.ShortText({
            displayName: 'Columns',
            description: 'Comma-separated. Leave empty to return every column. Put a name with spaces in double quotes.',
            placeholder: 'id, name, email',
            required: false,
        }),
        filters: Property.Array({
            displayName: 'Filters',
            description: 'A row is returned only if it matches every filter.',
            required: false,
            properties: {
                field: Property.ShortText({
                    displayName: 'Column',
                    description: 'Use ->> for a JSON key.',
                    placeholder: 'address->>city',
                    required: true,
                }),
                operator: Property.StaticDropdown({
                    displayName: 'Condition',
                    description: 'One of: eq, neq, gt, gte, lt, lte, like, ilike, is, in, contains, containedBy.',
                    required: true,
                    options: {
                        options: [
                            { label: 'Equals', value: 'eq' },
                            { label: 'Does not equal', value: 'neq' },
                            { label: 'Greater than', value: 'gt' },
                            { label: 'Greater than or equal to', value: 'gte' },
                            { label: 'Less than', value: 'lt' },
                            { label: 'Less than or equal to', value: 'lte' },
                            { label: 'Matches pattern', value: 'like' },
                            { label: 'Matches pattern, any case', value: 'ilike' },
                            { label: 'Is', value: 'is' },
                            { label: 'Is one of', value: 'in' },
                            { label: 'Contains', value: 'contains' },
                            { label: 'Is contained by', value: 'containedBy' },
                        ]
                    }
                }),
                value: Property.ShortText({
                    displayName: 'Value',
                    description: 'For Is one of, separate values with commas. Put a value that has a comma in double quotes.',
                    placeholder: 'active',
                    required: true,
                }),
            }
        }),
        order_by: supabaseCommon.order_by,
        order_direction: Property.StaticDropdown({
            displayName: 'Order Direction',
            description: 'Used only with Order By.',
            required: false,
            defaultValue: 'asc',
            options: {
                options: [
                    { label: 'Ascending', value: 'asc' },
                    { label: 'Descending', value: 'desc' },
                ]
            }
        }),
        page: Property.Number({
            displayName: 'Page',
            description: 'Starts at 1.',
            required: false,
            defaultValue: 1,
        }),
        pageSize: Property.Number({
            displayName: 'Rows Per Page',
            description: 'Between 1 and 1000.',
            required: false,
            defaultValue: 20,
            display: 'stepper',
            min: 1,
            max: 1000,
            step: 1,
        }),
        countOption: Property.StaticDropdown({
            displayName: 'Total Count',
            description: 'Leave empty to skip counting; count is then 0.',
            required: false,
            options: {
                options: [
                    { label: 'Exact', value: 'exact' },
                    { label: 'Planned', value: 'planned' },
                    { label: 'Estimated', value: 'estimated' },
                ]
            }
        }),
    },
    outputSchema: searchRowsActionOutputSchema,
    async run(context) {
        const { table_name, schema, columns, filters, order_by, order_direction, page, pageSize, countOption } = context.propsValue;
        const auth = context.auth.props;

        const currentPage = Math.max(1, page || 1);
        const currentPageSize = Math.min(1000, Math.max(1, pageSize || 20));
        const from = (currentPage - 1) * currentPageSize;
        const to = from + currentPageSize - 1;

        const rowFilterList = (filters ?? []).map(readFilter);
        const isGrouped = /\b(count|sum|avg|min|max)\(\)/.test(columns ?? '');
        const primaryKey = isGrouped ? [] : await supabaseSchema.primaryKey({ auth, schema, table: table_name });

        const baseQuery = supabaseClient
            .create({ auth, schema })
            .from(table_name)
            .select(columns || '*', { count: readCountOption(countOption) });
        const filteredQuery = rowFilterList.reduce(
            (query, { field, operator, value }) => query.filter(field, operator, value),
            baseQuery
        );
        const chosenOrderQuery = order_by
            ? filteredQuery.order(orderName(order_by), { ascending: order_direction !== 'desc' })
            : filteredQuery;
        const query = primaryKey
            .filter((column) => column !== order_by)
            .reduce((ordered, column) => ordered.order(orderName(column)), chosenOrderQuery)
            .range(from, to);

        const { data, error, count } = await query;

        if (error) {
            throw new Error(`Database query failed: ${error.message}`);
        }

        return {
            data: data || [],
            count: count || 0,
            page: currentPage,
            pageSize: currentPageSize,
            total_pages: count ? Math.ceil(count / currentPageSize) : 0,
            range: {
                from,
                to,
                returned: data?.length || 0
            }
        };
    },
});

function readFilter(filter: unknown): { field: string; operator: string; value: string } {
    if (!isRecord(filter) || !filter['field'] || !filter['operator']) {
        throw new Error('Filter must have both field and operator specified');
    }
    return {
        field: rowFilters.columnName(String(filter['field']).trim()),
        ...rowFilters.build({ operator: filter['operator'], value: filter['value'] }),
    };
}

function orderName(column: string): string {
    const isReady = /^[\p{L}\p{N}_ ]+$/u.test(column) || column.includes('->') || /^".*"$/.test(column);
    return isReady ? column : `"${column.replace(/(["\\])/g, '\\$1')}"`;
}

function readCountOption(option: string | undefined): 'exact' | 'planned' | 'estimated' | undefined {
    return option === 'exact' || option === 'planned' || option === 'estimated' ? option : undefined;
}
