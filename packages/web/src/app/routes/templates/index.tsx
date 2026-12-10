import { Permission } from '@activepieces/core-utils';
import {
  Template,
  TemplateTelemetryEventType,
  TemplateType,
  UncategorizedFolderId,
} from '@activepieces/shared';
import { t } from 'i18next';
import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { pageWidth } from '@/app/components/project-layout/page-width';
import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { PermissionNeededTooltip } from '@/components/custom/permission-needed-tooltip';
import { SearchInput } from '@/components/custom/search-input';
import { ViewOnlyNote } from '@/components/custom/view-only-note';
import { Button } from '@/components/ui/button';
import { flowHooks } from '@/features/flows';
import { templatesTelemetryApi, templatesHooks } from '@/features/templates';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

import { AllCategoriesView } from './all-categories-view';
import { CategoryFilterCarousel } from './category-filter-carousel';
import { EmptyTemplatesView } from './empty-templates-view';
import { SelectedCategoryView } from './selected-category-view';

const TemplatesPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { platform } = platformHooks.useCurrentPlatform();
  const { checkAccess } = useAuthorization();
  const canWriteFlow = checkAccess(Permission.WRITE_FLOW);
  const isShowingOfficialTemplates = !platform.plan.manageTemplatesEnabled;
  const templateType = isShowingOfficialTemplates
    ? TemplateType.OFFICIAL
    : TemplateType.CUSTOM;
  const { data: templateCategories } =
    templatesHooks.useTemplateCategories(templateType);
  const {
    templates,
    isLoading,
    isLoadingError,
    refetch,
    clearFilters,
    search,
    setSearch,
    category,
    setCategory,
  } = templatesHooks.useTemplates(templateType);
  const selectedCategory = category as string;
  const { mutate: createFlow, isPending: isCreateFlowPending } =
    flowHooks.useStartFromScratch(UncategorizedFolderId);

  const handleSearchChange = (value: string) => {
    setSearch(value);
  };

  const handleTemplateSelect = useCallback(
    (template: Template) => {
      navigate(`/templates/${template.id}`, {
        state: { templatesSearch: location.search },
      });
      if (template.type === TemplateType.OFFICIAL) {
        templatesTelemetryApi.sendEvent({
          eventType: TemplateTelemetryEventType.VIEW,
          templateId: template.id,
        });
      }
    },
    [navigate, location.search],
  );

  const showAllCategories =
    isShowingOfficialTemplates && selectedCategory === 'All';

  const templatesByCategory = useMemo(() => {
    const grouped: Record<string, Template[]> = {} as Record<
      string,
      Template[]
    >;

    if (showAllCategories) {
      templates?.forEach((template: Template) => {
        if (template.categories?.length) {
          template.categories?.forEach((category: string) => {
            if (!grouped[category]) {
              grouped[category] = [];
            }
            grouped[category].push(template);
          });
        }
      });
    }

    return grouped;
  }, [templates, showAllCategories]);

  const categories = useMemo(() => {
    return ['All', ...(templateCategories || [])];
  }, [templateCategories]);

  const hasTemplates = showAllCategories
    ? Object.keys(templatesByCategory).length > 0
    : templates && templates.length > 0;

  const hasFilters = search.length > 0 || selectedCategory !== 'All';

  return (
    <div className="flex flex-col pb-12">
      <ProjectPageHeader
        title={t('Templates')}
        width="band"
        actions={
          <PermissionNeededTooltip hasPermission={canWriteFlow}>
            <Button
              variant="outline"
              disabled={!canWriteFlow}
              onClick={() => createFlow()}
              loading={isCreateFlowPending}
            >
              {t('Start from scratch')}
            </Button>
          </PermissionNeededTooltip>
        }
      />
      {!canWriteFlow && (
        <ViewOnlyNote className={cn('pb-2', pageWidth.band, 'px-4')} />
      )}
      <div
        className={cn(
          'flex flex-col gap-6 pt-2',
          pageWidth.band,
          DASHBOARD_CONTENT_PADDING_X,
        )}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <div className="w-full max-w-80">
            <SearchInput
              data-testid="templates-search-input"
              value={search}
              onChange={handleSearchChange}
              placeholder={t('Search templates')}
            />
          </div>
          {categories.length > 1 && (
            <CategoryFilterCarousel
              categories={categories}
              selectedCategory={selectedCategory}
              onCategorySelect={setCategory}
            />
          )}
        </div>
        {isLoadingError ? (
          <DataFetchErrorState
            entity={t('templates')}
            onRetry={() => refetch()}
          />
        ) : !hasTemplates && !isLoading ? (
          <EmptyTemplatesView
            hasFilters={hasFilters}
            onClearFilters={clearFilters}
          />
        ) : showAllCategories ? (
          <AllCategoriesView
            templatesByCategory={templatesByCategory}
            categories={categories.filter(
              (category) => templatesByCategory[category],
            )}
            onCategorySelect={setCategory}
            onTemplateSelect={handleTemplateSelect}
            isLoading={isLoading}
            hideHeader={!isShowingOfficialTemplates}
          />
        ) : (
          <SelectedCategoryView
            category={selectedCategory}
            templates={templates ?? []}
            onTemplateSelect={handleTemplateSelect}
            isLoading={isLoading}
            showCategoryTitle={false}
          />
        )}
      </div>
    </div>
  );
};

export { TemplatesPage };
