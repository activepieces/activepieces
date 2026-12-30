import { Property } from '@activepieces/pieces-framework';
import { railwatchAuth } from './auth';
import {
  DEFAULT_VERTICAL_SLUG,
  listMonitorVerticals,
  listMyMonitors,
} from './client';

export const verticalDropdownProp = (required: boolean) =>
  Property.Dropdown({
    auth: railwatchAuth,
    displayName: 'Monitor Vertical',
    description:
      'RailWatch monitor vertical slug (defaults to wellfound-jobs-saas for Wellfound Jobs Alert SaaS).',
    required,
    refreshers: [],
    defaultValue: DEFAULT_VERTICAL_SLUG,
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect your RailWatch account first.',
          options: [],
        };
      }
      const verticals = await listMonitorVerticals(auth.access_token);
      return {
        disabled: false,
        options: verticals.map((v) => ({
          label: v.name || v.slug,
          value: v.slug,
        })),
      };
    },
  });

export const watchIdDropdownProp = (required: boolean) =>
  Property.Dropdown({
    auth: railwatchAuth,
    displayName: 'Monitor',
    description: 'Select one of your active RailWatch monitors.',
    required,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          placeholder: 'Connect your RailWatch account first.',
          options: [],
        };
      }
      const monitors = await listMyMonitors(auth.access_token);
      return {
        disabled: false,
        options: monitors.map((m) => ({
          label: `${m.name || m.query} (${m.vertical})`,
          value: m.watchId,
        })),
      };
    },
  });
