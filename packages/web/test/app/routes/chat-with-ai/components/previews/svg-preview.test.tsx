/**
 * @vitest-environment jsdom
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SvgPreview } from '@/app/routes/chat-with-ai/components/previews/svg-preview';

vi.mock('i18next', () => ({ t: (key: string) => key }));
vi.mock('@/components/providers/theme-provider', () => ({
  useTheme: () => ({ resolvedTheme: 'light' }),
}));

afterEach(cleanup);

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
});
