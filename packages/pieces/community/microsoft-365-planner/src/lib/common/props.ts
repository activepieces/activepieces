import { DropdownState, Property } from '@activepieces/pieces-framework';

import { microsoft365PlannerAuth } from '../auth';
import { microsoft365PlannerApi } from './api';
import type { User } from './types';

function groupId<R extends boolean>({
  required,
  displayName = 'Group',
  description = 'The Microsoft 365 group that will own the plan. You must be a member of it.',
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
      const { items: groups, truncated } =
        await microsoft365PlannerApi.listGroupOptions({ auth });
      return {
        options: groups.map((group) => ({
          label: group.displayName ?? '',
          value: group.id ?? '',
        })),
        disabled: false,
        placeholder: truncated
          ? cappedPlaceholder({ count: groups.length, idName: 'a group ID' })
          : 'Select a group',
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
      const { items: users, truncated } =
        await microsoft365PlannerApi.listUserOptions({ auth });
      return {
        options: users.map((user) => ({
          label: userLabel({ user }),
          value: user.id || '',
        })),
        disabled: false,
        placeholder: truncated
          ? cappedPlaceholder({ count: users.length, idName: 'user IDs' })
          : 'Select people',
      };
    },
  });
}

function orderHint<R extends boolean>({
  required,
  displayName = 'Position Hint',
  description = 'The Order Hint of the bucket before, a space, the Order Hint of the bucket after, then "!". Leave empty for the default position.',
}: PropParams<R>) {
  return Property.ShortText({
    displayName,
    description,
    placeholder: '5637 adhg!',
    required,
    advanced: true,
  });
}

function userLabel({ user }: { user: User }): string {
  const email = user.mail || user.userPrincipalName;
  if (!user.displayName) {
    return email || 'No Name';
  }
  return email ? `${user.displayName} (${email})` : user.displayName;
}

function cappedPlaceholder({
  count,
  idName,
}: {
  count: number;
  idName: string;
}): string {
  return `First ${count} shown. For others, map ${idName}.`;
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
