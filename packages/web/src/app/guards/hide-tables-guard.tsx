import { Navigate } from 'react-router-dom';

import { useEmbedding } from '@/components/providers/embed-provider';
import { routesThatRequireProjectId } from '@/lib/route-utils';

export function HideTablesGuard({ children }: { children: React.ReactNode }) {
  const { embedState } = useEmbedding();
  if (embedState.hideTables) {
    return <Navigate to={routesThatRequireProjectId.automations} replace />;
  }
  return <>{children}</>;
}
