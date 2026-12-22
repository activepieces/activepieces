import { isNil } from '@activepieces/core-utils';
import { PopularTemplate, Template, TemplateType } from '@activepieces/shared';
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { t } from 'i18next';
import { useSearchParams } from 'react-router-dom';
import { useDebounce } from 'use-debounce';

import { platformApi } from '@/api/platforms-api';
import { platformHooks } from '@/hooks/platform-hooks';
import { runEach, RunEachResult } from '@/lib/run-each';

import { templatesApi } from '../api/templates-api';

export const templatesHooks = {
  useListedTemplates: (): ListedTemplates => {
    const { platform } = platformHooks.useCurrentPlatform();
    if (!platform.plan.manageTemplatesEnabled) {
      return { type: TemplateType.OFFICIAL, includesOfficial: true };
    }
    return platform.showOfficialTemplates
      ? { type: undefined, includesOfficial: true }
      : { type: TemplateType.CUSTOM, includesOfficial: false };
  },

  useTemplateCategories: () => {
    return useQuery<string[], Error>({
      queryKey: ['template', 'categories'],
      queryFn: async () => {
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

  useTemplates: () => {
    const { type, includesOfficial } = templatesHooks.useListedTemplates();
    const [searchParams, setSearchParams] = useSearchParams();

    const search = searchParams.get('search') ?? '';
    const category =
      (includesOfficial && searchParams.get('category')) || undefined;

    const [debouncedSearch] = useDebounce(search, 300);

    const { data: templates, isLoading } = useQuery<Template[], Error>({
      queryKey: [...templateKeys.all, type, debouncedSearch, category],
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

    return {
      templates,
      includesOfficial,
      isLoading,
      search,
      setSearch,
      category: category || 'All',
      setCategory,
    };
  },

  useTemplateGallery: () => {
    const { type, includesOfficial } = templatesHooks.useListedTemplates();

    const list = useQuery<Template[], Error>({
      queryKey: [...templateKeys.all, 'gallery', type],
      queryFn: async () => (await templatesApi.list({ type })).data,
      staleTime: 5 * 60 * 1000,
    });
    const popular = useQuery<PopularTemplate[], Error>({
      queryKey: [...templateKeys.all, 'popular'],
      queryFn: async () => (await templatesApi.listPopular()).data,
      enabled: includesOfficial,
      staleTime: 5 * 60 * 1000,
    });
    const categories = templatesHooks.useTemplateCategories();

    return {
      templates: list.data ?? NO_TEMPLATES,
      usage: (includesOfficial && popular.data) || NO_USAGE,
      preferredOrder: categories.data ?? NO_CATEGORIES,
      isLoading: list.isLoading,
      isLoadingError: list.isLoadingError,
      refetch: list.refetch,
    };
  },
};

const NO_TEMPLATES: Template[] = [];
const NO_USAGE: PopularTemplate[] = [];
const NO_CATEGORIES: string[] = [];

export const templateKeys = {
  all: ['templates'] as const,
  custom: ['custom-templates'] as const,
};

export const templatesMutations = {
  useSetShowOfficialTemplates: () => {
    const queryClient = useQueryClient();
    const { platform, setCurrentPlatform } = platformHooks.useCurrentPlatform();
    return useMutation({
      mutationFn: (showOfficialTemplates: boolean) =>
        platformApi.update({ showOfficialTemplates }, platform.id),
      onSuccess: (updatedPlatform) =>
        setCurrentPlatform(queryClient, updatedPlatform),
    });
  },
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

type ListedTemplates = {
  type: TemplateType | undefined;
  includesOfficial: boolean;
};
