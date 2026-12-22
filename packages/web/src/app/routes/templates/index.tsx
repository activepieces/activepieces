import { partition } from '@activepieces/core-utils';
import {
  Template,
  TemplateTelemetryEventType,
  TemplateType,
  UncategorizedFolderId,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Plus } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import { PageHeader } from '@/components/custom/page-header';
import { SearchInput } from '@/components/custom/search-input';
import { Button } from '@/components/ui/button';
import { flowHooks } from '@/features/flows';
import { templatesTelemetryApi, templatesHooks } from '@/features/templates';
import { DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

import { AllCategoriesView } from './all-categories-view';
import { CategoryFilterCarousel } from './category-filter-carousel';
import { EmptyTemplatesView } from './empty-templates-view';
import { SelectedCategoryView } from './selected-category-view';

const TemplatesPage = () => {
  const navigate = useNavigate();
  const { data: templateCategories } = templatesHooks.useTemplateCategories();
  const {
    templates,
    includesOfficial: isShowingOfficialTemplates,
    isLoading,
    search,
    setSearch,
    category,
    setCategory,
  } = templatesHooks.useTemplates();
  const selectedCategory = category as string;
  const { mutate: createFlow, isPending: isCreateFlowPending } =
    flowHooks.useStartFromScratch(UncategorizedFolderId);

  const handleSearchChange = (value: string) => {
    setSearch(value);
  };

  const handleTemplateSelect = useCallback(
    (template: Template) => {
      navigate(`/templates/${template.id}`);
      if (template.type === TemplateType.OFFICIAL) {
        templatesTelemetryApi.sendEvent({
          eventType: TemplateTelemetryEventType.VIEW,
          templateId: template.id,
        });
      }
    },
    [navigate],
  );

  const showAllCategories =
    isShowingOfficialTemplates && selectedCategory === 'All';

  const [ownTemplates, officialTemplates] = useMemo(
    () =>
      partition(
        templates ?? [],
        (template) => template.type === TemplateType.CUSTOM,
      ),
    [templates],
  );
  const showOwnSection =
    showAllCategories && !isLoading && ownTemplates.length > 0;

  const templatesByCategory = useMemo(() => {
    const grouped: Record<string, Template[]> = {} as Record<
      string,
      Template[]
    >;

    if (showAllCategories) {
      officialTemplates.forEach((template: Template) => {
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
  }, [officialTemplates, showAllCategories]);

  const categories = useMemo(() => {
    return ['All', ...(templateCategories || [])];
  }, [templateCategories]);

  const hasTemplates = showAllCategories
    ? showOwnSection || Object.keys(templatesByCategory).length > 0
    : templates && templates.length > 0;
  const showCategoryTitleForOfficialTemplates =
    isShowingOfficialTemplates && selectedCategory !== 'All';

  return (
    <div>
      <div>
        <div className="sticky top-0 z-10 bg-gray-1">
          <PageHeader
            className="static"
            title={
              <>
                <div className="flex flex-row w-full justify-between gap-1">
                  <SearchInput
                    data-testid="templates-search-input"
                    value={search}
                    onChange={handleSearchChange}
                    placeholder={t('Search templates by name or description')}
                  ></SearchInput>
                  <div className="flex flex-row justify-end w-[50%]">
                    <Button
                      variant="outline"
                      className="gap-2 h-full"
                      onClick={() => createFlow()}
                      disabled={isCreateFlowPending}
                    >
                      <Plus className="w-4 h-4" />
                      {t('Start from scratch')}
                    </Button>
                  </div>
                </div>
              </>
            }
          ></PageHeader>

          {isShowingOfficialTemplates && categories && (
            <CategoryFilterCarousel
              categories={categories}
              selectedCategory={selectedCategory}
              onCategorySelect={setCategory}
            />
          )}
        </div>
        <div className={DASHBOARD_CONTENT_PADDING_X}>
          {!hasTemplates && !isLoading ? (
            <EmptyTemplatesView />
          ) : showAllCategories ? (
            <div className="space-y-6">
              {showOwnSection && (
                <SelectedCategoryView
                  title={t("Your team's templates")}
                  templates={ownTemplates}
                  onTemplateSelect={handleTemplateSelect}
                  showCategoryTitle
                />
              )}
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
            </div>
          ) : (
            <SelectedCategoryView
              title={selectedCategory}
              templates={templates ?? []}
              onTemplateSelect={handleTemplateSelect}
              isLoading={isLoading}
              showCategoryTitle={showCategoryTitleForOfficialTemplates}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export { TemplatesPage };
