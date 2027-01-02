import { HttpMethod } from '@activepieces/pieces-common';
import { Property, tryCatch } from '@activepieces/pieces-framework';
import { trainingtrackerhqAuth } from '../auth';
import {
  TthqEmployee,
  tthqRequest,
  TthqTrainingProgram,
} from './client';

export const employeeIdDropdown = Property.Dropdown({
  auth: trainingtrackerhqAuth,
  displayName: 'Employee',
  description: 'Select an active employee from your TrainingTrackerHQ workspace.',
  required: true,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return {
        disabled: true,
        options: [],
        placeholder: 'Connect your TrainingTrackerHQ account first.',
      };
    }

    const { data, error } = await tryCatch(() =>
      tthqRequest<{ data: TthqEmployee[] }>({
        apiKey: auth.secret_text,
        method: HttpMethod.GET,
        path: '/people',
        queryParams: { active: 'true', limit: '100' },
      })
    );

    if (error || !data) {
      return {
        disabled: true,
        options: [],
        placeholder: 'Unable to load employees. Check your API key.',
      };
    }

    return {
      disabled: false,
      options: data.data.map((emp) => ({
        label: emp.email ? `${emp.name} (${emp.email})` : emp.name,
        value: emp.id,
      })),
    };
  },
});

export const trainingItemIdDropdown = Property.Dropdown({
  auth: trainingtrackerhqAuth,
  displayName: 'Training Program',
  description: 'Select a training item/program from your TrainingTrackerHQ workspace.',
  required: true,
  refreshers: [],
  options: async ({ auth }) => {
    if (!auth) {
      return {
        disabled: true,
        options: [],
        placeholder: 'Connect your TrainingTrackerHQ account first.',
      };
    }

    const { data, error } = await tryCatch(() =>
      tthqRequest<{ data: TthqTrainingProgram[] }>({
        apiKey: auth.secret_text,
        method: HttpMethod.GET,
        path: '/programs',
        queryParams: { limit: '100' },
      })
    );

    if (error || !data) {
      return {
        disabled: true,
        options: [],
        placeholder: 'Unable to load training programs. Check your API key.',
      };
    }

    return {
      disabled: false,
      options: data.data
        .filter((prog) => prog.active !== 0 && prog.active !== false)
        .map((prog) => ({
          label: prog.name,
          value: prog.id,
        })),
    };
  },
});
