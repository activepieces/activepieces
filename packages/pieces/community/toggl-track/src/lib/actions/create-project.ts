import {
  createAction,
  isNil,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { togglTrackAuth } from '../auth';
import { togglCommon } from '../common';
import { togglApi } from '../common/client';
import { togglModels, TwoProject } from '../common/models';
import { togglOutputSchemas } from '../output-schemas';

export const createProject = createAction({
  auth: togglTrackAuth,
  name: 'create_project',
  classification: 'WRITE',
  displayName: 'Create Project',
  description: 'Create a new project in a workspace.',
  audience: 'both',
  aiMetadata: {
    description:
      'Creates a project in a workspace. Needs the workspace and a name; client, privacy, billable, color, estimate, fee, and dates are optional (hourly rate and external reference are Classic only). Returns the new project. A retry creates a duplicate.',
    idempotent: false,
  },
  props: {
    workspace_id: togglCommon.workspace_id,
    name: Property.ShortText({
      displayName: 'Project Name',
      description: 'The name of the new project.',
      placeholder: 'Website Redesign',
      required: true,
    }),
    client_id: togglCommon.client_id,
    color: Property.ShortText({
      displayName: 'Project Color',
      description: 'Hex color code.',
      placeholder: '#06aaf5',
      required: false,
    }),
    external_reference: Property.ShortText({
      displayName: 'External Reference',
      description:
        'An ID from another system. Toggl Track (Classic) only.',
      required: false,
    }),
    is_private: Property.Checkbox({
      displayName: 'Private',
      description: 'Only project members can see it.',
      required: false,
      defaultValue: false,
    }),
    active: Property.Checkbox({
      displayName: 'Active',
      description:
        'Uncheck to create the project archived. Toggl Track (Classic) only.',
      required: false,
      defaultValue: true,
    }),
    template: Property.Checkbox({
      displayName: 'Template',
      description: 'Use the project as a template. Paid plans only.',
      required: false,
      defaultValue: false,
    }),
    billing_info: Property.MarkDown({
      value: 'Billing and estimate fields need a paid Toggl plan.',
      variant: MarkdownVariant.INFO,
    }),
    billable: Property.Checkbox({
      displayName: 'Billable',
      description: 'Time tracked on this project is billable.',
      required: false,
      defaultValue: false,
    }),
    rate: Property.Number({
      displayName: 'Hourly Rate',
      description:
        'Per hour, in the workspace currency. Toggl Track (Classic) only.',
      required: false,
      width: 'half',
    }),
    fixed_fee: Property.Number({
      displayName: 'Fixed Fee',
      description: 'In the workspace currency.',
      required: false,
      width: 'half',
    }),
    estimated_hours: Property.Number({
      displayName: 'Estimated Hours',
      description: 'Hours you expect the project to take.',
      required: false,
    }),
    auto_estimates: Property.Checkbox({
      displayName: 'Auto Estimates',
      description: 'Use the sum of the task estimates.',
      required: false,
      defaultValue: false,
    }),
    start_date: Property.ShortText({
      displayName: 'Start Date',
      description: 'First day of the project.',
      placeholder: 'YYYY-MM-DD',
      required: false,
      width: 'half',
    }),
    end_date: Property.ShortText({
      displayName: 'End Date',
      description: 'Last day of the project.',
      placeholder: 'YYYY-MM-DD',
      required: false,
      width: 'half',
    }),
  },
  propertyGroups: [
    {
      key: 'project',
      display: 'section',
      label: 'Project',
      icon: 'file',
      props: ['workspace_id', 'name', 'client_id', 'color', 'external_reference'],
    },
    {
      key: 'settings',
      display: 'section',
      label: 'Settings',
      icon: 'sliders',
      props: ['is_private', 'active', 'template'],
    },
    {
      key: 'billing',
      display: 'section',
      label: 'Billing',
      icon: 'sliders',
      props: [
        'billing_info',
        'billable',
        'rate',
        'fixed_fee',
        'estimated_hours',
        'auto_estimates',
      ],
    },
    {
      key: 'timeframe',
      display: 'section',
      label: 'Timeframe',
      icon: 'calendar',
      props: ['start_date', 'end_date'],
    },
  ],
  outputSchema: togglOutputSchemas.project,
  async run(context) {
    const {
      name,
      is_private,
      billable,
      template,
      external_reference,
      color,
      active,
      auto_estimates,
      estimated_hours,
      rate,
      fixed_fee,
      start_date,
      end_date,
    } = context.propsValue;
    const auth = context.auth;
    const workspaceId = togglApi.requireId({
      value: context.propsValue.workspace_id,
      label: 'Workspace',
    });
    const clientId = togglApi.optionalId({
      value: context.propsValue.client_id,
      label: 'Client',
    });

    if (togglApi.isTwo(auth)) {
      const currency = isNil(fixed_fee)
        ? undefined
        : (
            await togglApi.request<{ currency: string }>({
              auth,
              method: togglApi.HttpMethod.GET,
              path: `/workspaces/${workspaceId}/currency`,
            })
          ).currency;
      const created = await togglApi.request<TwoProject>({
        auth,
        method: togglApi.HttpMethod.POST,
        path: togglApi.twoWorkspacePath({
          auth,
          workspaceId,
          path: '/projects',
        }),
        body: {
          name,
          private: is_private,
          billable,
          is_template: template,
          auto_compute_estimates: auto_estimates,
          ...(isNil(clientId) ? {} : { client_id: clientId }),
          ...(color ? { color } : {}),
          ...(isNil(estimated_hours)
            ? {}
            : { estimated_mins: Math.round(estimated_hours * 60) }),
          ...(isNil(fixed_fee) || isNil(currency)
            ? {}
            : { fixed_fee: { amount: fixed_fee, currency } }),
          ...(start_date ? { start_date } : {}),
          ...(end_date ? { end_date } : {}),
        },
      });
      return togglModels.project(created);
    }

    return togglApi.request<Record<string, unknown>>({
      auth,
      method: togglApi.HttpMethod.POST,
      path: `/workspaces/${workspaceId}/projects`,
      body: {
        name,
        is_private,
        billable,
        template,
        active,
        auto_estimates,
        ...(isNil(clientId) ? {} : { client_id: clientId }),
        ...(external_reference ? { external_reference } : {}),
        ...(color ? { color } : {}),
        ...(isNil(estimated_hours) ? {} : { estimated_hours }),
        ...(isNil(rate) ? {} : { rate }),
        ...(isNil(fixed_fee) ? {} : { fixed_fee }),
        ...(start_date ? { start_date } : {}),
        ...(end_date ? { end_date } : {}),
      },
    });
  },
});
