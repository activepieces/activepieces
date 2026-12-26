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
  name: 'create_absence',
  classification: 'WRITE',
  displayName: 'Create Absence',
  description: 'Creates an absence in Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.absence,
  aiMetadata: {
    description:
      'Creates a new Clockodo absence (e.g. vacation, sick leave) for a user over a start/end date range, with an absence type and optional approved/half-day/sick-note flags. Use to request or record time off; requires a date range and absence type, and defaults to the requested status unless approved is set. Not idempotent: each call creates a separate absence record.',
    idempotent: false,
  },
  propertyGroups: [
    {
      key: 'absence',
      display: 'section',
      label: 'Absence',
      icon: 'calendar',
      props: ['type', 'date_since', 'date_until', 'half_days'],
    },
    {
      key: 'details',
      display: 'section',
      label: 'Details',
      icon: 'user',
      props: ['user_id', 'approved', 'sick_note', 'note'],
    },
  ],
  props: {
    date_since: Property.DateTime({
      displayName: 'Start Date',
      description: 'First day off. Enter a date only: a time can shift the day.',
      placeholder: 'e.g. 2026-03-31',
      required: true,
      width: 'half',
    }),
    date_until: Property.DateTime({
      displayName: 'End Date',
      description: 'Last day off. Enter a date only: a time can shift the day.',
      placeholder: 'e.g. 2026-03-31',
      required: true,
      width: 'half',
    }),
    type: clockodoCommon.absenceType(true),
    user_id: {
      ...clockodoCommon.user_id(false),
      description: 'Leave empty for the connected user.',
    },
    half_days: Property.Checkbox({
      displayName: 'Half Days',
      description: 'Tick for half a day. Works for a single day only.',
      required: false,
    }),
    approved: Property.Checkbox({
      displayName: 'Approved',
      description: 'Saves it as approved. Needs absence-manager rights.',
      required: false,
    }),
    note: Property.LongText({
      displayName: 'Note',
      description: 'Internal note.',
      placeholder: 'e.g. Agreed by phone',
      required: false,
    }),
    sick_note: Property.Checkbox({
      displayName: 'Sick Note',
      description: 'Tick if there is a sick note. Not allowed for every type.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const date_since = clockodoRequests.requireValue({ value: reformatDate(propsValue.date_since), field: 'Start Date' });
    const date_until = clockodoRequests.requireValue({ value: reformatDate(propsValue.date_until), field: 'End Date' });
    const type = clockodoRequests.requireValue({ value: propsValue.type, field: 'Type' });
    return makeClient(auth.props).createAbsence(
      clockodoRequests.absenceCreateBody({
        date_since,
        date_until,
        type,
        users_id: clockodoRequests.parseOptionalId({ value: propsValue.user_id, field: 'User' }),
        half_days: propsValue.half_days ? true : undefined,
        approved: propsValue.approved,
        note: emptyToNull(propsValue.note),
        sick_note: propsValue.sick_note ? true : undefined,
      })
    );
  },
});
