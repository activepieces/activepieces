/**
 * @vitest-environment jsdom
 */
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
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

afterEach(() => {
  cleanup();
});

describe('MultiQuestionForm Skip', () => {
  it('sends nothing when the only question, a color, is skipped', async () => {
    const { onSubmit, onDismiss } = renderForm([COLOR_QUESTION]);
    await screen.findByDisplayValue('#112233');

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('sends the answers given so far when Skip is pressed on a later step', async () => {
    const { onSubmit, onDismiss } = renderForm([
      CHOICE_QUESTION,
      SECOND_CHOICE_QUESTION,
      COLOR_QUESTION,
    ]);

    fireEvent.click(screen.getByText('Gmail'));
    fireEvent.click(await screen.findByText('Daily'));
    await screen.findByText('Brand color?');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onDismiss).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith(
      '- **Which inbox?** Gmail\n- **How often?** Daily',
    );
  });

  it('explains a disabled Skip on every step', () => {
    render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION, SECOND_CHOICE_QUESTION]}
        onSubmit={vi.fn()}
        blockedReason="Loading…"
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Skip' }).hasAttribute('disabled'),
    ).toBe(true);
    expect(screen.getByTitle('Loading…')).toBeTruthy();
  });

  it('Enter on a row advances without Next', async () => {
    const { onSubmit } = renderForm([CHOICE_QUESTION, SECOND_CHOICE_QUESTION]);

    fireEvent.keyDown(screen.getByRole('radio', { name: /Gmail/ }), {
      key: 'Enter',
    });

    expect(await screen.findByText('Daily')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('a click on a choice advances without Next and sends once on the last question', async () => {
    const { onSubmit } = renderForm([CHOICE_QUESTION, SECOND_CHOICE_QUESTION]);

    fireEvent.click(screen.getByText('Gmail'));
    const daily = await screen.findByText('Daily');
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(daily);
    fireEvent.click(daily);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith(
      '- **Which inbox?** Gmail\n- **How often?** Daily',
    );
  });

  it('blocks a held Enter on a button but lets a single one through', () => {
    renderForm([COLOR_QUESTION]);
    const swatch = screen.getByRole('button', { name: '#112233' });
    const held = { key: 'Enter', repeat: true };

    expect(fireEvent.keyDown(swatch, held)).toBe(false);
    expect(fireEvent.keyDown(swatch, { key: 'Enter' })).toBe(true);
  });

  it('a fast Enter on the leaving step does not move past the next question', async () => {
    const { onSubmit, onDismiss } = renderForm([
      CHOICE_QUESTION,
      SECOND_CHOICE_QUESTION,
    ]);
    const gmail = screen.getByRole('radio', { name: /Gmail/ });

    fireEvent.keyDown(gmail, { key: 'Enter' });
    fireEvent.keyDown(gmail, { key: 'Enter' });
    fireEvent.keyDown(gmail, { key: 'Enter' });

    expect(await screen.findByText('Daily')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('two Enters in the custom input do not skip a question', async () => {
    renderForm([CHOICE_QUESTION, SECOND_CHOICE_QUESTION, COLOR_QUESTION]);
    const custom = screen.getByPlaceholderText('Type your answer...');

    fireEvent.change(custom, { target: { value: 'Fastmail' } });
    fireEvent.keyDown(custom, { key: 'Enter' });
    fireEvent.keyDown(custom, { key: 'Enter' });

    expect(await screen.findByText('How often?')).toBeTruthy();
    expect(screen.queryByText('Brand color?')).toBeNull();
  });

  it('a double click on Next does not send a form whose last step was not shown', async () => {
    const { onSubmit } = renderForm([CHOICE_QUESTION, SECOND_CHOICE_QUESTION]);

    fireEvent.click(screen.getByText('Gmail'));
    await screen.findByText('Daily');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByText('Which inbox?');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: /Next|Send/ }));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByText('How often?')).toBeTruthy();
  });

  it('a click on an icon tile advances', async () => {
    renderForm([ICON_QUESTION, SECOND_CHOICE_QUESTION]);

    fireEvent.click(screen.getByRole('button', { name: 'Gmail' }));

    expect(await screen.findByText('Daily')).toBeTruthy();
  });

  it('puts focus on the selected row after Back', async () => {
    renderForm([CHOICE_QUESTION, SECOND_CHOICE_QUESTION]);
    fireEvent.click(screen.getByRole('radio', { name: /Outlook/ }));
    await screen.findByText('Daily');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));

    const outlook = await screen.findByRole('radio', { name: /Outlook/ });
    await waitFor(() => expect(document.activeElement).toBe(outlook));
  });

  it('shows the blocked reason on every step', () => {
    render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION, SECOND_CHOICE_QUESTION]}
        onSubmit={vi.fn()}
        blockedReason="Loading…"
      />,
    );

    expect(
      screen
        .getAllByText('Loading…')
        .some((node) => !node.classList.contains('sr-only')),
    ).toBe(true);
  });

  it('keeps answers given before Back and skips an untouched color default', async () => {
    const { onSubmit } = renderForm([
      CHOICE_QUESTION,
      SECOND_CHOICE_QUESTION,
      COLOR_QUESTION,
    ]);

    fireEvent.click(screen.getByText('Gmail'));
    fireEvent.click(await screen.findByText('Daily'));
    await screen.findByText('Brand color?');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await screen.findByText('How often?');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onSubmit).toHaveBeenCalledWith(
      '- **Which inbox?** Gmail\n- **How often?** Daily',
    );
  });

  it('sends a slider default accepted with Next when Skip is pressed later', async () => {
    const { onSubmit, onDismiss } = renderForm([
      SLIDER_QUESTION,
      SECOND_CHOICE_QUESTION,
    ]);

    await screen.findByText('How many?');
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('How often?');
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));

    expect(onDismiss).not.toHaveBeenCalled();
    expect(onSubmit).toHaveBeenCalledWith('- **How many?** 5');
  });

  it('keeps the card and the answer while sending is blocked', async () => {
    const onSubmit = vi.fn();
    const view = render(
      <MultiQuestionForm
        questions={[CHOICE_QUESTION]}
        onSubmit={onSubmit}
        blockedReason="Loading…"
      />,
    );

    fireEvent.click(screen.getByText('Gmail'));

    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.queryByText('Answers submitted')).toBeNull();

    view.rerender(
      <MultiQuestionForm questions={[CHOICE_QUESTION]} onSubmit={onSubmit} />,
    );
    fireEvent.click(screen.getByText('Gmail'));

    expect(onSubmit).toHaveBeenCalledWith('- **Which inbox?** Gmail');
  });
});

function renderForm(questions: MultiQuestion[]) {
  const onSubmit = vi.fn();
  const onDismiss = vi.fn();
  render(
    <MultiQuestionForm
      questions={questions}
      onSubmit={onSubmit}
      onDismiss={onDismiss}
    />,
  );
  return { onSubmit, onDismiss };
}

const CHOICE_QUESTION: MultiQuestion = {
  type: 'choice',
  question: 'Which inbox?',
  options: [{ label: 'Gmail' }, { label: 'Outlook' }],
};

const ICON_QUESTION: MultiQuestion = {
  type: 'choice',
  question: 'Which inbox?',
  options: [
    { label: 'Gmail', icon: 'mail' },
    { label: 'Outlook', icon: 'mail' },
  ],
};

const SECOND_CHOICE_QUESTION: MultiQuestion = {
  type: 'choice',
  question: 'How often?',
  options: [{ label: 'Daily' }, { label: 'Weekly' }],
};

const COLOR_QUESTION: MultiQuestion = {
  type: 'color',
  question: 'Brand color?',
  presets: ['#112233', '#445566'],
};

const SLIDER_QUESTION: MultiQuestion = {
  type: 'slider',
  question: 'How many?',
  min: 1,
  max: 9,
  defaultValue: 5,
};
