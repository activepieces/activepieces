import { t } from 'i18next';
import {
  ChevronDown,
  Copy,
  Download,
  LucideIcon,
  Maximize2,
  MoreHorizontal,
} from 'lucide-react';
import { ReactNode, useState } from 'react';

import { clipboardUtils } from '@/components/custom/clipboard/use-copy-to-clipboard';
import {
  downloadUtils,
  DownloadTextParams,
} from '@/components/custom/download-button';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';

import { StatusCard, StatusCardHeader } from '../chat-ui/status-card';

import { PreviewIconButton } from './preview-card';

export function ArtifactCard({
  icon: Icon,
  title,
  meta,
  actions = [],
  views,
  children,
  renderExpanded,
  expandedActions,
  onExpand,
  onOpenChange,
  defaultOpen = true,
  wrapTitle = false,
  className,
}: ArtifactCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const hasBody = views !== undefined || children !== undefined;
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<ArtifactView>('preview');
  const allActions: ArtifactAction[] =
    renderExpanded || onExpand
      ? [
          ...actions,
          {
            icon: Maximize2,
            label: t('Expand'),
            onSelect: onExpand ?? (() => setExpanded(true)),
          },
        ]
      : actions;
  const folds = allActions.length > 1;

  return (
    <StatusCard className={cn('my-3 gap-0', className)}>
      <StatusCardHeader
        tile={<ArtifactTile icon={Icon} />}
        title={
          wrapTitle ? (
            <span className="line-clamp-2 whitespace-normal break-words">
              {title}
            </span>
          ) : (
            title
          )
        }
        titleText={title}
        meta={meta}
        trailing={
          <div className="flex items-center gap-0.5">
            {allActions.map((action) => (
              <PreviewIconButton
                key={action.label}
                icon={action.icon}
                label={action.label}
                onClick={action.onSelect}
                className={cn(folds && 'hidden @chat-sm/chat:inline-flex')}
              />
            ))}
            {folds && <ArtifactMenu actions={allActions} />}
            {hasBody && (
              <PreviewIconButton
                icon={ChevronDown}
                label={open ? t('Fold') : t('Open')}
                onClick={() => {
                  setOpen(!open);
                  onOpenChange?.(!open);
                }}
                ariaExpanded={open}
                className={cn(
                  '[&_svg]:transition-transform [&_svg]:duration-(--dur-base) [&_svg]:ease-(--ease-ap-out) motion-reduce:[&_svg]:transition-none',
                  open && '[&_svg]:rotate-180',
                )}
              />
            )}
          </div>
        }
      />
      {open && hasBody && (
        <div className="mt-3 flex min-w-0 flex-col gap-2">
          {views && (
            <Tabs
              value={view}
              onValueChange={(value) => {
                if (isArtifactView(value)) setView(value);
              }}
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
                <span className={wrapTitle ? 'break-words' : 'truncate'}>
                  {title}
                </span>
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

function ArtifactMenu({ actions }: { actions: ArtifactAction[] }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          type="button"
          aria-label={t('More')}
          className="@chat-sm/chat:hidden"
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map(({ icon: Icon, label, onSelect }) => (
          <DropdownMenuItem key={label} onSelect={onSelect}>
            <Icon className="size-4" />
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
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

function isArtifactView(value: string): value is ArtifactView {
  return value === 'preview' || value === 'code';
}

function resolveText(text: LazyText): string {
  return typeof text === 'function' ? text() : text;
}

export const artifactActions = {
  copy: (value: LazyText): ArtifactAction => ({
    icon: Copy,
    label: t('Copy'),
    onSelect: () => {
      clipboardUtils.copy({ value: resolveText(value) }).catch(() => undefined);
    },
  }),
  download: (params: LazyDownloadParams): ArtifactAction => ({
    icon: Download,
    label: t('Download'),
    onSelect: () =>
      downloadUtils.downloadText({ ...params, text: resolveText(params.text) }),
  }),
  downloadUrl: (url: string, fileName?: string): ArtifactAction => ({
    icon: Download,
    label: t('Download'),
    onSelect: () => openDownload(url, fileName),
  }),
};

function openDownload(url: string, fileName?: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName ?? '';
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.click();
}

type ArtifactView = 'preview' | 'code';

type LazyText = string | (() => string);

type LazyDownloadParams = Omit<DownloadTextParams, 'text'> & {
  text: LazyText;
};

export type ArtifactAction = {
  icon: LucideIcon;
  label: string;
  onSelect: () => void;
};

type ArtifactCardProps = {
  icon: LucideIcon;
  title: string;
  wrapTitle?: boolean;
  meta?: string;
  actions?: ArtifactAction[];
  views?: Record<ArtifactView, ReactNode>;
  children?: ReactNode;
  renderExpanded?: () => ReactNode;
  expandedActions?: ReactNode;
  onExpand?: () => void;
  onOpenChange?: (open: boolean) => void;
  defaultOpen?: boolean;
  className?: string;
};

type ArtifactWellProps = {
  className?: string;
  children: ReactNode;
};
