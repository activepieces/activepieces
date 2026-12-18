import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Menu } from 'lucide-react';
import { useParams } from 'react-router-dom';

import {
  ChatSparkIcon,
  ChatWaitingDot,
  chatWaitingLabel,
} from '@/components/icons/chat-spark';
import { Button } from '@/components/ui/button';
import { useSidebar } from '@/components/ui/sidebar-shadcn';
import { getProjectName, projectCollectionUtils } from '@/features/projects';
import { ApProjectDisplay } from '@/features/projects/components/ap-project-display';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { useChatWaiting } from '@/features/workspace/lib/use-chat-waiting';
import { flagsHooks } from '@/hooks/flags-hooks';
import { cn } from '@/lib/utils';

import { useChatSheet, useChatWidth } from '../chat-panel/chat-window';

export function MobileSidebarBar() {
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const branding = flagsHooks.useWebsiteBranding();
  const { projectId } = useParams();
  const chatOn = useChatOn();
  const fullPage = useChatWidth() === 'full';

  if (!isMobile) {
    return null;
  }

  return (
    <div className="flex shrink-0 items-center gap-2 bg-gray-2 px-2 pt-2">
      <Button
        variant="ghost"
        size="icon"
        className="size-8 rounded-md"
        aria-label={t('Open menu')}
        aria-expanded={openMobile}
        onClick={() => setOpenMobile(true)}
      >
        <Menu className="size-4" />
      </Button>
      <img
        src={branding.logos.logoIconUrl}
        alt=""
        className="size-5 shrink-0"
        draggable={false}
      />
      {isNil(projectId) ? (
        <span className="truncate text-sm font-medium text-gray-12">
          {branding.websiteName}
        </span>
      ) : (
        <MobileProjectName fallback={branding.websiteName} />
      )}
      {chatOn && !fullPage && <MobileChatButton />}
    </div>
  );
}

function MobileProjectName({ fallback }: { fallback: string }) {
  const { project } = projectCollectionUtils.useCurrentProjectOrNull();
  if (!project) {
    return (
      <span className="truncate text-sm font-medium text-gray-12">
        {fallback}
      </span>
    );
  }
  return (
    <ApProjectDisplay
      title={getProjectName(project)}
      icon={project.icon}
      projectType={project.type}
      containerClassName="min-w-0"
      titleClassName="text-sm font-medium text-gray-12"
      iconClassName="size-5"
      maxLengthToNotShowTooltip={Infinity}
    />
  );
}

function MobileChatButton() {
  const chatSheet = useChatSheet();
  const needsYou = useChatWaiting();
  return (
    <Button
      variant="ghost"
      size="sm"
      className={cn(
        'ml-auto gap-1.5 rounded-md transition-[color,background-color,padding] duration-(--dur-move) ease-(--ease-ap-out) motion-reduce:transition-colors',
        needsYou ? 'has-[>svg]:px-2' : 'has-[>svg]:px-4.25',
      )}
      aria-label={needsYou ? chatWaitingLabel() : t('Chat')}
      onClick={chatSheet.show}
    >
      <ChatSparkIcon className="size-4" />
      <ChatWaitingDot waiting={needsYou} />
    </Button>
  );
}
