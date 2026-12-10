import { EventDestination } from '@activepieces/shared';
import { t } from 'i18next';
import { MoreHorizontal, Pencil, Trash } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { eventDestinationsCollectionUtils } from '../lib/event-destinations-collection';
import { EVENT_STREAMING_PATH } from '../lib/event-streaming-path';

const EventDestinationActions = ({
  destination,
}: {
  destination: EventDestination;
}) => {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  return (
    <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
      <DropdownMenu
        modal={true}
        open={dropdownOpen}
        onOpenChange={setDropdownOpen}
      >
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-xs"
            className="text-gray-11"
            aria-label={t('More actions')}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            {...adminControl(
              AdminControl.EVENT_DESTINATIONS_DESTINATION_EDIT_OPEN,
            )}
            asChild
          >
            <Link to={`${EVENT_STREAMING_PATH}/${destination.id}`}>
              <Pencil className="h-4 w-4 mr-2" />
              {t('Edit')}
            </Link>
          </DropdownMenuItem>

          <DropdownMenuSeparator />
          <DropdownMenuItem
            {...adminControl(
              AdminControl.EVENT_DESTINATIONS_DESTINATION_DELETE_OPEN,
            )}
            variant="destructive"
            onSelect={() => {
              setDropdownOpen(false);
              setDeleteOpen(true);
            }}
          >
            <Trash className="h-4 w-4 mr-2" />
            {t('Delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmationDeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        errorTitle={t("Couldn't delete destination")}
        title={t('Delete destination?')}
        itemName={destination.url}
        message={t('Events will stop being sent to it.')}
        entityName={t('Destination')}
        buttonText={t('Delete')}
        pendingText={t('Deleting…')}
        successVerb="deleted"
        showToast
        mutationFn={() =>
          eventDestinationsCollectionUtils.delete([destination.id])
        }
        controlId={AdminControl.EVENT_DESTINATIONS_DESTINATION_DELETE_CONFIRM}
      />
    </div>
  );
};

export default EventDestinationActions;
