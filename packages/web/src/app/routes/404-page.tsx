import { t } from 'i18next';
import { LucideIcon, SearchX } from 'lucide-react';
import React from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { SystemScreen } from '@/components/custom/centered-screen';
import { Button } from '@/components/ui/button';

const NotFoundPage: React.FC<NotFoundPageProps> = ({
  title,
  description,
  icon = SearchX,
  actions,
}) => {
  const navigate = useNavigate();
  const canGoBack = window.history.length > 1;
  return (
    <SystemScreen
      icon={icon}
      testId="not-found-title"
      title={title ?? t('Page not found')}
      description={
        description ??
        t('The link may be broken, or the page may have moved or been deleted.')
      }
      actions={
        actions ?? (
          <>
            <Button size="lg" asChild>
              <Link to="/">{t('Go to home')}</Link>
            </Button>
            {canGoBack && (
              <Button size="lg" variant="outline" onClick={() => navigate(-1)}>
                {t('Go back')}
              </Button>
            )}
          </>
        )
      }
    />
  );
};

export default NotFoundPage;

type NotFoundPageProps = {
  title?: string;
  description?: string;
  icon?: LucideIcon;
  actions?: React.ReactNode;
};
