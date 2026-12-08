import { isNil } from '@activepieces/core-utils';
import { RefObject, useEffect } from 'react';

import { useBuilderStateContext } from '../builder-hooks';

export function useClearStaleInsertMention({
  dataSelectorRef,
}: {
  dataSelectorRef: RefObject<HTMLElement | null>;
}) {
  const setInsertMentionHandler = useBuilderStateContext(
    (state) => state.setInsertMentionHandler,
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
  }, [dataSelectorRef, setInsertMentionHandler]);
}
