import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import {
  clockodoCommon,
  emptyToNull,
  makeClient,
  reformatDate,
} from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'update_absence',
  classification: 'WRITE',
  displayName: 'Update Absence',
  description: 'Updates an absence in Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.absence,
  aiMetadata: {
    description:
      'Modifies an existing Clockodo absence identified by absence_id, changing its date range, type, status (e.g. approve or decline a request), half-day flag, note, or sick-note flag. Use to amend or approve an absence rather than creating a new one (use Create Absence for new records). Idempotent: applying the same field values to the same absence_id converges to the same state.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Absence to update',
      icon: 'calendar',
      props: ['absence_id'],
    },
    {
      key: 'changes',
      display: 'section',
      label: 'Changes',
      icon: 'sliders',
      props: ['update_info', 'type', 'status', 'date_since', 'date_until', 'half_days_status', 'sick_note_status', 'note'],
    },
  ],
  props: {
    update_info: clockodoCommon.updateInfo(),
    absence_id: Property.Number({
      displayName: 'Absence ID',
      description: 'Numeric ID of the absence (from Get Absences).',
      required: true,
    }),
    date_since: Property.DateTime({
      displayName: 'Start Date',
      description: 'First day off. Enter a date only: a time can shift the day.',
      placeholder: 'e.g. 2026-03-31',
      required: false,
      width: 'half',
    }),
    date_until: Property.DateTime({
      displayName: 'End Date',
      description: 'Last day off. Enter a date only: a time can shift the day.',
      placeholder: 'e.g. 2026-03-31',
      required: false,
      width: 'half',
    }),
    type: clockodoCommon.absenceType(false),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Clockodo allows only some status changes.',
      required: false,
      options: {
        options: [
          { value: 0, label: 'Requested' },
          { value: 1, label: 'Approved' },
          { value: 2, label: 'Declined' },
          { value: 3, label: 'Approval cancelled' },
          { value: 4, label: 'Request cancelled' },
        ],
      },
    }),
    half_days: clockodoCommon.legacyCheckbox({ displayName: 'Half Days', statusName: 'Half Days Status' }),
    half_days_status: clockodoCommon.keepYesNo({
      displayName: 'Half Days Status',
      description: 'Yes for half a day, No for full days.',
    }),
    note: Property.LongText({
      displayName: 'Note',
      description: 'Internal note.',
      placeholder: 'e.g. Agreed by phone',
      required: false,
    }),
    sick_note: clockodoCommon.legacyCheckbox({ displayName: 'Sick Note', statusName: 'Sick Note Status' }),
    sick_note_status: clockodoCommon.keepYesNo({
      displayName: 'Sick Note Status',
      description: 'Whether there is a sick note. Not allowed for every type.',
    }),
  },
  async run({ auth, propsValue }) {
    const id = clockodoRequests.parseId({ value: propsValue.absence_id, field: 'Absence ID' });
    const client = makeClient(auth.props);
    const half_days = clockodoRequests.checkboxOrStatus({ checkbox: propsValue.half_days, status: propsValue.half_days_status, field: 'Half Days Status' });
    return client.updateAbsence({
      id,
      request: clockodoRequests.absenceUpdateBody({
        date_since: reformatDate(propsValue.date_since),
        date_until: reformatDate(propsValue.date_until),
        type: propsValue.type ?? undefined,
        status: propsValue.status ?? undefined,
        half_days,
        note: emptyToNull(propsValue.note),
        sick_note: clockodoRequests.checkboxOrStatus({ checkbox: propsValue.sick_note, status: propsValue.sick_note_status, field: 'Sick Note Status' }),
      }),
    });
  },
});
