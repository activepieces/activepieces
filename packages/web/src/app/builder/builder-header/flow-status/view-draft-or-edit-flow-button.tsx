import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { authenticationSession } from '@/lib/authentication-session';
import { isEditableTarget } from '@/lib/dom-utils';

import { useBuilderStateContext } from '../../builder-hooks';
import { flowCanvasHooks } from '../../flow-canvas/hooks';

const EditFlowOrViewDraftButton = ({
  variant = 'outline',
  backToDraft = false,
}: {
  variant?: 'outline' | 'default';
  backToDraft?: boolean;
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { checkAccess } = useAuthorization();
  const { switchToDraft, isSwitchingToDraftPending } =
    flowCanvasHooks.useSwitchToDraft();
  const flowId = useBuilderStateContext((state) => state.flow.id);
  const permissionToEditFlow = checkAccess(Permission.WRITE_FLOW);
  const isRunsPage = location.pathname.includes('/runs/');
  const handleClick = () => {
    if (isRunsPage) {
      navigate(
        authenticationSession.appendProjectRoutePrefix(`/flows/${flowId}`),
      );
      return;
    }
    switchToDraft();
  };
  const latest = useRef(handleClick);
  latest.current = handleClick;
  useEffect(() => {
    const keydownHandler = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        isEditableTarget(event.target) ||
        document.querySelector(
          '[role="dialog"],[role="menu"],[role="listbox"],[data-radix-popper-content-wrapper]',
        )
      ) {
        return;
      }
      latest.current();
    };
    window.addEventListener('keydown', keydownHandler);
    return () => window.removeEventListener('keydown', keydownHandler);
  }, []);

  const text = backToDraft
    ? t('Back to draft')
    : permissionToEditFlow
    ? t('Edit flow')
    : t('View draft');

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="sm"
          variant={variant}
          loading={isSwitchingToDraftPending}
          loadingText={text}
          onClick={handleClick}
        >
          {text}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{`${text} (Esc)`}</TooltipContent>
    </Tooltip>
  );
};
EditFlowOrViewDraftButton.displayName = 'EditFlowOrViewDraftButton';
export { EditFlowOrViewDraftButton };
