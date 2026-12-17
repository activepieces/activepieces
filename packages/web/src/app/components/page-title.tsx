import { useEffect } from 'react';
import { create } from 'zustand';

import { flagsHooks } from '@/hooks/flags-hooks';

type PageTitleProps = {
  title: string;
  children: React.ReactNode;
};

const PageTitle = ({ title, children }: PageTitleProps) => {
  const websiteBranding = flagsHooks.useWebsiteBranding();

  useEffect(() => {
    document.title = `${title} | ${websiteBranding.websiteName}`;
    usePageTitle.setState({ title });
    return () => usePageTitle.setState({ title: null });
  }, [title, websiteBranding.websiteName]);

  return children;
};

PageTitle.displayName = 'PageTitle';

const usePageTitle = create<{ title: string | null }>(() => ({ title: null }));

export { PageTitle, usePageTitle };
