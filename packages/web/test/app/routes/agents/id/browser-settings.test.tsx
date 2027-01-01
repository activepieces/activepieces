// @vitest-environment jsdom
/* eslint-disable jest-dom/prefer-in-document, testing-library/no-manual-cleanup -- @testing-library/jest-dom is not a dependency of packages/web, and vitest globals are off so cleanup is manual */
import { AgentBrowserApproval, AgentConfig } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { AgentBrowserSettings } from '@/app/routes/agents/id/configure-panel/browser-settings';
import { Form } from '@/components/ui/form';

globalThis.ResizeObserver = class {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
};

vi.mock('i18next', () => ({ t: (key: string) => key }));

afterEach(cleanup);

describe('the agent browser settings', () => {
  it('shows the settings once the browser is on and keeps the full config in the form', async () => {
    const { current } = renderSettings({ browser: undefined });
    expect(screen.queryByText('Allowed sites')).toBeNull();

    fireEvent.click(screen.getByRole('switch', { name: 'Browser' }));

    expect(await screen.findByText('Allowed sites')).toBeTruthy();
    expect(current().draft.browser).toEqual({
      enabled: true,
      allowedSites: [],
      approval: AgentBrowserApproval.BEFORE_SUBMIT,
      handOff: { allowed: true, waitMinutes: 10 },
      startUrl: null,
      idleTimeoutMinutes: null,
      maxDurationMinutes: null,
    });

    fireEvent.change(screen.getByPlaceholderText('portal.example.com'), {
      target: { value: 'portal.example.com\n\npartner.io' },
    });
    expect(current().draft.browser).toMatchObject({
      allowedSites: ['portal.example.com', 'partner.io'],
    });
  });

  it('flags a start page outside the allowed sites with the translated key', async () => {
    renderSettings({
      browser: {
        enabled: true,
        allowedSites: ['portal.example.com'],
        approval: AgentBrowserApproval.BEFORE_SUBMIT,
        handOff: { allowed: true, waitMinutes: 10 },
        startUrl: null,
        idleTimeoutMinutes: null,
        maxDurationMinutes: null,
      },
    });

    fireEvent.change(
      screen.getByPlaceholderText('https://portal.example.com/login'),
      { target: { value: 'https://elsewhere.org/' } },
    );

    expect(await screen.findByText('browserStartUrlNotAllowed')).toBeTruthy();
  });

  it('says why a pasted link is not an allowed site, instead of blocking the save in silence', async () => {
    renderSettings({
      browser: {
        enabled: true,
        allowedSites: ['portal.example.com'],
        approval: AgentBrowserApproval.BEFORE_SUBMIT,
        handOff: { allowed: true, waitMinutes: 10 },
        startUrl: null,
        idleTimeoutMinutes: null,
        maxDurationMinutes: null,
      },
    });

    fireEvent.change(screen.getByPlaceholderText('portal.example.com'), {
      target: { value: 'portal.example.com\nhttps://portal.example.com/login' },
    });

    expect(await screen.findByText('browserInvalidSite')).toBeTruthy();
  });
});

describe('turning the browser off', () => {
  it('drops settings that would not save, so a hidden field cannot block the save', async () => {
    const { current } = renderSettings({
      browser: {
        enabled: true,
        allowedSites: ['portal.example.com'],
        approval: AgentBrowserApproval.NEVER,
        handOff: { allowed: true, waitMinutes: 10 },
        startUrl: null,
        idleTimeoutMinutes: null,
        maxDurationMinutes: null,
      },
    });
    fireEvent.change(
      screen.getByPlaceholderText('https://portal.example.com/login'),
      { target: { value: 'not a url' } },
    );
    fireEvent.click(screen.getByRole('switch', { name: 'Browser' }));
    expect(current().draft.browser).toMatchObject({
      enabled: false,
      allowedSites: [],
      startUrl: null,
    });
  });
});

function renderSettings({ browser }: { browser: AgentConfig['browser'] }): {
  current: () => FormValues;
} {
  const captured: { values: () => FormValues } = {
    values: () => ({ draft: DRAFT }),
  };
  function Harness() {
    const form = useForm<FormValues>({
      resolver: zodResolver(Schema),
      mode: 'onChange',
      defaultValues: {
        draft: { ...DRAFT, ...(browser === undefined ? {} : { browser }) },
      },
    });
    captured.values = () => form.getValues();
    return (
      <Form {...form}>
        <AgentBrowserSettings label={<span>Browser</span>} />
      </Form>
    );
  }
  render(<Harness />);
  return { current: () => captured.values() };
}

const Schema = z.object({ draft: AgentConfig });

const DRAFT = {
  instructions: 'Check the portal',
  provider: null,
  providerConfigId: null,
  modelName: null,
  modelTierId: null,
  maxSteps: 5,
  tools: [],
  structuredOutput: [],
};

type FormValues = z.input<typeof Schema>;
