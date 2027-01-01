import { HttpRequest, HttpResponse, httpClient } from '@activepieces/pieces-common';
import { AppConnectionType, Store } from '@activepieces/pieces-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMockActionContext, createMockPollingTriggerContext } from '@activepieces/pieces-framework';
import { railwatch } from '../src/index';
import { railwatchAuth } from '../src/lib/common/auth';
import { DEFAULT_VERTICAL_SLUG, buildWellfoundQuery } from '../src/lib/common/client';
import { createMonitorAction } from '../src/lib/actions/create-monitor';
import { findMonitorsAction } from '../src/lib/actions/find-monitors';
import { pauseMonitorAction } from '../src/lib/actions/pause-monitor';
import { newChangeAlertTrigger } from '../src/lib/triggers/new-change-alert';

const CONNECTION = {
  type: AppConnectionType.OAUTH2,
  access_token: 'tok_test',
  data: {},
};

type SendRequest = (request: HttpRequest) => Promise<HttpResponse>;

function mcpOk(structuredContent: Record<string, unknown>): HttpResponse {
  return {
    status: 200,
    headers: { 'content-type': 'application/json' },
    body: {
      jsonrpc: '2.0',
      id: 1,
      result: {
        isError: false,
        structuredContent,
      },
    },
  };
}

function mockHttp(handler: SendRequest) {
  return vi.spyOn(httpClient, 'sendRequest').mockImplementation(handler as never);
}

function memoryStore(): { backing: Map<string, unknown>; store: Store } {
  const backing = new Map<string, unknown>();
  return {
    backing,
    store: {
      put: async <T>(key: string, value: T): Promise<T> => {
        backing.set(key, value);
        return value;
      },
      get: async <T>(key: string): Promise<T | null> => {
        return (backing.has(key) ? backing.get(key) : null) as T | null;
      },
      delete: async (key: string): Promise<void> => {
        backing.delete(key);
      },
    },
  };
}

function pollingContext({
  store,
  isRepublish,
  propsValue,
}: {
  store: Store;
  isRepublish?: boolean;
  propsValue?: Record<string, unknown>;
}) {
  return {
    ...createMockPollingTriggerContext<typeof newChangeAlertTrigger.props>({
      propsValue: (propsValue ?? { limit: 25 }) as never,
    }),
    auth: CONNECTION,
    store,
    isRepublish,
    files: {
      write: async () => 'file-url',
      upload: async () => ({ id: 'file-id', url: 'file-url' }),
    },
  } as never;
}

function actionContext(propsValue: Record<string, unknown>) {
  return {
    ...createMockActionContext<typeof createMonitorAction.props>({ propsValue: propsValue as never }),
    auth: CONNECTION,
  } as never;
}

