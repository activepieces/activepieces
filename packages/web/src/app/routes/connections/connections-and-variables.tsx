import { VariablesPage } from '../variables';

import { useConnectionsView } from './connections-view';

import { AppConnectionsPage } from '.';

export function ConnectionsAndVariablesPage() {
  const view = useConnectionsView();
  return view === 'variables' ? <VariablesPage /> : <AppConnectionsPage />;
}
