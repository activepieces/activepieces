import { clockodoRequests } from '../../common/requests';
import { clockodoOutputSchemas } from '../../common/output-schemas';
import { Property, createAction } from '@activepieces/pieces-framework';
import { clockodoCommon, makeClient } from '../../common';
import { clockodoAuth } from '../../auth';

export default createAction({
  auth: clockodoAuth,
  name: 'list_absences',
  classification: 'SEARCH',
  displayName: 'Get Absences',
  description: 'Fetches absences from Clockodo',
  audience: 'human',
  outputSchema: clockodoOutputSchemas.absences,
  aiMetadata: {
    description:
      'Fetches Clockodo absence records for a required year, optionally filtered to a single user. An absence is listed under the year it starts in, so one that runs from December into January is found under the December year. Use to list or report on time off; to read one absence by id instead, use Get Absence. Read-only and idempotent.',
    idempotent: true,
  },
  propertyGroups: [
    {
      key: 'absences',
      display: 'section',
      label: 'Absences to get',
      icon: 'filter',
      props: ['year', 'user_id'],
    },
  ],
  props: {
    year: Property.Number({
      displayName: 'Year',
      description: 'Four digits, e.g. 2026. Absences count in the year they start.',
      required: true,
    }),
    user_id: {
      ...clockodoCommon.user_id(false),
      description: 'Leave empty for all users.',
    },
  },
  async run({ auth, propsValue }) {
    const absences = await makeClient(auth.props).listAbsences({
      year: clockodoRequests.parseYear({ value: propsValue.year, field: 'Year' }),
      users_id: clockodoRequests.parseOptionalId({ value: propsValue.user_id, field: 'User' }),
    });
    return {
      absences,
    };
  },
});
