import { CustomProperty as CustomPropertyType } from '@activepieces/pieces-framework';
import { useEffect, useId, useRef } from 'react';

import { useOptionalBuilderStateContext } from '@/app/builder/builder-hooks';
import { useEmbedding } from '@/components/providers/embed-provider';
import { projectCollectionUtils } from '@/features/projects';
const CUSTOM_PROPERTY_CONTAINER_ID = 'custom-property-container';

type CustomPropertyParams = {
  value: unknown;
  onChange: (value: unknown) => void;
  code: string;
  disabled: boolean;
  property: CustomPropertyType<boolean>;
};

const parseFunctionString = (code: string) => {
  return new Function(
    'params',
    `
    return (${code})(params);
  `,
  );
};
const CustomProperty = ({
  value,
  onChange,
  code,
  disabled,
  property,
}: CustomPropertyParams) => {
  const { project } = projectCollectionUtils.useCurrentProject();
  const { embedState } = useEmbedding();
  const setInsertMentionHandler = useOptionalBuilderStateContext(
    (state) => state.setInsertMentionHandler,
  );
  const containerRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const containerId = CUSTOM_PROPERTY_CONTAINER_ID + '-' + id;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !setInsertMentionHandler) return;

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        !target ||
        !(
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target.isContentEditable
        )
      ) {
        return;
      }

      setInsertMentionHandler((propertyPath: string) => {
        const mention = `{{${propertyPath}}}`;
        if (
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement
        ) {
          const start = target.selectionStart ?? target.value.length;
          const end = target.selectionEnd ?? target.value.length;
          const nextValue =
            target.value.slice(0, start) + mention + target.value.slice(end);
          target.value = nextValue;
          target.setSelectionRange(
            start + mention.length,
            start + mention.length,
          );
          target.dispatchEvent(new Event('input', { bubbles: true }));
          target.focus();
        } else if (target.isContentEditable) {
          target.focus();
          document.execCommand('insertText', false, mention);
        }
      });
    };

    container.addEventListener('focusin', handleFocusIn);
    return () => {
      container.removeEventListener('focusin', handleFocusIn);
    };
  }, [setInsertMentionHandler]);
  useEffect(() => {
    try {
      const params = {
        containerId,
        value,
        onChange,
        isEmbedded: embedState.isEmbedded,
        projectId: project.id,
        disabled,
        property,
        setInsertMentionHandler,
      };
      // Create function that takes a params object
      const fn = parseFunctionString(code);
      // Execute the function with args as the params object
      const cleanUpFunction = fn(params);
      if (cleanUpFunction && typeof cleanUpFunction === 'function') {
        return cleanUpFunction;
      }
    } catch (error) {
      console.error('Error executing custom code:', error);
    }
  }, []);
  return <div ref={containerRef} id={containerId}></div>;
};

CustomProperty.displayName = 'CustomProperty';
export default CustomProperty;
