import { t } from 'i18next';
import { SearchXIcon } from 'lucide-react';

const NoSearchResults = ({ title }: NoSearchResultsProps) => {
  return (
    <div className="flex items-center justify-center gap-2 mt-5  flex-col">
      <SearchXIcon className="w-[35px] h-[35px]"></SearchXIcon>
      <div className="text-center font-semibold">{title}</div>
      <div className="text-center ">{t('Try adjusting your search')}</div>
    </div>
  );
};

type NoSearchResultsProps = {
  title: string;
};

NoSearchResults.displayName = 'NoSearchResults';
export { NoSearchResults };
