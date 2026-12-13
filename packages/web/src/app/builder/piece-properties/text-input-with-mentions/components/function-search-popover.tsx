import { ApFunction } from '@activepieces/core-formula';
import { ExternalLink } from 'lucide-react';
import { RefObject, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import {
  FunctionList,
  functionCatalog,
  useFunctionListNavigation,
} from './function-list';

const SCREEN_MARGIN = 8;

type FunctionSearchPopoverProps = {
  query: string;
  position: { top: number; left: number };
  editorRef: RefObject<HTMLDivElement | null>;
  onSelect: (fn: ApFunction) => void;
  onClose: () => void;
  docsUrl?: string;
};

export function FunctionSearchPopover({
  query,
  position,
  editorRef,
  onSelect,
  onClose,
  docsUrl,
}: FunctionSearchPopoverProps) {
  const { t } = useTranslation();
  const popoverRef = useRef<HTMLDivElement>(null);

  const groups = useMemo(
    () => functionCatalog.search({ query, category: 'all' }),
    [query],
  );
  const navigation = useFunctionListNavigation({
    groups,
    startActive: query.trim() !== '',
  });

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      navigation.move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      navigation.move(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (navigation.activeFunction) onSelect(navigation.activeFunction);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };
  const handleKeyDownRef = useRef(handleKeyDown);
  handleKeyDownRef.current = handleKeyDown;

  useEffect(() => {
    const handler = (e: KeyboardEvent) => handleKeyDownRef.current(e);
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, []);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof globalThis.Node)) {
        return;
      }
      if (popoverRef.current?.contains(target)) {
        return;
      }
      if (editorRef.current?.contains(target)) {
        return;
      }
      onClose();
    };
    document.addEventListener('mousedown', handler, true);
    return () => document.removeEventListener('mousedown', handler, true);
  }, [editorRef, onClose]);

  const editorRect = editorRef.current?.getBoundingClientRect();
  const popoverTop = editorRect ? editorRect.bottom + 4 : position.top;
  const popoverLeft = editorRect
    ? Math.min(
        Math.max(editorRect.left + window.scrollX, SCREEN_MARGIN),
        window.innerWidth - editorRect.width - SCREEN_MARGIN,
      )
    : position.left;
  const popoverWidth = editorRect ? editorRect.width : 360;

  return createPortal(
    <div
      ref={popoverRef}
      className="fixed z-999 bg-panel border border-gray-6 rounded-xl shadow-lg overflow-hidden"
      style={{ top: popoverTop, left: popoverLeft, width: popoverWidth }}
    >
      {groups.length === 0 ? (
        <div className="px-3 py-8 text-sm text-gray-11 text-center">
          {t('No matching functions')}
        </div>
      ) : (
        <FunctionList
          groups={groups}
          navigation={navigation}
          onSelect={onSelect}
          className="max-h-64 overflow-y-auto pb-1"
          groupLabelClassName="px-3 bg-panel"
          rowClassName="px-3"
        />
      )}
      <div className="border-t border-gray-6 px-3 py-2 text-xs text-gray-11 flex items-center justify-between">
        <div className="flex items-center gap-1">
          {t('Press')}
          <kbd className="bg-gray-3 border border-gray-6 rounded-md px-1 flex justify-center text-xs">
            ↵
          </kbd>
          {t('to apply')}
        </div>
        {docsUrl && (
          <a
            href={docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'link', size: 'xs' }))}
            onMouseDown={(e) => e.preventDefault()}
          >
            {t('See All')}
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>,
    document.body,
  );
}

export const DEFAULT_FORMULAS_DOCS_URL =
  'https://www.activepieces.com/docs/flows/using-formulas';
