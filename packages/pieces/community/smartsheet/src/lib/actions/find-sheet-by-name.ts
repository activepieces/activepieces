import { createAction, Property, MarkdownVariant } from '@activepieces/pieces-framework';
import { httpClient, HttpMethod, HttpRequest } from '@activepieces/pieces-common';
import { smartsheetAuth } from '../auth';
import { smartsheetCommon } from '../common';

export const findSheetByName = createAction({
  auth: smartsheetAuth,
  name: 'find_sheet_by_name',
  classification: 'SEARCH',
  displayName: 'Find Sheets',
  description: 'Lists sheets that match your filters.',
  audience: 'both',
  aiMetadata: { description: 'Lists the sheets the account can access in Smartsheet. Leaving the name filter empty returns all sheets, while supplying a name filters to partial (or exact) matches. Use to resolve a sheet name to its sheet ID or to enumerate available sheets before another action; results can be filtered by access level and modification date. Read-only and idempotent.', idempotent: true },
  propertyGroups: [
    { key: 'name', display: 'section', label: 'Search', icon: 'text', props: ['sheet_name', 'exact_match'] },
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['access_level_filter', 'modified_since', 'created_date_range'] },
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['paging_note', 'include_all', 'page', 'page_size', 'sort_by'] },
  ],
  props: {
    sheet_name: Property.ShortText({
      displayName: 'Sheet Name',
      description: 'Matches part of the name. Empty: lists all sheets.',
      placeholder: 'Project Plan',
      required: false,
    }),

    exact_match: Property.Checkbox({
      displayName: 'Exact Match',
      description: 'The whole name must match. Upper and lower case are ignored.',
      required: false,
      defaultValue: false,
    }),

    access_level_filter: Property.StaticMultiSelectDropdown({
      displayName: 'Your Access Level',
      description: 'Empty: any. For Commenter, set API Access Level to Commenter.',
      required: false,
      options: {
        options: [
          { label: 'Owner', value: 'OWNER' },
          { label: 'Admin', value: 'ADMIN' },
          { label: 'Editor (with sharing)', value: 'EDITOR_SHARE' },
          { label: 'Editor', value: 'EDITOR' },
          { label: 'Commenter', value: 'COMMENTER' },
          { label: 'Viewer', value: 'VIEWER' },
        ],
      },
    }),

    modified_since: Property.DateTime({
      displayName: 'Modified Since',
      description: 'Only sheets changed on or after this date.',
      required: false,
    }),

    created_date_range: Property.StaticDropdown({
      displayName: 'Created',
      required: false,
      options: {
        options: [
          { label: 'All time', value: 'all' },
          { label: 'Last 7 days', value: 'week' },
          { label: 'Last 30 days', value: 'month' },
          { label: 'Last 90 days', value: 'quarter' },
          { label: 'Last 365 days', value: 'year' },
        ],
      },
    }),

    paging_note: Property.MarkDown({
      value: 'Name, access and created filters only check the page you load. Turn on **Include All Results** to check every sheet.',
      variant: MarkdownVariant.WARNING,
    }),

    include_all: Property.Checkbox({
      displayName: 'Include All Results',
      description: 'Loads every page, so filters check all results.',
      required: false,
      defaultValue: false,
    }),

    page: Property.Number({
      displayName: 'Page',
      description: 'Not used with Include All Results.',
      width: 'half',
      required: false,
      defaultValue: 1,
    }),

    page_size: Property.Number({
      displayName: 'Page Size',
      description: 'Up to 10,000.',
      width: 'half',
      required: false,
      defaultValue: 100,
    }),

    sort_by: Property.StaticDropdown({
      displayName: 'Sort By',
      required: false,
      defaultValue: 'name',
      options: {
        options: [
          { label: 'Sheet Name', value: 'name' },
          { label: 'Creation Date (newest first)', value: 'created_desc' },
          { label: 'Creation Date (oldest first)', value: 'created_asc' },
          { label: 'Modified Date (newest first)', value: 'modified_desc' },
          { label: 'Modified Date (oldest first)', value: 'modified_asc' },
          { label: 'Access Level', value: 'access' },
        ],
      },
    }),

    access_api_level: Property.StaticDropdown({
      displayName: 'API Access Level',
      description: 'With Viewer, sheets you can comment on are listed as viewer.',
      advanced: true,
      required: false,
      defaultValue: '0',
      options: {
        options: [
          { label: 'Viewer', value: '0' },
          { label: 'Commenter', value: '1' },
        ],
      },
    }),

    include_sheet_version: Property.Checkbox({
      displayName: 'Include Sheet Version',
      description: 'Adds the version number of each sheet.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),

    include_source_info: Property.Checkbox({
      displayName: 'Include Source Information',
      description: 'Adds the template or sheet each one was made from.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),

    numeric_dates: Property.Checkbox({
      displayName: 'Numeric Dates',
      description: 'Returns dates as milliseconds since 1970 instead of text.',
      advanced: true,
      required: false,
      defaultValue: false,
    }),
  },

  async run(context) {
    const {
      sheet_name,
      exact_match,
      include_all,
      page,
      page_size,
      access_api_level,
      access_level_filter,
      modified_since,
      include_sheet_version,
      include_source_info,
      numeric_dates,
      created_date_range,
      sort_by,
    } = context.propsValue;

    // Build query parameters
    const queryParams: any = {};

    // Pagination
    if (include_all) {
      queryParams.includeAll = true;
    } else {
      if (page && page > 1) {
        queryParams.page = page;
      }
      if (page_size && page_size !== 100) {
        queryParams.pageSize = Math.min(page_size, 10000); // Cap at API limit
      }
    }

    // Access level
    if (access_api_level && access_api_level !== '0') {
      queryParams.accessApiLevel = parseInt(access_api_level as string);
    }

    // Modified since filter
    if (modified_since) {
      const modifiedSince = new Date(modified_since);
      queryParams.modifiedSince = numeric_dates
        ? modifiedSince.getTime().toString()
        : modifiedSince.toISOString();
    }

    // Include options
    const includeOptions: string[] = [];
    if (include_sheet_version) {
      includeOptions.push('sheetVersion');
    }
    if (include_source_info) {
      includeOptions.push('source');
    }
    if (includeOptions.length > 0) {
      queryParams.include = includeOptions.join(',');
    }

    // Numeric dates
    if (numeric_dates) {
      queryParams.numericDates = true;
    }

    const apiUrl = `${smartsheetCommon.baseUrl}/sheets`;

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
      const sheetData = response.body;

      // Apply client-side filters
      let filteredSheets = sheetData.data || [];

      // Filter by sheet name if specified
      if (sheet_name) {
        const searchName = (sheet_name as string).toLowerCase();
        filteredSheets = filteredSheets.filter((sheet: any) => {
          const sheetName = sheet.name.toLowerCase();
          return exact_match ?
            sheetName === searchName :
            sheetName.includes(searchName);
        });
      }

      // Filter by access level
      if (access_level_filter && access_level_filter.length > 0) {
        filteredSheets = filteredSheets.filter((sheet: any) =>
          access_level_filter.includes(sheet.accessLevel)
        );
      }

      // Filter by creation date range
      if (created_date_range && created_date_range !== 'all') {
        const now = new Date();
        const cutoffDate = new Date();

        switch (created_date_range) {
          case 'week': {
            cutoffDate.setDate(now.getDate() - 7);
            break;
          }
          case 'month': {
            cutoffDate.setDate(now.getDate() - 30);
            break;
          }
          case 'quarter': {
            cutoffDate.setDate(now.getDate() - 90);
            break;
          }
          case 'year': {
            cutoffDate.setDate(now.getDate() - 365);
            break;
          }
        }

        filteredSheets = filteredSheets.filter((sheet: any) => {
          const createdDate = new Date(sheet.createdAt);
          return createdDate >= cutoffDate;
        });
      }

      // Sort results
      if (sort_by) {
        filteredSheets.sort((a: any, b: any) => {
          switch (sort_by) {
            case 'name':
              return a.name.localeCompare(b.name);
            case 'created_desc':
              return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            case 'created_asc':
              return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
            case 'modified_desc':
              return new Date(b.modifiedAt).getTime() - new Date(a.modifiedAt).getTime();
            case 'modified_asc':
              return new Date(a.modifiedAt).getTime() - new Date(b.modifiedAt).getTime();
            case 'access': {
              const accessOrder = ['OWNER', 'ADMIN', 'EDITOR_SHARE', 'EDITOR', 'COMMENTER', 'VIEWER'];
              return accessOrder.indexOf(a.accessLevel) - accessOrder.indexOf(b.accessLevel);
            }
            default:
              return 0;
          }
        });
      }

      // Organize sheets by access level for analysis
      const sheetsByAccess: any = {};
      const sheetsBySource: any = {};

      filteredSheets.forEach((sheet: any) => {
        // Group by access level
        if (!sheetsByAccess[sheet.accessLevel]) {
          sheetsByAccess[sheet.accessLevel] = [];
        }
        sheetsByAccess[sheet.accessLevel].push(sheet);

        // Group by source type (if source info is included)
        if (sheet.source) {
          const sourceType = sheet.source.type || 'unknown';
          if (!sheetsBySource[sourceType]) {
            sheetsBySource[sourceType] = [];
          }
          sheetsBySource[sourceType].push(sheet);
        }
      });

      // Calculate date-based statistics
      const now = new Date();
      const recentlyModified = filteredSheets.filter((sheet: any) => {
        const modifiedDate = new Date(sheet.modifiedAt);
        const daysDiff = (now.getTime() - modifiedDate.getTime()) / (1000 * 3600 * 24);
        return daysDiff <= 7;
      }).length;

      const recentlyCreated = filteredSheets.filter((sheet: any) => {
        const createdDate = new Date(sheet.createdAt);
        const daysDiff = (now.getTime() - createdDate.getTime()) / (1000 * 3600 * 24);
        return daysDiff <= 7;
      }).length;

      return {
        success: true,

        // Pagination info
        pagination: {
          page_number: sheetData.pageNumber,
          page_size: sheetData.pageSize,
          total_pages: sheetData.totalPages,
          total_count: sheetData.totalCount,
          filtered_count: filteredSheets.length,
        },

        // Main results
        sheets: filteredSheets,

        // Organized results
        sheets_by_access_level: sheetsByAccess,
        sheets_by_source_type: sheetsBySource,

        // Summary statistics
        summary: {
          total_sheets: filteredSheets.length,
          owned_sheets: (sheetsByAccess.OWNER || []).length,
          admin_sheets: (sheetsByAccess.ADMIN || []).length,
          editor_sheets: ((sheetsByAccess.EDITOR || []).length + (sheetsByAccess.EDITOR_SHARE || []).length),
          commenter_sheets: (sheetsByAccess.COMMENTER || []).length,
          viewer_sheets: (sheetsByAccess.VIEWER || []).length,
          recently_modified: recentlyModified,
          recently_created: recentlyCreated,
          sheets_with_source: Object.values(sheetsBySource).flat().length,
        },

        // Access level breakdown
        access_breakdown: Object.keys(sheetsByAccess).map(level => ({
          access_level: level,
          count: sheetsByAccess[level].length,
          percentage: Math.round((sheetsByAccess[level].length / filteredSheets.length) * 100),
        })),

        // Applied filters info
        filters_applied: {
          name_filter: sheet_name || null,
          exact_match: exact_match,
          access_levels: access_level_filter || [],
          modified_since: modified_since || null,
          created_date_range: created_date_range || 'all',
          sort_by: sort_by || 'name',
        },

        // API options used
        api_options: {
          access_api_level: access_api_level,
          include_sheet_version: include_sheet_version,
          include_source_info: include_source_info,
          numeric_dates: numeric_dates,
        },
      };
    } catch (error: any) {
      if (error.response?.status === 400) {
        const errorBody = error.response.body;
        throw new Error(`Bad Request: ${errorBody?.message || 'Invalid request parameters'}`);
      } else if (error.response?.status === 403) {
        throw new Error('Insufficient permissions to access sheets listing');
      } else if (error.response?.status === 429) {
        throw new Error('Rate limit exceeded. Please try again later.');
      }

      throw new Error(`Failed to retrieve sheets: ${error.message}`);
    }
  },
});
