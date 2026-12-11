import { afterEach, describe, expect, it, vi } from 'vitest';

import { assistantClientActions } from '@/features/assistant/assistant-client-actions';

const toast = vi.hoisted(() => vi.fn());
vi.mock('sonner', () => ({ toast }));

let unbind: (() => void) | null = null;

function bindNavigate() {
  const navigate = vi.fn();
  unbind = assistantClientActions.bind({
    navigate,
    refreshData: () => Promise.resolve(),
  });
  return navigate;
}

afterEach(() => {
  unbind?.();
  toast.mockClear();
});

describe('assistant client actions', () => {
  it('recognises its own tools only', () => {
    expect(assistantClientActions.isClientTool('ap_ui_navigate')).toBe(true);
    expect(assistantClientActions.isClientTool('ap_list_flows')).toBe(false);
  });

  it('navigates and offers Back', () => {
    const navigate = bindNavigate();
    assistantClientActions.run({
      toolName: 'ap_ui_navigate',
      input: { path: '/projects/p1/runs', label: 'Runs' },
    });
    expect(navigate).toHaveBeenCalledWith('/projects/p1/runs');
    expect(toast).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'assistant-nav' }),
    );
  });

  it('applies filters as URL params', () => {
    const navigate = bindNavigate();
    assistantClientActions.run({
      toolName: 'ap_ui_set_filter',
      input: {
        path: '/projects/p1/runs',
        params: { status: ['FAILED', 'TIMEOUT'] },
        label: 'failed runs',
      },
    });
    expect(navigate).toHaveBeenCalledWith(
      '/projects/p1/runs?status=FAILED&status=TIMEOUT',
    );
  });

  it('opens a registered dialog with its prefill', () => {
    const open = vi.fn();
    const unregister = assistantClientActions.registerDialog({ dialog: 'invite', open });
    assistantClientActions.run({
      toolName: 'ap_ui_open_dialog',
      input: { dialog: 'invite', prefill: { email: 'sara@acme.com' } },
    });
    expect(open).toHaveBeenCalledWith({ email: 'sara@acme.com' });
    unregister();
  });

  it('does nothing without a router bound', () => {
    assistantClientActions.run({
      toolName: 'ap_ui_navigate',
      input: { path: '/x', label: 'X' },
    });
    expect(toast).not.toHaveBeenCalled();
  });
});
