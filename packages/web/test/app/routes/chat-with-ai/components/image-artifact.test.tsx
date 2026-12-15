/**
 * @vitest-environment jsdom
 */
/* eslint-disable jest-dom/prefer-to-have-style -- @testing-library/jest-dom is not a dependency of packages/web */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ImageArtifact } from '@/app/routes/chat-with-ai/components/generated-image-card';
import { TooltipProvider } from '@/components/ui/tooltip';

vi.mock('i18next', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    key.replace(/\{(\w+)\}/g, (_, name) => String(vars?.[name] ?? '')),
}));
vi.mock('@/features/chat/chat-message/image-dialog', () => ({
  ImageDialog: () => null,
}));

describe('ImageArtifact width', () => {
  it('fits the image while open and takes the full width once folded', () => {
    const { container } = render(
      <TooltipProvider>
        <ImageArtifact url="https://example.com/a.png" title="Chart" />
      </TooltipProvider>,
    );
    // eslint-disable-next-line testing-library/no-node-access -- the width sits on the card's own wrapper
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.style.width).toBe('480px');

    fireEvent.click(screen.getByRole('button', { name: 'Fold' }));

    expect(wrapper.style.width).toBe('');
  });

  it('keeps its width once a tall image loads', () => {
    const { container } = render(
      <TooltipProvider>
        <ImageArtifact url="https://example.com/a.png" title="Chart" />
      </TooltipProvider>,
    );
    // eslint-disable-next-line testing-library/no-node-access -- the width sits on the card's own wrapper
    const wrapper = container.firstElementChild as HTMLElement;
    const image = screen.getByAltText('Chart');
    Object.defineProperty(image, 'naturalWidth', { value: 300 });
    Object.defineProperty(image, 'naturalHeight', { value: 1600 });
    fireEvent.load(image);

    expect(wrapper.style.width).toBe('480px');
  });
});
