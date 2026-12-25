import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod, HttpRequest } from '@activepieces/pieces-common';
import { smartsheetAuth } from '../auth';
import { smartsheetCommon } from '../common';

export const findRowsByQuery = createAction({
  auth: smartsheetAuth,
  name: 'find_rows_by_query',
  classification: 'SEARCH',
  displayName: 'Find Row',
  description: 'Searches one sheet or every sheet you can open.',
  audience: 'both',
  aiMetadata: { description: 'Runs a text search in Smartsheet and returns matching items. The search scope switches between two modes: a single sheet (requires its sheet ID) or every sheet the account can access. Use to locate rows (or other object types such as comments, attachments, or sheets) by keyword before acting on them; results can be narrowed by content scope, object type, and modified-since date. Read-only and idempotent.', idempotent: true },
  propertyGroups: [
    { key: 'search', display: 'section', label: 'Search', icon: 'text', props: ['search_scope', 'sheet_id', 'query'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'filter', props: ['object_types_filter', 'max_results'] },
    { key: 'all_sheets', display: 'section', label: 'All Sheets Options', icon: 'sliders', props: ['all_sheets_note', 'search_scopes', 'modified_since', 'include_favorites'] },
  ],
  props: {
    search_scope: Property.StaticDropdown({
      displayName: 'Search In',
      display: 'cards',
      required: true,
      defaultValue: 'specific_sheet',
      options: {
        options: [
          { label: 'One Sheet', value: 'specific_sheet', description: 'Pick it below' },
          { label: 'All Sheets', value: 'all_sheets', description: 'You can open' },
        ],
      },
    }),

    sheet_id: smartsheetCommon.sheet_id({ required: false, description: 'Needed when you search one sheet.' }),

    query: Property.ShortText({
      displayName: 'Search Query',
      description: 'Put an exact phrase in double quotes.',
      placeholder: 'Acme renewal',
      required: true,
    }),

    object_types_filter: Property.StaticMultiSelectDropdown({
      displayName: 'Result Types',
      description: 'Empty: returns every type.',
      required: false,
      options: {
        options: [
          { label: 'Rows', value: 'row' },
          { label: 'Sheets', value: 'sheet' },
          { label: 'Attachments', value: 'attachment' },
          { label: 'Comments', value: 'discussion' },
          { label: 'Dashboards', value: 'dashboard' },
          { label: 'Reports', value: 'report' },
          { label: 'Folders', value: 'folder' },
          { label: 'Templates', value: 'template' },
          { label: 'Workspaces', value: 'workspace' },
          { label: 'Summary Fields', value: 'summaryField' },
        ],
      },
    }),

    max_results: Property.Number({
      displayName: 'Max Results',
      description: 'Up to 100 results.',
      required: false,
      defaultValue: 50,
    }),

    all_sheets_note: Property.MarkDown({
      value: 'These options only work when you search all sheets.',
      variant: MarkdownVariant.INFO,
    }),

    search_scopes: Property.StaticMultiSelectDropdown({
      displayName: 'Content to Search',
      description: 'Empty: searches everything.',
      required: false,
      options: {
        options: [
          { label: 'Cell Data', value: 'cellData' },
          { label: 'Comments', value: 'comments' },
          { label: 'Attachments', value: 'attachments' },
          { label: 'Sheet Names', value: 'sheetNames' },
          { label: 'Folder Names', value: 'folderNames' },
          { label: 'Report Names', value: 'reportNames' },
          { label: 'Dashboard Names', value: 'sightNames' },
          { label: 'Template Names', value: 'templateNames' },
          { label: 'Workspace Names', value: 'workspaceNames' },
          { label: 'Summary Fields', value: 'summaryFields' },
        ],
      },
    }),

    modified_since: Property.DateTime({
      displayName: 'Modified Since',
      description: 'Only items changed on or after this date.',
      required: false,
    }),

    include_favorites: Property.Checkbox({
      displayName: 'Include Favorites Flag',
      description: 'Marks which results are in your favorites.',
      required: false,
      defaultValue: false,
    }),
  },

  async run(context) {
    const {
      search_scope,
      sheet_id,
      query,
      search_scopes,
      include_favorites,
      modified_since,
      max_results,
      object_types_filter,
    } = context.propsValue;

    // Validate sheet_id requirement for specific sheet search
    if (search_scope === 'specific_sheet' && !sheet_id) {
      throw new Error('Select a sheet, or search all sheets instead.');
    }

    // Build query parameters
    const queryParams: any = {
      query: query,
    };

    // Add search scopes if specified
    if (search_scopes && search_scopes.length > 0) {
      queryParams.scopes = search_scopes;
    }

    // Add include favorites flag
    if (include_favorites) {
      queryParams.include = 'favoriteFlag';
    }

    // Add modified since filter
    if (modified_since) {
      queryParams.modifiedSince = new Date(modified_since as string).toISOString();
    }

    // Determine API endpoint
    let apiUrl: string;
    if (search_scope === 'specific_sheet') {
      apiUrl = `${smartsheetCommon.baseUrl}/search/sheets/${sheet_id}`;
    } else {
      apiUrl = `${smartsheetCommon.baseUrl}/search`;
    }

    try {
      const request: HttpRequest = {
        method: HttpMethod.GET,
        url: apiUrl,
        headers: {
          'Authorization': `Bearer ${context.auth.secret_text}`,
          'Content-Type': 'application/json',
        },
        queryParams,
      };

      const response = await httpClient.sendRequest(request);
      const searchResults = response.body;

      // Filter by object types if specified
      let filteredResults = searchResults.results || [];
      if (object_types_filter && object_types_filter.length > 0) {
        filteredResults = filteredResults.filter((result: any) =>
          object_types_filter.includes(result.objectType) ||
          (result.objectType === 'sight' && object_types_filter.includes('dashboard'))
        );
      }

      // Limit results if specified
      const maxResults = Math.min(max_results || 50, 100);
      if (filteredResults.length > maxResults) {
        filteredResults = filteredResults.slice(0, maxResults);
      }

      // Organize results by type for better usability
      const resultsByType: any = {};
      filteredResults.forEach((result: any) => {
        if (!resultsByType[result.objectType]) {
          resultsByType[result.objectType] = [];
        }
        resultsByType[result.objectType].push(result);
      });

      return {
        success: true,
        total_count: searchResults.totalCount,
        returned_count: filteredResults.length,
        search_query: query,
        search_scope: search_scope,
        results: filteredResults,
        results_by_type: resultsByType,
        sheet_searched: search_scope === 'specific_sheet' ? sheet_id : 'all_accessible_sheets',

        // Summary statistics
        summary: {
          rows_found: (resultsByType.row || []).length,
          sheets_found: (resultsByType.sheet || []).length,
          attachments_found: (resultsByType.attachment || []).length,
          discussions_found: (resultsByType.discussion || []).length,
          other_objects_found: filteredResults.length -
            (resultsByType.row || []).length -
            (resultsByType.sheet || []).length -
            (resultsByType.attachment || []).length -
            (resultsByType.discussion || []).length,
        },
      };
    } catch (error: any) {
      if (error.response?.status === 400) {
        const errorBody = error.response.body;
        throw new Error(`Bad Request: ${errorBody?.message || 'Invalid request parameters'}`);
      } else if (error.response?.status === 403) {
        throw new Error('You do not have permission to run this search');
      } else if (error.response?.status === 429) {
        throw new Error('Rate limit exceeded. Please try again later.');
      }

      throw new Error(`Failed to search: ${error.message}`);
    }
  },
});
