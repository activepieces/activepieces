import { t } from 'i18next';

import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from '@/components/ui/item';
import { Switch } from '@/components/ui/switch';
import { templatesMutations } from '@/features/templates';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';

export function ShowOfficialTemplatesSwitch() {
  const { platform } = platformHooks.useCurrentPlatform();
  const { mutate, isPending } =
    templatesMutations.useSetShowOfficialTemplates();
  return (
    <Item variant="outline" size="sm" className="flex-nowrap bg-panel">
      <ItemContent className="min-w-0">
        <ItemTitle>{t('Show official templates')}</ItemTitle>
        <ItemDescription>
          {platform.showOfficialTemplates
            ? t('Users see your templates first, then the official ones.')
            : t('Users only see your templates.')}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <Switch
          checked={platform.showOfficialTemplates}
          disabled={isPending}
          aria-label={t('Show official templates')}
          onCheckedChange={(checked) => mutate(checked)}
          {...adminControl(AdminControl.TEMPLATES_OFFICIAL_TOGGLE)}
        />
      </ItemActions>
    </Item>
  );
}
