import { create } from 'zustand';

import { windowSizeHooks } from './window-size-hooks';

const useSlot = create<{ node: HTMLElement | null }>(() => ({ node: null }));

function ShellCrumbSlot() {
  return (
    <span
      ref={(node) => {
        useSlot.setState({ node });
      }}
      data-shell-crumb-slot=""
      className="flex min-w-0 font-medium text-gray-12"
    />
  );
}

function useShellCrumbSlot(): HTMLElement | null {
  const node = useSlot((s) => s.node);
  const phone = windowSizeHooks.useIsPhone();
  return phone ? null : node;
}

export { ShellCrumbSlot, useShellCrumbSlot };
