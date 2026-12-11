import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { trainingtrackerhqAuth } from '../auth';
import { tthqRequest, TthqTrainingProgram } from '../common/client';

export const listTrainingProgramsAction = createAction({
  auth: trainingtrackerhqAuth,
  name: 'list_training_programs',
  classification: 'READ',
  displayName: 'List Training Programs',
  description: 'List training items and programs in your TrainingTrackerHQ workspace.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists training programs/items configured in the TrainingTrackerHQ workspace, including validity period in months. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of programs to return (1 to 100).',
      required: false,
      defaultValue: 50,
    }),
  },
  async run(context) {
    const res = await tthqRequest<{ data: TthqTrainingProgram[] }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/programs',
      queryParams: {
        limit: String(context.propsValue.limit ?? 50),
      },
    });
    return res.data;
  },
});
