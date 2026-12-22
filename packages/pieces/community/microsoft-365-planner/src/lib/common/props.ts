import { DropdownState, Property } from '@activepieces/pieces-framework';

import { microsoft365PlannerAuth } from '../auth';
import { microsoft365PlannerApi } from './api';

function groupId<R extends boolean>({
  required,
  displayName = 'Group',
  description = 'A Microsoft 365 group you are a member of.',
}: PropParams<R>) {
  return Property.Dropdown({
    auth: microsoft365PlannerAuth,
    displayName,
    description,
    required,
    refreshers: ['auth'],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Connect your account first',
        });
      }
      const groups = await microsoft365PlannerApi.listAllUnifiedGroups({
        auth,
      });
      return {
        options: groups.map((group) => ({
          label: group.displayName ?? '',
          value: group.id ?? '',
        })),
        disabled: false,
        placeholder: 'Select a group',
      };
    },
  });
}

function planId<R extends boolean>({
  required,
  displayName = 'Plan',
  description = 'Plans you are a member of.',
}: PropParams<R>) {
  return Property.Dropdown({
    auth: microsoft365PlannerAuth,
    displayName,
    description,
    required,
    refreshers: ['auth'],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Connect your account first',
        });
      }
      const plans = await microsoft365PlannerApi.listAllPlans({ auth });
      return {
        options: plans.map((plan) => ({
          label: plan.title ?? '',
          value: plan.id ?? '',
        })),
        disabled: false,
        placeholder: 'Select a plan',
      };
    },
  });
}

function bucketId<R extends boolean>({
  required,
  displayName = 'Bucket',
  description = 'Buckets in the selected plan.',
}: PropParams<R>) {
  return Property.Dropdown({
    auth: microsoft365PlannerAuth,
    displayName,
    description,
    required,
    refreshers: ['auth', 'planId'],
    options: async ({ auth, planId }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Connect your account first',
        });
      }
      if (!planId) {
        return disabledOptions({ placeholder: 'Select a plan first' });
      }
      const buckets = await microsoft365PlannerApi.listAllBuckets({
        auth,
        planId: String(planId),
      });
      return {
        options: buckets.map((bucket) => ({
          label: bucket.name ?? '',
          value: bucket.id ?? '',
        })),
        disabled: false,
        placeholder: 'Select a bucket',
      };
    },
  });
}

function taskId<R extends boolean>({
  required,
  displayName = 'Task',
  description = 'Tasks in the selected plan.',
}: PropParams<R>) {
  return Property.Dropdown({
    auth: microsoft365PlannerAuth,
    displayName,
    description,
    required,
    refreshers: ['auth', 'planId'],
    options: async ({ auth, planId }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Connect your account first',
        });
      }
      if (!planId) {
        return disabledOptions({ placeholder: 'Select a plan first' });
      }
      const tasks = await microsoft365PlannerApi.listAllTasks({
        auth,
        planId: String(planId),
      });
      return {
        options: tasks.map((task) => ({
          label: task.title ?? '',
          value: task.id ?? '',
        })),
        disabled: false,
        placeholder: 'Select a task',
      };
    },
  });
}

function assignments<R extends boolean>({
  required,
  displayName = 'Assignees',
  description = 'People to assign. Leave empty for an unassigned task.',
}: PropParams<R>) {
  return Property.MultiSelectDropdown({
    auth: microsoft365PlannerAuth,
    displayName,
    description,
    required,
    refreshers: ['auth'],
    options: async ({ auth }) => {
      if (!auth) {
        return disabledOptions({
          placeholder: 'Connect your account first',
        });
      }
      const users = await microsoft365PlannerApi.listAllUsers({ auth });
      return {
        options: users.map((user) => ({
          label: user.displayName || user.userPrincipalName || 'No Name',
          value: user.id || '',
        })),
        disabled: false,
        placeholder: 'Select people',
      };
    },
  });
}

function orderHint<R extends boolean>({
  required,
  displayName = 'Position Hint',
  description = 'Planner order hint string. Leave empty to add it at the default spot.',
}: PropParams<R>) {
  return Property.ShortText({
    displayName,
    description,
    required,
    advanced: true,
  });
}

function disabledOptions({
  placeholder,
}: {
  placeholder: string;
}): DropdownState<never> {
  return { disabled: true, options: [], placeholder };
}

export const microsoft365PlannerProps = {
  groupId,
  planId,
  bucketId,
  taskId,
  assignments,
  orderHint,
};

export type PropParams<R extends boolean> = {
  required: R;
  displayName?: string;
  description?: string;
};
