import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { trainingtrackerhqAuth } from '../auth';
import { tthqRequest, TthqTrainingRecord } from '../common/client';
import { employeeIdDropdown, trainingItemIdDropdown } from '../common/props';

export const logTrainingCompletionAction = createAction({
  auth: trainingtrackerhqAuth,
  name: 'log_training_completion',
  classification: 'WRITE',
  displayName: 'Log Training Completion',
  description: 'Create an approved training completion record for an employee.',
  audience: 'both',
  aiMetadata: {
    description:
      'Logs a completed training record for an employee and training program in TrainingTrackerHQ. Supports optional expiry override, provider, certificate ID, notes, and idempotency requestId.',
    idempotent: false,
  },
  props: {
    employeeId: employeeIdDropdown,
    trainingItemId: trainingItemIdDropdown,
    completedOn: Property.ShortText({
      displayName: 'Completion Date (YYYY-MM-DD)',
      description: 'Date the employee completed the training (YYYY-MM-DD).',
      required: true,
    }),
    expiresOn: Property.ShortText({
      displayName: 'Expiry Date (YYYY-MM-DD)',
      description:
        'Optional explicit expiry date (YYYY-MM-DD). Leave blank to auto-calculate from the training program validity.',
      required: false,
    }),
    provider: Property.ShortText({
      displayName: 'Training Provider',
      description: 'Name of the training provider or LMS.',
      required: false,
    }),
    certificateId: Property.ShortText({
      displayName: 'Certificate ID',
      description: 'External certificate reference or credential ID.',
      required: false,
    }),
    notes: Property.LongText({
      displayName: 'Notes',
      description: 'Optional audit or completion notes.',
      required: false,
    }),
    requestId: Property.ShortText({
      displayName: 'Idempotency Request ID',
      description: 'Optional unique ID to prevent duplicate records on retries.',
      required: false,
    }),
  },
  async run(context) {
    const payload: Record<string, string> = {
      employeeId: context.propsValue.employeeId,
      trainingItemId: context.propsValue.trainingItemId,
      completedOn: context.propsValue.completedOn,
    };

    if (context.propsValue.expiresOn) payload['expiresOn'] = context.propsValue.expiresOn;
    if (context.propsValue.provider) payload['provider'] = context.propsValue.provider;
    if (context.propsValue.certificateId) payload['certificateId'] = context.propsValue.certificateId;
    if (context.propsValue.notes) payload['notes'] = context.propsValue.notes;
    if (context.propsValue.requestId) payload['requestId'] = context.propsValue.requestId;

    const res = await tthqRequest<{ data: TthqTrainingRecord; replayed?: boolean }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/records',
      body: payload,
    });
    return res;
  },
});
