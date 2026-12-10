import { isNil } from '@activepieces/core-utils';
import { Template, TemplateType } from '@activepieces/shared';
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { t } from 'i18next';
import { useSearchParams } from 'react-router-dom';
import { useDebounce } from 'use-debounce';

import { runEach, RunEachResult } from '@/lib/run-each';

import { templatesApi } from '../api/templates-api';

export const templatesHooks = {
  useTemplateCategories: (type: TemplateType = TemplateType.OFFICIAL) => {
    return useQuery<string[], Error>({
      queryKey: ['template', 'categories', type],
      queryFn: async () => {
        if (type !== TemplateType.OFFICIAL) {
          const all = await templatesApi.list({ type });
          return [
            ...new Set(
              all.data.flatMap((template) => template.categories ?? []),
            ),
          ].sort((a, b) => a.localeCompare(b));
        }
        const result = await templatesApi.getCategories();
        return (result?.value ?? []) as string[];
      },
      staleTime: 5 * 60 * 1000,
    });
  },

  useTemplate: (id: string | undefined) => {
    return useQuery<Template, Error>({
      queryKey: ['template', id],
      queryFn: isNil(id) ? skipToken : () => templatesApi.getTemplate(id),
    });
  },

  useTemplates: (type?: TemplateType) => {
    const [searchParams, setSearchParams] = useSearchParams();

    const search = searchParams.get('search') ?? '';
    const category = searchParams.get('category') ?? undefined;

    const [debouncedSearch] = useDebounce(search, 300);

    const {
      data: templates,
      isLoading,
      isLoadingError,
      refetch,
    } = useQuery<Template[], Error>({
      queryKey: ['templates', debouncedSearch, category],
      queryFn: async () => {
        const templates = await templatesApi.list({
          type,
          search: debouncedSearch || undefined,
          category,
        });
        return templates.data;
      },
      staleTime: 5 * 60 * 1000,
    });

    const setSearch = (newSearch: string) => {
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        if (newSearch) {
          params.set('search', newSearch);
        } else {
          params.delete('search');
        }
        return params;
      });
    };

    const setCategory = (newCategory: string) => {
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        if (newCategory && newCategory !== 'All') {
          params.set('category', newCategory);
        } else {
          params.delete('category');
        }
        return params;
      });
    };

    const clearFilters = () => {
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        params.delete('search');
        params.delete('category');
        return params;
      });
    };

    return {
      templates,
      isLoading,
      isLoadingError,
      refetch,
      clearFilters,
      search,
      setSearch,
      category: category || 'All',
      setCategory,
    };
  },
};

export const templateKeys = {
  all: ['templates'] as const,
  custom: ['custom-templates'] as const,
};

export const templatesMutations = {
  useBulkDeleteTemplates: ({
    onSuccess,
  }: {
    onSuccess: (result: RunEachResult<Template, void>) => void;
  }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: (templates: Template[]) =>
        runEach(templates, (template) => templatesApi.delete(template.id)),
      onSuccess: (result) => {
        queryClient.invalidateQueries({ queryKey: templateKeys.custom });
        onSuccess(result);
      },
      meta: {
        inlineError: true,
        success: (_: never, result: RunEachResult<Template, void>) => ({
          verb: 'deleted',
          name:
            result.failed.length > 0 || result.done.length === 0
              ? ''
              : t('templateCount', { count: result.done.length }),
        }),
      },
    });
  },
};
