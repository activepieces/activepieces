/**
 * @vitest-environment jsdom
 */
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
    fireEvent.change(screen.getByPlaceholderText('Something else…'), {
      target: { value: 'Fastmail' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(onSubmit).toHaveBeenCalledWith('- **Which inbox?** Fastmail');
  });

  it('draws the lucide icon of an option that has no piece', () => {
    render(
      <MultiQuestionForm questions={[ICON_QUESTION]} onSubmit={vi.fn()} />,
    );

    expect(screen.getByRole('radio', { name: 'Gmail' }).outerHTML).toContain(
      'lucide-mail',
    );
    expect(screen.getByRole('radio', { name: 'Outlook' }).outerHTML).toContain(
      'lucide-mail',
    );
  });

  it('draws the lucide icon of a multi choice option', () => {
    render(
      <MultiQuestionForm
        questions={[
          {
            type: 'multi_choice',
            question: 'Which inboxes?',
            options: [{ label: 'Yahoo', icon: 'mail' }, { label: 'Zoho' }],
          },
        ]}
        onSubmit={vi.fn()}
      />,
    );

    expect(screen.getByRole('checkbox', { name: 'Yahoo' }).outerHTML).toContain(
      'lucide-mail',
    );
    expect(
      screen.getByRole('checkbox', { name: 'Zoho' }).outerHTML,
    ).not.toContain('lucide-mail');
  });

  it('keeps Send disabled until a tile is picked, and picking does not send', () => {
    const onSubmit = vi.fn();
    render(
      <MultiQuestionForm questions={[ICON_QUESTION]} onSubmit={onSubmit} />,
    );
    const send = screen.getByRole('button', { name: 'Send' });

    fireEvent.click(send);
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Outlook'));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(send);

    expect(onSubmit).toHaveBeenCalledWith('- **Which inbox?** Outlook');
  });
});

const ICON_QUESTION: MultiQuestion = {
  type: 'choice',
  question: 'Which inbox?',
  options: [
    { label: 'Gmail', icon: 'mail' },
    { label: 'Outlook', icon: 'mail' },
  ],
};
