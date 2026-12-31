import { createAction, Property } from '@activepieces/pieces-framework';
import { lusorAuth } from '../common/auth';
import { LusorClient } from '../common/client';
import {
  baseUrlProp,
  deviceProp,
  timeoutSecondsProp,
  waitProp,
  workspaceIdProp,
} from '../common/props';

export const crawlAction = createAction({
  auth: lusorAuth,
  name: 'crawl',
  displayName: 'Crawl Mobile App',
  description:
    'Walk multiple screens inside a mobile app from a starting app:// address.',
  props: {
    url: Property.ShortText({
      displayName: 'Starting App Address',
      description: 'Starting app:// address (for example app://settings).',
      required: true,
    }),
    limit: Property.Number({
      displayName: 'Page Limit',
      description: 'Maximum number of screens to crawl.',
      required: false,
    }),
    maxDiscoveryDepth: Property.Number({
      displayName: 'Max Discovery Depth',
      description: 'Maximum navigation depth from the starting screen.',
      required: false,
    }),
    includePaths: Property.Array({
      displayName: 'Include Paths',
      description: 'Optional list of path prefixes or patterns to include.',
      required: false,
    }),
    excludePaths: Property.Array({
      displayName: 'Exclude Paths',
      description: 'Optional list of path prefixes or patterns to exclude.',
      required: false,
    }),
    haltOnInterruption: Property.Checkbox({
      displayName: 'Halt on Interruption',
      description:
        'Stop the crawl if an unexpected login, permission, or system dialog appears.',
      required: false,
    }),
    freshLaunch: Property.Checkbox({
      displayName: 'Fresh Launch',
      description: 'Restart the app before starting the crawl.',
      required: false,
    }),
    continueFrom: Property.ShortText({
      displayName: 'Continue From',
      description: 'Optional previous crawl ID to resume from.',
      required: false,
    }),
    resume: Property.StaticDropdown({
      displayName: 'Resume Mode',
      description: 'How to resume when continueFrom is set.',
      required: false,
      options: {
        options: [
          { label: 'Continue', value: 'continue' },
          { label: 'Start Over', value: 'startOver' },
          { label: 'Goto', value: 'goto' },
        ],
      },
    }),
    scrapeOptions: Property.Json({
      displayName: 'Scrape Options',
      description:
        'Optional per-page scrape options object (formats, maxSecondsPerVideo, captureCaptions).',
      required: false,
    }),
    read: Property.StaticDropdown({
      displayName: 'Read Mode',
      description: 'How Lusor reads screens during the crawl. Defaults to hybrid.',
      required: false,
      options: {
        options: [
          { label: 'Hybrid (default)', value: 'hybrid' },
          { label: 'Screen (beta)', value: 'screen' },
        ],
      },
    }),
    device: deviceProp(),
    workspaceId: workspaceIdProp(),
    wait: waitProp('Poll until the crawl reaches a terminal status.'),
    timeoutSeconds: timeoutSecondsProp(),
    baseUrl: baseUrlProp(),
  },
  async run(context) {
    const props = context.propsValue;
    const payload: Record<string, unknown> = { url: props.url };
    if (props.limit !== undefined) payload['limit'] = props.limit;
    if (props.maxDiscoveryDepth !== undefined) {
      payload['maxDiscoveryDepth'] = props.maxDiscoveryDepth;
    }
    if (Array.isArray(props.includePaths) && props.includePaths.length > 0) {
      payload['includePaths'] = props.includePaths;
    }
    if (Array.isArray(props.excludePaths) && props.excludePaths.length > 0) {
      payload['excludePaths'] = props.excludePaths;
    }
    if (props.haltOnInterruption !== undefined) {
      payload['haltOnInterruption'] = props.haltOnInterruption;
    }
    if (props.freshLaunch !== undefined) {
      payload['freshLaunch'] = props.freshLaunch;
    }
    if (props.continueFrom) payload['continueFrom'] = props.continueFrom;
    if (props.resume) payload['resume'] = props.resume;
    if (props.scrapeOptions !== undefined) {
      payload['scrapeOptions'] = props.scrapeOptions;
    }
    if (props.read) payload['read'] = props.read;
    if (props.device) payload['device'] = props.device;
    if (props.workspaceId) payload['workspaceId'] = props.workspaceId;

    const client = new LusorClient({
      apiKey: context.auth.secret_text,
      baseUrl: props.baseUrl,
    });
    return client.crawl(payload, {
      wait: props.wait ?? true,
      timeoutSeconds: props.timeoutSeconds,
      workspaceId: props.workspaceId,
    });
  },
});
