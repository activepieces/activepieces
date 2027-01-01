import { Property, createAction } from '@activepieces/pieces-framework';
import { railwatchAuth } from '../common/auth';
import { listMyMonitors } from '../common/client';
import { verticalDropdownProp } from '../common/props';

export const findMonitorsAction = createAction({
  auth: railwatchAuth,
  name: 'find_monitors',
  classification: 'SEARCH',
  displayName: 'Find Monitors',
  description:
    'List and filter your RailWatch monitors by vertical, watch ID, name, or Wellfound location and keyword query.',
  audience: 'both',
  aiMetadata: {
    description:
      'Lists the active RailWatch monitors on the connected account, optionally filtered by vertical, exact monitor ID, name substring or query substring. Use this to look up a monitor ID before pausing it; read-only, so repeating the call is safe.',
    idempotent: true,
  },
  props: {
    vertical: verticalDropdownProp(false),
    watchId: Property.ShortText({
      displayName: 'Monitor ID',
      description: 'Optional exact monitor watchId to match.',
      required: false,
    }),
    name: Property.ShortText({
      displayName: 'Name Filter',
      description: 'Optional case-insensitive substring matched against monitor name.',
      required: false,
    }),
    query: Property.ShortText({
      displayName: 'Query Filter',
      description: 'Optional case-insensitive substring matched against the watched query.',
      required: false,
    }),
  },
  async run(context) {
    const monitors = await listMyMonitors(context.auth.access_token);
    const { vertical, watchId, name, query } = context.propsValue;
    const nameNeedle = name ? name.toLowerCase() : '';
    const queryNeedle = query ? query.toLowerCase() : '';

    return monitors.filter((monitor) => {
      if (vertical && monitor.vertical !== vertical) {
        return false;
      }
      if (watchId && monitor.watchId !== watchId) {
        return false;
      }
      if (nameNeedle && !monitor.name.toLowerCase().includes(nameNeedle)) {
        return false;
      }
      if (queryNeedle && !monitor.query.toLowerCase().includes(queryNeedle)) {
        return false;
      }
      return true;
    });
  },
});
