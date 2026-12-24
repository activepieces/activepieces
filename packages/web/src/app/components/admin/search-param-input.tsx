import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebouncedCallback } from 'use-debounce';

import { CURSOR_QUERY_PARAM } from '@/components/custom/data-table';
import { SearchInput } from '@/components/custom/search-input';

export function SearchParamInput({
  param,
  placeholder,
}: SearchParamInputProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const applied = searchParams.get(param);
  const [value, setValue] = useState(applied ?? '');
  useEffect(() => {
    if (applied === null) {
      setValue('');
    }
  }, [applied]);
  const apply = useDebouncedCallback((next: string) => {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.delete(param);
        params.delete(CURSOR_QUERY_PARAM);
        if (next.trim().length > 0) {
          params.set(param, next.trim());
        }
        return params;
      },
      { replace: true },
    );
  }, SEARCH_DEBOUNCE_MS);
  return (
    <div className="w-64">
      <SearchInput
        value={value}
        placeholder={placeholder}
        onChange={(next) => {
          setValue(next);
          apply(next);
        }}
      />
    </div>
  );
}

const SEARCH_DEBOUNCE_MS = 300;

type SearchParamInputProps = {
  param: string;
  placeholder: string;
};
