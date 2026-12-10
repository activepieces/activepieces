/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-in-document, testing-library/no-manual-cleanup -- @testing-library/jest-dom is not a dependency of packages/web and this setup has no auto cleanup */
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SvgPreview } from '@/app/routes/chat-with-ai/components/previews/svg-preview';

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/components/providers/theme-provider', () => ({
  useTheme: () => ({ resolvedTheme: 'light' }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const partialSvg =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect x="1" y="1" wid';
const brokenError = /This image's code has an error/;

describe('SvgPreview', () => {
  it('draws a half-arrived SVG while the reply streams, with no error', () => {
    render(<SvgPreview svg={partialSvg} streaming />);
    expect(screen.queryByText(brokenError)).toBeNull();
    expect(screen.getByTitle('SVG preview')).toBeTruthy();
  });

  it('says it is broken once the reply has finished', () => {
    render(<SvgPreview svg={partialSvg} />);
    expect(screen.getByText(brokenError)).toBeTruthy();
    expect(screen.queryByTitle('SVG preview')).toBeNull();
  });

  it('draws a finished SVG with a bare & in its text, as a browser would', () => {
    render(
      <SvgPreview svg='<svg viewBox="0 0 10 10"><text>R&D budget</text></svg>' />,
    );
    expect(screen.queryByText(brokenError)).toBeNull();
    expect(screen.getByTitle('SVG preview')).toBeTruthy();
  });

  it('does not reload the frame on every streamed word', () => {
    vi.useFakeTimers();
    const head = '<svg viewBox="0 0 10 10"><text>';
    const { rerender } = render(<SvgPreview svg={head} streaming />);
    const frame = screen.getByTitle('SVG preview');
    const docs = new Set<string | null>([frame.getAttribute('srcdoc')]);
    for (let word = 1; word <= 40; word++) {
      rerender(<SvgPreview svg={`${head}${'w '.repeat(word)}`} streaming />);
      act(() => {
        vi.advanceTimersByTime(25);
      });
      docs.add(screen.getByTitle('SVG preview').getAttribute('srcdoc'));
    }
    expect(docs.size).toBeLessThan(10);
  });
});
