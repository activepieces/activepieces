/**
 * @vitest-environment jsdom
 */
/* eslint-disable testing-library/no-manual-cleanup -- this vitest setup has no jest-dom matchers and no auto cleanup */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MultiQuestionForm } from '@/app/routes/chat-with-ai/components/multi-question-form';
import { MultiQuestion } from '@/features/chat/lib/chat-store-types';

vi.mock('i18next', () => ({ t: (key: string) => key }));

afterEach(() => {
  cleanup();
});

describe('MultiQuestionForm icon grid', () => {
  it('lets you type your own answer under the icon grid', () => {
    const onSubmit = vi.fn();
    render(
      <MultiQuestionForm questions={[ICON_QUESTION]} onSubmit={onSubmit} />,
    );

    fireEvent.click(screen.getByText('Something else…'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Something else…' }), {
      target: { value: 'Fastmail' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith('- **Which inbox?** Fastmail');
  });

  it('answers on a tile click', () => {
    const onSubmit = vi.fn();
    render(
      <MultiQuestionForm questions={[ICON_QUESTION]} onSubmit={onSubmit} />,
    );

    fireEvent.click(screen.getByRole('radio', { name: 'Outlook' }));

    expect(onSubmit).toHaveBeenCalledWith('- **Which inbox?** Outlook');
  });
});

const ICON_QUESTION: MultiQuestion = {
  type: 'choice',
  question: 'Which inbox?',
  options: [
    { label: 'Gmail', icon: 'mail' },
    { label: 'Outlook', icon: 'mail' },
    { label: 'Proton', icon: 'mail' },
  ],
};
