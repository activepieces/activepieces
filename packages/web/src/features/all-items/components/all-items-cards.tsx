import { ProjectWithLimits } from '@activepieces/shared';

import { useAllItemsEditing } from '../hooks/use-all-items-editing';
import { AllItemsEntry, allItemsEntries } from '../lib/all-items-entries';

import { AllItemsEditDialogs } from './all-items-edit-dialogs';
import { FlowCard } from './flow-card';
import { ItemActionsMenu } from './item-actions-menu';
import { ProjectSection } from './item-card';
import { TableCard } from './table-card';

export function AllItemsCards({
  entries,
  projects,
  onOpen,
}: {
  entries: AllItemsEntry[];
  projects: ProjectWithLimits[];
  onOpen: (entry: AllItemsEntry) => void;
}) {
  const editing = useAllItemsEditing({ entries, onDone: noop });
  return (
    <>
      {allItemsEntries.groupByProject({ entries, projects }).map((group) => (
        <ProjectSection
          key={group.project.id}
          project={group.project}
          count={group.entries.length}
        >
          {group.entries.map((entry) => {
            const menu = (
              <ItemActionsMenu
                entry={entry}
                onRename={() => editing.startRename(entry)}
                onMove={() => editing.startMove([entry])}
                actions={editing.actions}
                canEdit={editing.canEdit(entry)}
                placement="card"
              />
            );
            return entry.kind === 'flow' ? (
              <FlowCard
                key={allItemsEntries.key(entry)}
                item={entry.item}
                onOpen={() => onOpen(entry)}
                menu={menu}
              />
            ) : (
              <TableCard
                key={allItemsEntries.key(entry)}
                item={entry.item}
                onOpen={() => onOpen(entry)}
                menu={menu}
              />
            );
          })}
        </ProjectSection>
      ))}
      <AllItemsEditDialogs editing={editing} />
    </>
  );
}

function noop() {
  return undefined;
}
