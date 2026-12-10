import { tryCatch } from '@activepieces/core-utils';
import { useKeyPress, useReactFlow, useViewport } from '@xyflow/react';
import { t } from 'i18next';
import {
  Ellipsis,
  Fullscreen,
  GalleryHorizontalEnd,
  GalleryVerticalEnd,
  Hand,
  ImageDown,
  LoaderCircle,
  Minus,
  MousePointer,
  Plus,
  StickyNote,
} from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { isMac } from '@/lib/dom-utils';

import { useBuilderStateContext } from '../../builder-hooks';
import { NoteDragOverlayMode } from '../../state/notes-state';
import { flowCanvasConsts } from '../utils/consts';
import { flowScreenshotUtils } from '../utils/flow-screenshot-utils';

import { CanvasControlButton } from './canvas-control-button';
import { useFitToView } from './use-fit-to-view';

const CanvasControls = ({
  canvasWidth,
  canvasHeight,
  hasCanvasBeenInitialised,
  selectedStep,
}: {
  canvasWidth: number;
  canvasHeight: number;
  hasCanvasBeenInitialised: boolean;
  selectedStep: string | null;
}) => {
  const { zoomIn, zoomOut, zoomTo, getNodes } = useReactFlow();
  const { zoom } = useViewport();
  const { handleFitToView } = useFitToView({
    canvasWidth,
    canvasHeight,
    hasCanvasBeenInitialised,
    selectedStep,
  });

  const canvasOrientation = useBuilderStateContext(
    (state) => state.canvasOrientation,
  );
  const [noteDragOverlayMode, setDraggedNote] = useBuilderStateContext(
    (state) => [state.noteDragOverlayMode, state.setDraggedNote],
  );
  const [
    setPanningMode,
    panningMode,
    showMinimap,
    setShowMinimap,
    readonly,
    setCanvasOrientation,
    flowDisplayName,
  ] = useBuilderStateContext((state) => {
    return [
      state.setPanningMode,
      state.panningMode,
      state.showMinimap,
      state.setShowMinimap,
      state.readonly,
      state.setCanvasOrientation,
      state.flowVersion.displayName,
    ];
  });

  const [isCapturingImage, setIsCapturingImage] = useState(false);
  const handleDownloadFlowAsImage = async () => {
    setIsCapturingImage(true);
    const { error } = await tryCatch(() =>
      flowScreenshotUtils.downloadFlowAsImage({
        nodes: getNodes(),
        flowName: flowDisplayName,
      }),
    );
    if (error) {
      console.error(error);
      toast.error(t('Failed to capture the flow image'));
    }
    setIsCapturingImage(false);
  };

  const handleToggleOrientation = () => {
    const newOrientation =
      canvasOrientation === 'horizontal' ? 'vertical' : 'horizontal';
    setCanvasOrientation(newOrientation);
    // the canvas remounts when the orientation changes, give it a frame to sync nodes before fitting
    setTimeout(
      () =>
        handleFitToView({
          isInitialRenderCall: false,
          orientation: newOrientation,
        }),
      100,
    );
  };

  const handleCreateNote = () => {
    setDraggedNote(
      {
        id: '',
        content: '',
        createdAt: '',
        updatedAt: '',
        position: { x: 0, y: 0 },
        size: {
          width: flowCanvasConsts.NOTE_CREATION_OVERLAY_WIDTH,
          height: flowCanvasConsts.NOTE_CREATION_OVERLAY_HEIGHT,
        },
        color: flowCanvasConsts.DEFAULT_NOTE_COLOR,
      },
      NoteDragOverlayMode.CREATE,
    );
  };

  const spacePressed = useKeyPress('Space');
  const shiftPressed = useKeyPress('Shift');
  const isInGrabMode =
    (spacePressed || panningMode === 'grab') && !shiftPressed;
  const isHorizontal = canvasOrientation === 'horizontal';

  const zoomPercent = Math.round(zoom * 100);
  const modKey = isMac() ? '⌘' : 'Ctrl+';

  return (
    <div
      id="canvas-controls"
      className="@container pointer-events-none absolute bottom-2 left-0 z-50 flex w-full justify-center px-2"
    >
      <div
        role="toolbar"
        aria-label={t('Canvas')}
        className="pointer-events-auto flex items-center gap-1 rounded-xl bg-panel p-1 shadow-(--over)"
      >
        <CanvasControlButton
          tooltip={t('Zoom out')}
          icon={Minus}
          onClick={() => zoomOut({ duration: 0 })}
        />
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="w-14 px-0 tabular-nums text-gray-12 @max-md:hidden"
              aria-label={t('Reset zoom to 100%')}
              onClick={() => zoomTo(1, { duration: 0 })}
            >
              {`${zoomPercent}%`}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">{t('Reset zoom to 100%')}</TooltipContent>
        </Tooltip>
        <CanvasControlButton
          tooltip={t('Zoom in')}
          icon={Plus}
          onClick={() => zoomIn({ duration: 0 })}
        />
        <CanvasControlButton
          tooltip={t('Fit to view')}
          icon={Fullscreen}
          label={t('Fit')}
          onClick={() => handleFitToView({ isInitialRenderCall: false })}
        />
        <Separator orientation="vertical" className="mx-1 h-5 @max-md:hidden" />
        <CanvasControlButton
          tooltip={t('Hand: drag to pan (hold Space)')}
          icon={Hand}
          active={isInGrabMode}
          onClick={() => setPanningMode('grab')}
        />
        <CanvasControlButton
          tooltip={t('Select: drag to select steps (hold Shift)')}
          icon={MousePointer}
          active={!isInGrabMode}
          onClick={() => setPanningMode('pan')}
        />
        {!readonly && (
          <>
            <Separator
              orientation="vertical"
              className="mx-1 h-5 @max-md:hidden"
            />
            <CanvasControlButton
              tooltip={t('Add note')}
              icon={StickyNote}
              label={t('Note')}
              active={noteDragOverlayMode === NoteDragOverlayMode.CREATE}
              onClick={handleCreateNote}
            />
          </>
        )}
        <DropdownMenu>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('More canvas options')}
                >
                  {isCapturingImage ? (
                    <LoaderCircle className="size-4 animate-spin" />
                  ) : (
                    <Ellipsis className="size-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent side="top">
              {t('More canvas options')}
            </TooltipContent>
          </Tooltip>
          <DropdownMenuContent side="top" align="end" className="min-w-56">
            <DropdownMenuItem onSelect={handleToggleOrientation}>
              {isHorizontal ? (
                <GalleryVerticalEnd className="size-4" />
              ) : (
                <GalleryHorizontalEnd className="size-4" />
              )}
              {isHorizontal ? t('Vertical layout') : t('Horizontal layout')}
            </DropdownMenuItem>
            <DropdownMenuCheckboxItem
              checked={showMinimap}
              onCheckedChange={(checked) => setShowMinimap(checked === true)}
            >
              {t('Minimap')}
              <span className="ml-auto text-xs tracking-widest text-gray-11">
                {`${modKey}M`}
              </span>
            </DropdownMenuCheckboxItem>
            <DropdownMenuItem
              disabled={isCapturingImage}
              onSelect={() => {
                handleDownloadFlowAsImage().catch(() => undefined);
              }}
            >
              <ImageDown className="size-4" />
              {t('Download as image')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
};

export { CanvasControls };
