import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const getSiteAuditIssuesAction = createAction({
  auth: conquerorAuth,
  name: 'get_site_audit_issues',
  classification: 'SEARCH',
  displayName: 'Get Site Audit Issues',
  description: 'Gets the SEO issues a site audit found.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists the SEO issues a site audit found, most severe first, each with its page URL, details and how to fix it. Use it after Get Site Audit Status reports the audit as completed; filter by severity or issue type to narrow the list. Leave the audit id empty for the latest audit. Free read, safe to retry.',
    idempotent: true,
  },
  props: {
    project: conquerorCommon.projectDropdown,
    auditId: Property.ShortText({
      displayName: 'Audit ID',
      description:
        "The audit's id, returned by Start Site Audit as auditId. Leave empty for the project's latest audit.",
      required: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of issues to return, from 1 to 1000.',
      required: false,
      defaultValue: 50,
      min: 1,
      max: 1000,
    }),
    severity: Property.StaticDropdown({
      displayName: 'Severity',
      description: 'Only issues of this severity. Leave empty for all.',
      required: false,
      options: {
        options: [
          { label: 'Critical', value: 'critical' },
          { label: 'Warning', value: 'warning' },
          { label: 'Info', value: 'info' },
        ],
      },
    }),
    issueType: Property.ShortText({
      displayName: 'Issue Type',
      description:
        'Only issues of this type, e.g. "missing_title". Leave empty for all.',
      required: false,
    }),
    outputFormat: conquerorCommon.outputFormat,
  },
  async run(context) {
    const { project, auditId, limit, severity, issueType, outputFormat } =
      context.propsValue;
    const response = await conquerorCommon.apiCall<{
      summary: unknown[];
      issues: unknown[];
    }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: `/audits/${encodeURIComponent(
          auditId?.trim() || 'latest'
        )}/issues`,
      }),
      queryParams: conquerorCommon.toQueryParams({
        limit,
        severity,
        issueType,
      }),
    });
    if (outputFormat === 'raw') {
      return response;
    }
    return conquerorCommon
      .asRecords(response.issues)
      .map((issue) => conquerorCommon.flattenRow(issue));
  },
});
