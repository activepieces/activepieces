/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-focus, testing-library/no-node-access -- @testing-library/jest-dom is not a dependency of packages/web */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MultiQuestionForm } from '@/app/routes/chat-with-ai/components/multi-question-form';
import { MultiQuestion } from '@/features/chat/lib/chat-store-types';

vi.mock('i18next', () => ({ t: (key: string) => key }));

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('MultiQuestionForm focus', () => {
  it('focuses the first option when nothing else holds focus', () => {
    renderForm();
    const first = screen.getByRole('radio', { name: 'Gmail', checked: false });
    expect(document.activeElement).toBe(first);
  });

  it('leaves focus in the composer when the card opens', () => {
    const composer = document.createElement('textarea');
    const wrapper = document.createElement('div');
    wrapper.setAttribute('data-chat-composer', '');
    wrapper.appendChild(composer);
    document.body.appendChild(wrapper);
    composer.focus();

    renderForm();

    expect(document.activeElement).toBe(composer);
  });

  it('puts focus in the custom field after going back to a typed answer', async () => {
    render(
      <MultiQuestionForm
        questions={[
          CHOICE_QUESTION,
          { ...CHOICE_QUESTION, question: 'Which folder?' },
        ]}
        onSubmit={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText('Something else…'));
    fireEvent.change(screen.getByPlaceholderText('Something else…'), {
      target: { value: 'Fastmail' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Which folder?');
    fireEvent.click(screen.getByText('Gmail'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    const field = await screen.findByDisplayValue('Fastmail');
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('does not draw the first option as chosen', () => {
    renderForm();
    const first = screen.getByRole('radio', { name: 'Gmail' });
    const classes = first.className.split(' ');
    expect(classes).not.toContain('bg-gray-3');
    expect(classes).not.toContain('bg-gray-4');
  });
});

function renderForm() {
  render(
    <MultiQuestionForm questions={[CHOICE_QUESTION]} onSubmit={vi.fn()} />,
  );
}

const CHOICE_QUESTION: MultiQuestion = {
  type: 'choice',
  question: 'Which inbox?',
  options: [{ label: 'Gmail' }, { label: 'Outlook' }],
};