describe('railwatch piece', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exports RailWatch for Wellfound Jobs with OAuth 2.1 PKCE S256, 1 trigger and 3 actions', () => {
    expect(railwatch.displayName).toBe('RailWatch');
    expect(String(railwatch.description)).toMatch(/Wellfound startup job/i);
    expect(railwatch.auth?.type).toBe('OAUTH2');
    const auth = railwatch.auth;
    if (!auth || Array.isArray(auth)) {
      throw new Error('expected single OAuth2 auth');
    }
    expect(auth.pkce).toBe(true);
    expect(auth.pkceMethod).toBe('S256');
    expect(auth.scope).toEqual(['monitors:read', 'monitors:write']);
    expect(Object.keys(railwatch.triggers())).toEqual(['new_change_alert']);
    expect(Object.keys(railwatch.actions())).toEqual([
      'create_monitor',
      'find_monitors',
      'pause_monitor',
    ]);
    expect(railwatch.categories).toContain('HUMAN_RESOURCES');
    expect(newChangeAlertTrigger.sampleData).toMatchObject({
      vertical: 'wellfound-jobs-saas',
      changeType: 'new_job',
    });
    expect(newChangeAlertTrigger.classification).toBe('READ');
    expect(createMonitorAction.classification).toBe('WRITE');
    expect(findMonitorsAction.classification).toBe('SEARCH');
    expect(pauseMonitorAction.classification).toBe('DESTRUCTIVE');
  });

  it('auth validate succeeds on a valid Bearer token and rejects missing or failed auth', async () => {
    const seen: HttpRequest[] = [];
    mockHttp(async (request) => {
      seen.push(request);
      return mcpOk({ monitors: [] });
    });

    const valid = await railwatchAuth.validate?.({
      auth: { access_token: 'tok_valid_123', data: {} },
      server: {} as never,
    });
    expect(valid).toEqual({ valid: true });
    expect(seen).toHaveLength(1);
    expect(seen[0].headers?.['Authorization']).toBe('Bearer tok_valid_123');

    const missing = await railwatchAuth.validate?.({
      auth: { access_token: '', data: {} },
      server: {} as never,
    });
    expect(missing).toEqual({ valid: false, error: 'Missing RailWatch OAuth access token.' });

    mockHttp(async () => {
      throw new Error('HTTP 401 from https://alerts.change-monitor-alerts.com/mcp');
    });
    const invalid = await railwatchAuth.validate?.({
      auth: { access_token: 'tok_bad', data: {} },
      server: {} as never,
    });
    expect(invalid).toEqual({
      valid: false,
      error: 'HTTP 401 from https://alerts.change-monitor-alerts.com/mcp',
    });
  });

  it('buildWellfoundQuery serializes structured Wellfound filters into RailWatch token syntax', () => {
    const query = buildWellfoundQuery({
      locations: 'Berlin, London, berlin',
      keywords: 'Software Engineer, Data Scientist',
      remoteOnly: true,
      jobTypes: 'full-time, contract',
      minimumSalary: 100000,
      includeJobsWithoutSalary: false,
      maxResultsPerLocation: 50,
      maxPagesPerLocation: 5,
    });
    expect(query).toBe(
      'location:Berlin,London keyword:"software engineer","data scientist" remote full-time contract minSalary:100000 salaryOnly max:50 pages:5',
    );

    expect(buildWellfoundQuery({ locations: 'New York', keywords: 'python' })).toBe(
      'location:"New York" keyword:python max:25 pages:10',
    );

    expect(() =>
      buildWellfoundQuery({
        locations: Array.from({ length: 21 }, (_, index) => `City${index}`).join(', '),
      }),
    ).toThrow(/up to 20 locations/);
    expect(() => buildWellfoundQuery({ locations: '' })).toThrow(
      /at least one Wellfound location/,
    );
    expect(() =>
      buildWellfoundQuery({ locations: 'Berlin', jobTypes: 'temporary' }),
    ).toThrow(/Job Types accepts/);
    expect(() => buildWellfoundQuery({ locations: 'Berlin', minimumSalary: -5 })).toThrow(
      /Minimum Salary must be a whole number/,
    );
    expect(() => buildWellfoundQuery({ locations: 'Berlin', maxPagesPerLocation: 51 })).toThrow(
      /Max Pages Per Location must be a whole number between 1 and 50/,
    );
  });

  it('new_change_alert defaults to wellfound-jobs-saas, filters, deduplicates and emits oldest-first', async () => {
    const { backing, store } = memoryStore();
    let callCount = 0;
    mockHttp(async () => {
      callCount += 1;
      if (callCount === 1) {
        return mcpOk({
          events: [
            {
              eventId: 'evt_old_1',
              watchId: 'wat_wf_1',
              watchName: 'Berlin Software Engineer Jobs',
              vertical: 'wellfound-jobs-saas',
              changeType: 'new_job',
              title: 'Old Seen Role',
              summary: 'Seen before enable',
              url: 'https://wellfound.com/jobs/1',
              detectedAt: '2026-12-27T08:00:00Z',
            },
          ],
        });
      }
      return mcpOk({
        events: [
          {
            eventId: 'evt_new_salary',
            watchId: 'wat_wf_1',
            watchName: 'Berlin Software Engineer Jobs',
            vertical: 'wellfound-jobs-saas',
            changeType: 'price_increase',
            title: 'Firmware Engineer, Data Centers',
            summary: 'Salary ceiling rose from $230,000 to $250,000',
            url: 'https://wellfound.com/jobs/5320870-firmware-engineer-data-centers',
            detectedAt: '2026-12-27T09:05:00Z',
          },
          {
            eventId: 'evt_new_job',
            watchId: 'wat_wf_1',
            watchName: 'Berlin Software Engineer Jobs',
            vertical: 'wellfound-jobs-saas',
            changeType: 'new_job',
            title: 'Senior Product Engineer, Event-Driven Systems',
            summary: 'New Wellfound job in Berlin',
            url: 'https://wellfound.com/jobs/4970025-senior-product-engineer-event-driven-systems',
            detectedAt: '2026-12-27T09:00:00Z',
          },
          {
            eventId: 'evt_other_vertical',
            watchId: 'wat_2gis_1',
            watchName: 'Almaty Dentists',
            vertical: '2gis-places-saas',
            changeType: 'new_listing',
            title: 'Dental Clinic',
            summary: 'New 2GIS place',
            url: 'https://2gis.kz/almaty/firm/1',
            detectedAt: '2026-12-27T09:01:00Z',
          },
          {
            eventId: 'evt_old_1',
            watchId: 'wat_wf_1',
            watchName: 'Berlin Software Engineer Jobs',
            vertical: 'wellfound-jobs-saas',
            changeType: 'new_job',
            title: 'Old Seen Role',
            summary: 'Seen before enable',
            url: 'https://wellfound.com/jobs/1',
            detectedAt: '2026-12-27T08:00:00Z',
          },
        ],
      });
    });

    const ctx = pollingContext({ store });
    await newChangeAlertTrigger.onEnable(ctx);
    const firstPoll = await newChangeAlertTrigger.run(ctx);
    expect(firstPoll).toHaveLength(2);
    expect((firstPoll[0] as { eventId: string }).eventId).toBe('evt_new_job');
    expect((firstPoll[1] as { eventId: string }).eventId).toBe('evt_new_salary');
    expect((firstPoll[0] as { vertical: string }).vertical).toBe(DEFAULT_VERTICAL_SLUG);

    const secondPoll = await newChangeAlertTrigger.run(ctx);
    expect(secondPoll).toHaveLength(0);

    await newChangeAlertTrigger.onDisable(ctx);
    expect(backing.size).toBe(0);
  });

  it('keeps the seen checkpoint across a republish', async () => {
    const { store } = memoryStore();
    let events = [
      {
        eventId: 'evt_seed',
        watchId: 'wat_wf_1',
        watchName: 'Berlin',
        vertical: 'wellfound-jobs-saas',
        changeType: 'new_job',
        title: 'Seed',
        summary: 'Seed',
        url: 'https://wellfound.com/jobs/1',
        detectedAt: '2026-12-27T08:00:00Z',
      },
    ];
    mockHttp(async () => mcpOk({ events }));

    const enableCtx = pollingContext({ store });
    await newChangeAlertTrigger.onEnable(enableCtx);

    events = [
      {
        eventId: 'evt_between',
        watchId: 'wat_wf_1',
        watchName: 'Berlin',
        vertical: 'wellfound-jobs-saas',
        changeType: 'new_job',
        title: 'Between',
        summary: 'Between',
        url: 'https://wellfound.com/jobs/2',
        detectedAt: '2026-12-27T09:00:00Z',
      },
      ...events,
    ];

    await newChangeAlertTrigger.onDisable(pollingContext({ store, isRepublish: true }));
    await newChangeAlertTrigger.onEnable(pollingContext({ store, isRepublish: true }));

    const emitted = await newChangeAlertTrigger.run(pollingContext({ store }));
    expect(emitted.map((event) => (event as { eventId: string }).eventId)).toEqual([
      'evt_between',
    ]);
  });

  it('create_monitor builds a Wellfound query by default and strips dashboardToken and dashboardUrl', async () => {
    const requests: HttpRequest[] = [];
    mockHttp(async (request) => {
      requests.push(request);
      return mcpOk({
        ok: true,
        watchId: 'wat_wf_berlin',
        vertical: 'wellfound-jobs-saas',
        query: 'location:Berlin,London',
        intervalMinutes: 360,
        channel: 'email',
        plan: 'free',
        sharedSubscribers: 1,
        dashboardToken: 'secret_should_never_leak',
        dashboardUrl: 'https://alerts.change-monitor-alerts.com/app?token=secret_session',
      });
    });

    const result = await createMonitorAction.run(
      actionContext({
        vertical: '',
        locations: 'Berlin, London',
        keywords: 'software engineer',
        remoteOnly: true,
        jobTypes: 'full-time',
        minimumSalary: 100000,
        includeJobsWithoutSalary: false,
        maxResultsPerLocation: 25,
        maxPagesPerLocation: 10,
        name: 'Berlin Software Engineer Jobs',
      }),
    );

    expect(result).toMatchObject({
      watchId: 'wat_wf_berlin',
      vertical: 'wellfound-jobs-saas',
    });
    expect(result).not.toHaveProperty('dashboardToken');
    expect(result).not.toHaveProperty('dashboardUrl');
    const params = (requests[0].body as {
      params: { arguments: Record<string, unknown> };
    }).params;
    expect(params.arguments['vertical_slug']).toBe('wellfound-jobs-saas');
    expect(params.arguments['query']).toBe(
      'location:Berlin,London keyword:"software engineer" remote full-time minSalary:100000 salaryOnly max:25 pages:10',
    );
    expect(params.arguments['name']).toBe('Berlin Software Engineer Jobs');
  });

  it('create_monitor passes a raw query for another vertical and rejects missing input', async () => {
    const requests: HttpRequest[] = [];
    mockHttp(async (request) => {
      requests.push(request);
      return mcpOk({
        watchId: 'wat_2gis_dubai',
        vertical: '2gis-places-saas',
        query: 'coffee @ ae/dubai',
        intervalMinutes: 360,
        channel: 'email',
        plan: 'free',
        sharedSubscribers: 1,
      });
    });

    const result = await createMonitorAction.run(
      actionContext({ vertical: '2gis-places-saas', query: 'coffee @ ae/dubai' }),
    );
    expect(result).toMatchObject({ watchId: 'wat_2gis_dubai' });
    const args = (requests[0].body as { params: { arguments: Record<string, unknown> } }).params
      .arguments;
    expect(args).toEqual({
      vertical_slug: '2gis-places-saas',
      query: 'coffee @ ae/dubai',
    });

    await expect(
      createMonitorAction.run(actionContext({ vertical: '2gis-places-saas' })),
    ).rejects.toThrow(/Raw Query is required/);
    await expect(
      createMonitorAction.run(actionContext({ vertical: 'wellfound-jobs-saas' })),
    ).rejects.toThrow(/at least one Wellfound location/);
  });

  it('find_monitors filters by vertical, watchId, name and query substrings', async () => {
    mockHttp(async () =>
      mcpOk({
        monitors: [
          {
            watchId: 'wat_1',
            name: 'Berlin Software Engineer Jobs',
            vertical: 'wellfound-jobs-saas',
            query: 'location:Berlin keyword:"software engineer"',
            channel: 'email',
            intervalMinutes: 360,
            active: true,
            alertsSent: 2,
            createdAt: '2026-12-27T10:00:00Z',
          },
          {
            watchId: 'wat_2',
            name: 'London Data Roles',
            vertical: 'wellfound-jobs-saas',
            query: 'location:London keyword:"data scientist"',
            channel: 'email',
            intervalMinutes: 360,
            active: true,
            alertsSent: 0,
            createdAt: '2026-12-27T11:00:00Z',
          },
          {
            watchId: 'wat_3',
            name: 'Almaty Dentists',
            vertical: '2gis-places-saas',
            query: 'dentist in kz/almaty',
            channel: 'email',
            intervalMinutes: 360,
            active: true,
            alertsSent: 5,
            createdAt: '2026-12-27T09:00:00Z',
          },
        ],
      }),
    );

    const byQuery = await findMonitorsAction.run(
      actionContext({ vertical: 'wellfound-jobs-saas', query: 'DATA' }),
    );
    expect(byQuery).toHaveLength(1);
    expect(byQuery[0].watchId).toBe('wat_2');

    const byName = await findMonitorsAction.run(actionContext({ name: 'berlin' }));
    expect(byName).toHaveLength(1);
    expect(byName[0].watchId).toBe('wat_1');

    const byWatchId = await findMonitorsAction.run(actionContext({ watchId: 'wat_3' }));
    expect(byWatchId).toHaveLength(1);
    expect(byWatchId[0].vertical).toBe('2gis-places-saas');
  });

  it('pause_monitor calls pause_my_monitor with active false', async () => {
    const requests: HttpRequest[] = [];
    mockHttp(async (request) => {
      requests.push(request);
      return mcpOk({ ok: true, watchId: 'wat_1', active: false });
    });

    const result = await pauseMonitorAction.run(actionContext({ watchId: 'wat_1' }));
    expect(result).toMatchObject({ ok: true, active: false });
    const args = (requests[0].body as { params: { arguments: Record<string, unknown> } }).params
      .arguments;
    expect(args).toEqual({ watch_id: 'wat_1', active: false });
  });

  it('vertical dropdown excludes unconfigured preview verticals and includes wellfound-jobs-saas', async () => {
    mockHttp(async () =>
      mcpOk({
        verticals: [
          { slug: 'wellfound-jobs-saas', name: 'Wellfound Jobs Alert SaaS', configured: true },
          { slug: 'preview-only-slug', name: 'Preview Only', configured: false },
        ],
      }),
    );

    const dropdown = createMonitorAction.props.vertical;
    if (!dropdown || typeof dropdown.options !== 'function') {
      throw new Error('expected dynamic vertical dropdown');
    }
    const state = await dropdown.options({ auth: CONNECTION } as never, {} as never);
    expect(state.disabled).toBe(false);
    expect(state.options).toEqual([
      { label: 'Wellfound Jobs Alert SaaS', value: 'wellfound-jobs-saas' },
    ]);
  });
});
