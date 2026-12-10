// @vitest-environment jsdom
/* eslint-disable jest-dom/prefer-in-document, jest-dom/prefer-to-have-text-content, testing-library/no-manual-cleanup -- @testing-library/jest-dom is not a dependency of packages/web and this setup has no auto cleanup */
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import { RedirectKeepingLocation } from '@/app/routes/redirect-keeping-location';

afterEach(cleanup);

describe('RedirectKeepingLocation', () => {
  it('keeps the query, the chat sheet hash and state through the redirect', () => {
    renderAt({
      from: { pathname: '/automations', search: '?folder=f1', hash: '#chat' },
      to: '/flows',
    });

    expect(screen.getByTestId('location').textContent).toBe(
      '/flows?folder=f1#chat {"chatSheet":true}',
    );
  });

  it('adds the target query to the kept one', () => {
    renderAt({
      from: { pathname: '/variables', search: '?name=key', hash: '' },
      to: '/connections?view=variables',
    });

    expect(screen.getByTestId('location').textContent).toBe(
      '/connections?name=key&view=variables {"chatSheet":true}',
    );
  });
});

function renderAt({
  from,
  to,
}: {
  from: { pathname: string; search: string; hash: string };
  to: string;
}) {
  render(
    <MemoryRouter initialEntries={[{ ...from, state: { chatSheet: true } }]}>
      <Routes>
        <Route
          path={from.pathname}
          element={<RedirectKeepingLocation to={to} />}
        />
        <Route path={to.split('?')[0]} element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

function LocationProbe() {
  const { pathname, search, hash, state } = useLocation();
  return (
    <output data-testid="location">{`${pathname}${search}${hash} ${JSON.stringify(
      state,
    )}`}</output>
  );
}
