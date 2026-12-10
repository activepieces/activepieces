import { useState } from 'react';

import {
  createTableViewStore,
  TableViewStoreContext,
} from '../hooks/tables-v2-ui-hooks';

export function TableV2ViewStoreProvider({
  tableExternalId,
  children,
}: TableV2ViewStoreProviderProps) {
  const [tableViewStore] = useState(() =>
    createTableViewStore({ tableExternalId }),
  );
  return (
    <TableViewStoreContext.Provider value={tableViewStore}>
      {children}
    </TableViewStoreContext.Provider>
  );
}

type TableV2ViewStoreProviderProps = {
  tableExternalId: string;
  children: React.ReactNode;
};
