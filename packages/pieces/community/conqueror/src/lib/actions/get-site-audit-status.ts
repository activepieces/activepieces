import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { conquerorAuth } from '../auth';
import { conquerorCommon } from '../common';

export const getSiteAuditStatusAction = createAction({
  auth: conquerorAuth,
  name: 'get_site_audit_status',
  classification: 'READ',
  displayName: 'Get Site Audit Status',
  description: "Gets a site audit's progress and results summary.",
  audience: 'both',
  aiMetadata: {
    description:
      "Returns a site audit's status, current phase, pages crawled and Lighthouse progress. Use it to poll an audit started with Start Site Audit; once the status is completed, fetch the findings with Get Site Audit Issues. Leave the audit id empty for the project's latest audit. Free read, safe to retry.",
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
  },
  async run(context) {
    const { project, auditId } = context.propsValue;
    const response = await conquerorCommon.apiCall<{ status: unknown }>({
      auth: context.auth,
      method: HttpMethod.GET,
      path: conquerorCommon.projectPath({
        projectId: project,
        suffix: `/audits/${encodeURIComponent(auditId?.trim() || 'latest')}`,
      }),
    });
    return conquerorCommon.flattenRow(
      conquerorCommon.isRecord(response.status) ? response.status : {}
    );
  },
});
