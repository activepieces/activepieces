import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { AccountSettingsPage } from '../pages/account-settings.page';
import { e2eApi, E2eSession } from './api';
import { test as base } from './platform-users';

export const test = base.extend<{ memberAccount: MemberAccount }>({
  memberAccount: async ({ browser, baseURL, request, member }, use) => {
    const session = await signInAs({ request, email: member.email, password: member.password });
    const context = await browser.newContext({
      baseURL,
      storageState: {
        cookies: [],
        origins: [{
          origin: new URL(baseURL ?? '').origin,
          localStorage: [{ name: 'token', value: session.token }, { name: 'projectId', value: session.projectId }],
        }],
      },
    });
    const accountPage = new AccountSettingsPage(await context.newPage());
    await use({
      session,
      accountPage,
      readUser: () => e2eApi.callApi<AccountUser>({ request, session, method: 'GET', path: `/api/v1/users/${member.userId}` }),
    });
    await context.close();
  },
});

export { expect } from '@playwright/test';

async function signInAs({ request, email, password }: { request: APIRequestContext; email: string; password: string }): Promise<E2eSession> {
  const response = await e2eApi.signIn({ request, email, password });
  if (!response.ok()) {
    throw new Error(`Signing in ${email} failed with ${response.status()}: ${await response.text()}`);
  }
  const body: { token: string; projectId: string } = await response.json();
  return { token: body.token, projectId: body.projectId };
}

async function markManagedByScim({ request, session, userId, email }: {
  request: APIRequestContext;
  session: E2eSession;
  userId: string;
  email: string;
}): Promise<void> {
  const response = await request.fetch(`/api/v1/scim/v2/Users/${userId}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${session.token}` },
    data: {
      schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
      externalId: `e2e-${randomUUID()}`,
      userName: email,
      name: { givenName: 'E2E', familyName: 'Member' },
      active: true,
    },
  });
  if (!response.ok()) {
    throw new Error(`Marking ${userId} as SCIM-managed failed with ${response.status()}: ${await response.text()}`);
  }
}

function uniqueName(): string {
  return `E2E ${randomUUID().slice(0, 8)}`;
}

function picture(): { name: string; mimeType: string; buffer: Buffer } {
  return { name: 'avatar', mimeType: 'image/png', buffer: Buffer.from(ONE_PIXEL_PNG, 'base64') };
}

const ONE_PIXEL_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export const accountSettings = { markManagedByScim, uniqueName, picture };

type AccountUser = { firstName: string; lastName: string; imageUrl: string | null };

type MemberAccount = {
  session: E2eSession;
  accountPage: AccountSettingsPage;
  readUser: () => Promise<AccountUser>;
};
