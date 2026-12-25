import { t } from 'i18next';
import { TrashIcon } from 'lucide-react';
import { useRef, useState } from 'react';

import { AddItemButton } from '@/components/custom/add-item-button';
import {
  DictionaryInputItem,
  getDuplicateKeys,
  hasDuplicateKeys,
  recordsEqual,
  toRecord,
} from '@/components/custom/dictionary-input-utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export const DictionaryInput = ({
  values,
  onChange,
  disabled,
  renderValueInput,
  keyInputClassName,
  keyPlaceholder,
  valuePlaceholder,
}: DictionaryInputProps) => {
  const id = useRef(1);
  const valuesArrayRef = useRef<DictionaryInputItem[]>([]);
  const prevIncomingRef = useRef<Record<string, string> | undefined>(undefined);
  const [, setRenderTick] = useState(0);
  const incomingValues = values ?? {};
  const incomingChanged =
    prevIncomingRef.current === undefined ||
    !recordsEqual(incomingValues, prevIncomingRef.current);
  prevIncomingRef.current = incomingValues;

  if (
    incomingChanged &&
    (hasDuplicateKeys(valuesArrayRef.current) ||
      !recordsEqual(toRecord(valuesArrayRef.current), incomingValues))
  ) {
    valuesArrayRef.current = Object.entries(incomingValues)
      .sort(([firstKey], [secondKey]) => compareKeys(firstKey, secondKey))
      .map(([key, value]) => {
        id.current++;
        return {
          key,
          value,
          id: `${id.current}`,
        };
      });
  }

  const remove = (index: number) => {
    const newValues = valuesArrayRef.current.filter((_, i) => i !== index);
    valuesArrayRef.current = newValues;
    updateValue(newValues);
  };
  const add = () => {
    id.current++;
    const newValues = [
      ...valuesArrayRef.current,
      { key: '', value: '', id: `${id.current}` },
    ];
    valuesArrayRef.current = newValues;
    updateValue(newValues);
  };

  const onChangeValue = (
    index: number,
    value: string | undefined,
    key: string | undefined,
  ) => {
    const newValues = [...valuesArrayRef.current];
    if (value !== undefined) {
      newValues[index].value = value;
    }
    if (key !== undefined) {
      newValues[index].key = key;
    }
    valuesArrayRef.current = newValues;
    updateValue(newValues);
  };

  const updateValue = (items: DictionaryInputItem[]) => {
    setRenderTick((tick) => tick + 1);
    if (hasDuplicateKeys(items)) {
      return;
    }
    // Wrap in event-like object so RHF's field.onChange correctly extracts
    // target.value instead of treating the record itself as an event.
    // See: https://github.com/react-hook-form/react-hook-form/issues/13078
    onChange({ target: { value: toRecord(items) } });
  };

  const duplicateKeys = getDuplicateKeys(valuesArrayRef.current);

  return (
    <div className={cn('flex w-full flex-col gap-2')}>
      {valuesArrayRef.current.map(({ key, value, id }, index) => {
        const isDuplicate = key !== '' && duplicateKeys.has(key);
        return (
          <div key={'dictionary-input-' + id} className="flex flex-col gap-1">
            <div className="flex items-center gap-3">
              <Input
                value={key}
                disabled={disabled}
                placeholder={keyPlaceholder}
                aria-label={t('Key')}
                aria-invalid={isDuplicate}
                className={cn(
                  'basis-[50%] max-w-[50%]',
                  keyInputClassName,
                  isDuplicate && 'border-destructive focus-visible:ring-destructive',
                )}
                onChange={(e) => onChangeValue(index, undefined, e.target.value)}
              />
              <div className="basis-[50%] max-w-[50%]">
                {renderValueInput ? (
                  renderValueInput({
                    value,
                    onChange: (v) => onChangeValue(index, v, undefined),
                    disabled,
                  })
                ) : (
                  <Input
                    value={value}
                    disabled={disabled}
                    placeholder={valuePlaceholder}
                    aria-label={t('Value')}
                    onChange={(e) =>
                      onChangeValue(index, e.target.value, undefined)
                    }
                  />
                )}
              </div>

              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={disabled}
                onClick={() => remove(index)}
              >
                <TrashIcon className="size-4 text-danger-11" aria-hidden="true" />
                <span className="sr-only">{t('Remove')}</span>
              </Button>
            </div>
            {isDuplicate && (
              <p className="text-xs text-destructive">{t('Duplicate key')}</p>
            )}
          </div>
        );
      })}
      <AddItemButton onClick={add} disabled={disabled} />
    </div>
  );
};

const keyCollator = new Intl.Collator('en', { numeric: true });

function compareKeys(firstKey: string, secondKey: string): number {
  if (firstKey === '' || secondKey === '') {
    return firstKey === secondKey ? 0 : firstKey === '' ? 1 : -1;
  }
  const humanOrder = keyCollator.compare(firstKey, secondKey);
  if (humanOrder !== 0) {
    return humanOrder;
  }
  return firstKey < secondKey ? -1 : firstKey > secondKey ? 1 : 0;
}

export type DictionaryInputProps = {
  values: Record<string, string> | undefined;
  onChange: (event: { target: { value: Record<string, string> } }) => void;
  disabled?: boolean;
  keyInputClassName?: string;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  renderValueInput?: (params: {
    value: string;
    onChange: (v: string) => void;
    disabled?: boolean;
  }) => React.ReactNode;
};
