import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { freshsalesAuth } from '../auth';
import { freshsalesClient } from '../common/client';
import { freshsalesRecords } from '../common/records';
import { freshsalesProps } from '../common/props';
import { appointmentOutputSchema } from '../output-schemas';

export const createAppointment = createAction({
  auth: freshsalesAuth,
  name: 'create_appointment',
  displayName: 'Create Appointment',
  description: 'Schedule an appointment, optionally linked to a record',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Creates a Freshsales appointment with a start and end time, optionally linked to a contact, account or deal. Returns the appointment with its ID. Not idempotent: each call creates a new appointment.',
    idempotent: false,
  },
  outputSchema: appointmentOutputSchema,
  propertyGroups: [
    {
      key: 'appointment',
      label: 'Appointment',
      icon: 'text',
      display: 'section',
      props: ['title', 'description', 'location'],
    },
    {
      key: 'when',
      label: 'When',
      icon: 'calendar',
      display: 'section',
      props: ['from_date', 'end_date', 'is_allday', 'time_zone'],
    },
    {
      key: 'related',
      label: 'Related Record',
      icon: 'user',
      display: 'section',
      props: ['targetable_type', 'targetable_id'],
    },
  ],
  props: {
    title: Property.ShortText({
      displayName: 'Title',
      placeholder: 'Demo call',
      required: true,
    }),
    from_date: Property.DateTime({
      displayName: 'Start',
      width: 'half',
      required: true,
    }),
    end_date: Property.DateTime({
      displayName: 'End',
      description: 'Cannot be before Start',
      width: 'half',
      required: true,
    }),
    time_zone: Property.ShortText({
      displayName: 'Time Zone',
      description: 'Named the way Freshsales lists it',
      placeholder: 'Eastern Time (US & Canada)',
      required: false,
    }),
    location: Property.ShortText({
      displayName: 'Location',
      placeholder: 'Zoom',
      required: false,
    }),
    description: Property.LongText({
      displayName: 'Description',
      required: false,
    }),
    is_allday: Property.Checkbox({
      displayName: 'All Day',
      description: 'Turn on for an event with no set hours',
      required: false,
    }),
    targetable_type: freshsalesProps.targetableType({ required: false }),
    targetable_id: freshsalesProps.targetableId({ required: false }),
  },
  async run(context) {
    const fromDate = freshsalesClient.toIsoDate(context.propsValue.from_date);
    const endDate = freshsalesClient.toIsoDate(context.propsValue.end_date);
    if (fromDate && endDate && endDate < fromDate) {
      throw new Error('End must be after Start.');
    }
    const targetableId = freshsalesClient.toId({
      value: context.propsValue.targetable_id,
      field: 'Related Record ID',
    });
    const targetableType = context.propsValue.targetable_type;
    if ((targetableId === undefined) !== (targetableType === undefined || targetableType === null)) {
      throw new Error('Provide both Related To and Related Record ID, or neither.');
    }
    const appointment = freshsalesClient.pickDefined({
      title: context.propsValue.title,
      from_date: fromDate,
      end_date: endDate,
      time_zone: context.propsValue.time_zone,
      location: context.propsValue.location,
      description: context.propsValue.description,
      is_allday: context.propsValue.is_allday,
      targetable_type: targetableType,
      targetable_id: targetableId,
    });
    const response = await freshsalesClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/api/appointments',
      body: { appointment },
    });
    return freshsalesRecords.shapeTargetable(
      freshsalesClient.unwrap({ body: response, key: 'appointment' })
    );
  },
});
