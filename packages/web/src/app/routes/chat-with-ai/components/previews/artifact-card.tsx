import { t } from 'i18next';
import { ChevronDown, LucideIcon, Maximize2 } from 'lucide-react';
import { ReactNode, useState } from 'react';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

import { StatusCard, StatusCardHeader } from '../chat-ui/status-card';

import { PreviewIconButton } from './preview-card';

export function ArtifactCard({
  icon: Icon,
  title,
  meta,
  actions,
  views,
  children,
  renderExpanded,
  expandedActions,
  defaultOpen = true,
  className,
}: ArtifactCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<ArtifactView>('preview');

  return (
    <StatusCard className={cn('my-3 gap-0', className)}>
      <StatusCardHeader
        tile={<ArtifactTile icon={Icon} />}
        title={title}
        meta={meta}
        trailing={
          <div className="-me-1.5 flex items-center gap-0.5">
            {actions}
            {renderExpanded && (
              <PreviewIconButton
                icon={Maximize2}
                label={t('Expand')}
                onClick={() => setExpanded(true)}
              />
            )}
            <PreviewIconButton
              icon={ChevronDown}
              label={open ? t('Fold') : t('Open')}
              onClick={() => setOpen(!open)}
              ariaExpanded={open}
              className={cn(
                '[&_svg]:transition-transform [&_svg]:duration-(--dur-base) [&_svg]:ease-(--ease-ap-out) motion-reduce:[&_svg]:transition-none',
                open && '[&_svg]:rotate-180',
              )}
            />
          </div>
        }
      />
      {open && (
        <div className="mt-3 flex min-w-0 flex-col gap-2">
          {views && (
            <Tabs
              value={view}
              onValueChange={(value) => setView(value as ArtifactView)}
            >
              <TabsList size="sm">
                <TabsTrigger value="preview" size="sm">
                  {t('Preview')}
                </TabsTrigger>
                <TabsTrigger value="code" size="sm">
                  {t('Code')}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}
          {views ? views[view] : children}
        </div>
      )}
      {renderExpanded && (
        <Dialog open={expanded} onOpenChange={setExpanded}>
          <DialogContent className="flex h-[85vh] w-[90vw] max-w-5xl flex-col gap-3">
            <DialogHeader className="flex-row items-center gap-2 pe-8">
              <DialogTitle className="flex min-w-0 flex-1 items-center gap-2">
                <Icon className="size-4 shrink-0 text-gray-11" />
                <span className="truncate">{title}</span>
              </DialogTitle>
              {expandedActions}
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-auto">
              {renderExpanded()}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </StatusCard>
  );
}

export function ArtifactWell({ className, children }: ArtifactWellProps) {
  return (
    <div
      className={cn(
        'min-w-0 overflow-hidden rounded-lg border border-gray-4 bg-gray-2',
        className,
      )}
    >
      {children}
    </div>
  );
}

function ArtifactTile({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center rounded-[10px] border border-gray-5 text-gray-11"
    >
      <Icon className="size-4.5" />
    </span>
  );
}

type ArtifactView = 'preview' | 'code';

type ArtifactCardProps = {
  icon: LucideIcon;
  title: string;
  meta?: string;
  actions?: ReactNode;
  views?: Record<ArtifactView, ReactNode>;
  children?: ReactNode;
  renderExpanded?: () => ReactNode;
  expandedActions?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
};

type ArtifactWellProps = {
  className?: string;
  children: ReactNode;
};
