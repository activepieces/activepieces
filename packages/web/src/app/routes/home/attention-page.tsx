import { t } from 'i18next';
import { ChevronLeft } from 'lucide-react';
import { Link } from 'react-router-dom';

import { pageWidth } from '@/app/components/project-layout/page-width';
import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { authenticationSession } from '@/lib/authentication-session';
import { routesThatRequireProjectId } from '@/lib/route-utils';
import { cn } from '@/lib/utils';

import { useHomeGuard } from './home-guard';
import { NeedsAttention } from './needs-attention';

export function NeedsAttentionPage() {
  const guard = useHomeGuard();
  if (guard) {
    return guard;
  }
  const projectId = authenticationSession.getProjectId()!;
  return (
    <div className="flex flex-col pb-8">
      <ProjectPageHeader
        title={t('Needs attention')}
        width="band"
        actions={
          <Link
            to={authenticationSession.appendProjectRoutePrefix(
              routesThatRequireProjectId.home,
            )}
            className="flex items-center gap-1 rounded-sm text-sm font-medium text-gray-11 hover:text-gray-12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-9"
          >
            <ChevronLeft className="size-4" aria-hidden />
            {t('Home')}
          </Link>
        }
      />
      <div className={cn('flex flex-col pt-4', pageWidth.band)}>
        <NeedsAttention
          key={projectId}
          projectId={projectId}
          hideWhenHealthy={false}
          limit={null}
        />
      </div>
    </div>
  );
}
