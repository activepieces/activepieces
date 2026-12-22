/**
 * @vitest-environment jsdom
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import * as React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ShowOfficialTemplatesSwitch } from '@/app/routes/platform/setup/templates/show-official-templates-switch';

const server = vi.hoisted(() => ({
  platform: { id: 'platform', showOfficialTemplates: false },
  update: vi.fn(),
}));

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/lib/authentication-session', () => ({
  authenticationSession: { getPlatformId: () => server.platform.id },
}));
vi.mock('@/api/platforms-api', () => ({
  platformApi: {
    getCurrentPlatform: async () => server.platform,
    update: server.update,
  },
}));

describe('ShowOfficialTemplatesSwitch', () => {
  beforeEach(() => {
    server.update.mockReset();
  });

  it('is off by default and saves when the admin turns it on', async () => {
    server.update.mockImplementation(async (request: object) => ({
      ...server.platform,
      ...request,
    }));
    await renderSwitch();
    expect(checked()).toBe('false');
    screen.getByText('Users only see your templates.');

    fireEvent.click(screen.getByRole('switch'));

    await screen.findByText(
      'Users see your templates first, then the official ones.',
    );
    expect(checked()).toBe('true');
    expect(server.update).toHaveBeenCalledWith(
      { showOfficialTemplates: true },
      'platform',
    );
  });

  it('stays off when saving fails', async () => {
    server.update.mockRejectedValue(new Error('offline'));
    await renderSwitch();

    fireEvent.click(screen.getByRole('switch'));

    await vi.waitFor(() => {
      expect(server.update).toHaveBeenCalledTimes(1);
      expect(saving()).toBe(false);
    });
    expect(checked()).toBe('false');
  });
});

async function renderSwitch() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <React.Suspense fallback={null}>
        <ShowOfficialTemplatesSwitch />
      </React.Suspense>
    </QueryClientProvider>,
  );
  await screen.findByRole('switch');
}

function saving() {
  return screen.getByRole('switch').hasAttribute('disabled');
}

function checked() {
  return screen.getByRole('switch').getAttribute('aria-checked');
}
