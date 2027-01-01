import { createAction, Property } from '@activepieces/pieces-framework';
import { ServiceNowRecordSchema } from '../common/types';
import { createServiceNowClient, servicenowAuth } from '../common/props';

export const resolveIncidentAction = createAction({
  auth: servicenowAuth,
  name: 'resolve_incident',
  classification: 'WRITE',
  displayName: 'Resolve or Close Incident',
  description:
    'Move an incident to Resolved or Closed with a close code and resolution notes',
  audience: 'both',
  aiMetadata: {
    description:
      'Transitions a specific incident to either the Resolved or the Closed state (selectable), writing the close code and resolution notes. Use this specialized action instead of a raw record update when closing out an incident. Idempotent: re-applying the same resolution to the same incident leaves it in the same state. Requires the incident sys_id, the target resolution, a close code, and resolution notes.',
    idempotent: true,
  },
  props: {
    incident_sys_id: Property.ShortText({
      displayName: 'Incident Sys ID',
      description:
        'In ServiceNow, right-click the form header and choose Copy sys_id.',
      placeholder: '9d385017c611228701d22104cc95c371',
      required: true,
    }),
    resolution: Property.StaticDropdown({
      displayName: 'Resolution',
      required: true,
      defaultValue: 'resolved',
      display: 'cards',
      options: {
        disabled: false,
        options: [
          { label: 'Resolved', value: 'resolved', description: 'Can reopen' },
          { label: 'Closed', value: 'closed', description: 'Final' },
        ],
      },
    }),
    close_code: Property.ShortText({
      displayName: 'Close Code',
      description: 'Must match a close code that exists on your instance.',
      placeholder: 'Solved (Permanently)',
      required: true,
    }),
    close_notes: Property.LongText({
      displayName: 'Resolution Notes',
      description: 'What fixed the incident. Shown to the caller.',
      required: true,
    }),
    resolved_by: Property.ShortText({
      displayName: 'Resolved By',
      description: 'Sys ID of the user. Empty means the connected user.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'incident',
      display: 'section',
      label: 'Incident',
      icon: 'tag',
      props: ['incident_sys_id', 'resolution'],
    },
    {
      key: 'closure',
      display: 'section',
      label: 'Resolution Details',
      icon: 'text',
      props: ['close_code', 'close_notes', 'resolved_by'],
    },
  ],
  async run(context) {
    const { incident_sys_id, resolution, close_code, close_notes, resolved_by } =
      context.propsValue;

    const fields: Record<string, unknown> = {
      state:
        resolution === 'closed' ? INCIDENT_STATE.CLOSED : INCIDENT_STATE.RESOLVED,
      close_code,
      close_notes,
    };
    if (resolved_by) {
      fields['resolved_by'] = resolved_by;
    }

    const client = createServiceNowClient(context.auth);
    const result = await client.updateRecord(
      'incident',
      incident_sys_id,
      fields
    );

    return ServiceNowRecordSchema.parse(result);
  },
});

const INCIDENT_STATE = {
  RESOLVED: '6',
  CLOSED: '7',
} as const;
