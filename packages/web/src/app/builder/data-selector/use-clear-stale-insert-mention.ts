import { isNil } from '@activepieces/core-utils';
import { RefObject, useEffect } from 'react';

import { useBuilderStateContext } from '../builder-hooks';
import { textMentionUtils } from '../piece-properties/text-input-with-mentions/text-input-utils';

export function useClearStaleInsertMention({
  dataSelectorRef,
}: {
  dataSelectorRef: RefObject<HTMLElement | null>;
}) {
  const setInsertMentionHandler = useBuilderStateContext(
    (state) => state.setInsertMentionHandler,
  );
  const setFunctionInsertTarget = useBuilderStateContext(
    (state) => state.setFunctionInsertTarget,
  );

  useEffect(() => {
    const clearWhenFocusLeavesDataSelector = (event: FocusEvent) => {
      const focusedElement = event.target;
      const isInsideDataSelector =
        focusedElement instanceof Node &&
        !isNil(dataSelectorRef.current) &&
        dataSelectorRef.current.contains(focusedElement);
      if (!isInsideDataSelector) {
        setInsertMentionHandler(null);
        if (!isFormulaEditor(focusedElement)) {
          setFunctionInsertTarget(null);
        }
      }
    };
    document.addEventListener('focus', clearWhenFocusLeavesDataSelector, true);
    return () => {
      document.removeEventListener(
        'focus',
        clearWhenFocusLeavesDataSelector,
        true,
      );
    };
  }, [dataSelectorRef, setInsertMentionHandler, setFunctionInsertTarget]);
}

function isFormulaEditor(element: EventTarget | null): boolean {
  return (
    element instanceof Element &&
    !isNil(
      element.closest(
        `.ProseMirror.${textMentionUtils.inputWithMentionsCssClass}`,
      ),
    )
  );
}
