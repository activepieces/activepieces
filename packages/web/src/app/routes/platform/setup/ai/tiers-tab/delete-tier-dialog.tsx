import { PlatformModelTier } from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { platformModelTierMutations } from '@/features/platform-admin/hooks/platform-model-tier-hooks';
import { platformConfigurationHooks } from '@/hooks/platform-configuration-hooks';
import { AdminControl } from '@/lib/admin-control';

export function DeleteTierDialog({
  tier,
  tiers,
  specificModelsVisible,
  ...props
}: DeleteTierDialogProps) {
  const open = tier !== null;
  const [wasOpen, setWasOpen] = useState(open);
  const [shown, setShown] = useState(
    tier && { tier, tiers, specificModelsVisible, session: 0 },
  );
  if (open !== wasOpen) {
    setWasOpen(open);
    if (tier) {
      setShown({
        tier,
        tiers,
        specificModelsVisible,
        session: (shown?.session ?? 0) + 1,
      });
    }
  }
  return (
    shown && (
      <DeleteTierConfirm
        key={shown.session}
        shownTier={shown.tier}
        tiers={shown.tiers}
        specificModelsVisible={shown.specificModelsVisible}
        open={open}
        {...props}
      />
    )
  );
}

function DeleteTierConfirm({
  shownTier,
  open,
  tiers,
  specificModelsVisible,
  onOpenChange,
  returnFocusTo,
  onReturnFocus,
}: Omit<DeleteTierDialogProps, 'tier'> & {
  shownTier: PlatformModelTier;
  open: boolean;
}) {
  const queryClient = useQueryClient();
  const [replacedBy, setReplacedBy] = useState<string | undefined>(undefined);
  const { mutateAsync: remove } = platformModelTierMutations.useDelete();
  const replacements = tiers.filter(
    (candidate) => candidate.id !== shownTier.id,
  );
  const isLast = replacements.length === 0;
  const replacement = replacements.find(
    (candidate) => candidate.id === replacedBy,
  );
  const needsFlip = isLast && !specificModelsVisible;

  return (
    <ConfirmationDeleteDialog
      errorTitle={t("Couldn't delete tier")}
      open={open}
      onOpenChange={onOpenChange}
      contentClassName="sm:max-w-md"
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        onReturnFocus({ target: returnFocusTo ?? null });
      }}
      title={t('Delete {name}?', { name: shownTier.name })}
      message={
        isLast
          ? t('This is your last tier.')
          : t('Anything using {name} moves to the tier you pick.', {
              name: shownTier.name,
            })
      }
      body={
        isLast ? (
          <div className="flex flex-col gap-2 rounded-md border border-warning-7 bg-warning-2 p-3 text-sm text-warning-11">
            <p className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              <span>
                {t(
                  'Anything still using {name} will stop working until someone picks a new model.',
                  { name: shownTier.name },
                )}
              </span>
            </p>
            {needsFlip && (
              <p className="pl-6">
                {t(
                  'Specific models will be shown to builders again, so they still have something to pick.',
                )}
              </p>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="tier-replacement">{t('Move them to')}</Label>
            <Select value={replacedBy} onValueChange={setReplacedBy}>
              <SelectTrigger id="tier-replacement">
                <SelectValue placeholder={t('Pick a tier')} />
              </SelectTrigger>
              <SelectContent>
                {replacements.map((candidate) => (
                  <SelectItem key={candidate.id} value={candidate.id}>
                    <span className="flex items-center gap-2">
                      <span aria-hidden="true">{candidate.emoji}</span>
                      <span>{candidate.name}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {replacement !== undefined && shownTier.isDefault && (
              <p className="text-xs text-gray-11">
                {t('{name} becomes the default tier.', {
                  name: replacement.name,
                })}
              </p>
            )}
            {replacement !== undefined && shownTier.isFast && (
              <p className="text-xs text-gray-11">
                {t('{name} becomes the fast tier.', { name: replacement.name })}
              </p>
            )}
          </div>
        )
      }
      buttonText={t('Delete tier')}
      confirmDisabled={!isLast && replacedBy === undefined}
      controlId={AdminControl.AI_TIER_DELETE_CONFIRM}
      mutationFn={async () => {
        await remove({ id: shownTier.id, replacedBy });
        queryClient
          .invalidateQueries({ queryKey: platformConfigurationHooks.queryKey })
          .catch(() => undefined);
      }}
    />
  );
}

type DeleteTierDialogProps = {
  tier: PlatformModelTier | null;
  tiers: PlatformModelTier[];
  specificModelsVisible: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusTo?: HTMLElement | null;
  onReturnFocus: (args: { target: HTMLElement | null }) => void;
};
