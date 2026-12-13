import { expect, test } from '../../../fixtures/access';
import { e2eApi } from '../../../fixtures/api';

test.describe('License key', { tag: ['@feature:billing', '@surface'] }, () => {
  test('a platform member cannot read the license key', async ({ request, session, viewer }) => {
    const { platformId } = await e2eApi.callApi<{ platformId: string }>({ request, session, method: 'GET', path: `/api/v1/projects/${session.projectId}` });
    const path = `/api/v1/platforms/${platformId}`;
    const asAdmin = await e2eApi.callApi<PlatformRead>({ request, session, method: 'GET', path });
    const asMember = await e2eApi.callApi<PlatformRead>({ request, session: viewer.session, method: 'GET', path });

    expect(typeof asAdmin.plan.licenseKey === 'string', 'The admin read no license key, so the platform has none to hide').toBe(true);
    expect(asMember.plan.licenseKey === null, 'A platform member read the license key').toBe(true);
  });
});

type PlatformRead = { plan: { licenseKey: string | null } };
