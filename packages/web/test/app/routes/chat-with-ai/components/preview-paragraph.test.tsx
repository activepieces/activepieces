// @vitest-environment jsdom
/* eslint-disable jest-dom/prefer-in-document */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ embedded: false }));

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/components/prompt-kit/markdown-text-utils', () => ({
  markdownTextUtils: {
    classifyLink: ({ href }: { href: string }) => ({
      kind: 'app',
      route: href,
    }),
  },
}));
vi.mock('@/components/providers/embed-provider', () => ({
  useEmbedding: () => ({ embedState: { isEmbedded: mocks.embedded } }),
}));

import { markdownPreviewComponents } from '@/app/routes/chat-with-ai/components/previews/markdown-preview-components';
import { AppLinkProvider } from '@/components/prompt-kit/app-link';

const Paragraph = markdownPreviewComponents.p as React.ComponentType<{
  node: unknown;
  children: React.ReactNode;
}>;

describe('markdown paragraph with an admin link', () => {
  it.each([
    ['a lone link', false, 'Platform Admin'],
    ['a lone link in embed mode', true, 'Users'],
  ])('%s', (_name, embedded, shown) => {
    mocks.embedded = embedded;
    const link = {
      type: 'element',
      tagName: 'a',
      properties: { href: '/platform/users' },
    };
    render(
      <MemoryRouter>
        <AppLinkProvider value={{ open: () => false, label: (route) => route }}>
          <Paragraph node={{ children: [link] }}>text</Paragraph>
        </AppLinkProvider>
      </MemoryRouter>
    );
    expect(screen.getByText(shown)).toBeTruthy();
  });
});
