/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-to-have-class, jest-dom/prefer-in-document -- @testing-library/jest-dom is not a dependency of packages/web */
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { BatchApprovalTable } from '@/app/routes/chat-with-ai/components/chat-ui/batch-approval-table';

vi.mock('i18next', () => ({ t: (key: string) => key }));

const message =
  'Hi there, we noticed you signed up last week and wanted to share three ways to get started with your new workspace.';

it('opens a row so a long value can be read without hovering', () => {
  render(
    <BatchApprovalTable
      samples={[
        { email: 'contact.with.a.real.long.name@northwind.co', message },
      ]}
    />,
  );
  expect(screen.getByText(message).className).toContain('line-clamp-2');

  fireEvent.click(screen.getByRole('button', { expanded: false }));

  expect(screen.getByRole('button', { expanded: true })).toBeTruthy();
  expect(screen.getByText(message).className).not.toContain('line-clamp');
});
