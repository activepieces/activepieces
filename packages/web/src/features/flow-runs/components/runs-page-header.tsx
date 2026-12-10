import { t } from 'i18next';

export function RunsPageHeader() {
  return (
    <header className="flex items-center px-4 pt-6 md:px-6">
      <h1 className="text-xl font-semibold tracking-tight text-balance text-gray-12">
        {t('Runs')}
      </h1>
    </header>
  );
}
