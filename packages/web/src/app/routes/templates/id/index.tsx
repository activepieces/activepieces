import { isNil, apId } from '@activepieces/core-utils';
import {
  PopulatedFlow,
  FlowVersionState,
  FlowStatus,
  FlowOperationStatus,
  TemplateType,
  Template,
} from '@activepieces/shared';
import { ReactFlowProvider } from '@xyflow/react';
import { t } from 'i18next';
import { ArrowLeft, Link, ExternalLink } from 'lucide-react';
import { useMemo, useState, useRef, useEffect } from 'react';
import { Link as RouterLink, useLocation, useNavigate } from 'react-router-dom';

import { FlowCanvas } from '@/app/builder/flow-canvas';
import { CanvasControls } from '@/app/builder/flow-canvas/canvas-controls';
import { BuilderStateProvider } from '@/app/builder/state/builder-state-provider';
import { ShellHeaderContent } from '@/app/components/shell/shell-header-content';
import { clipboardUtils } from '@/components/custom/clipboard/use-copy-to-clipboard';
import { Button } from '@/components/ui/button';
import { UseTemplateDialog } from '@/features/templates/components/use-template-dialog';
import { authenticationSession } from '@/lib/authentication-session';
import { formatUtils } from '@/lib/format-utils';
import { FROM_QUERY_PARAM } from '@/lib/navigation-utils';

import { FlowCard } from './flow-card';
import { PieceCard } from './piece-card';

type TemplateDetailsPageProps = {
  template: Template;
};

const TemplateDetailsPage = ({ template }: TemplateDetailsPageProps) => {
  const token = authenticationSession.getToken();
  const location = useLocation();
  const navigate = useNavigate();
  const [hasCanvasBeenInitialised, setHasCanvasBeenInitialised] =
    useState(false);
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedFlowIndex, setSelectedFlowIndex] = useState(0);
  const [renderKey, setRenderKey] = useState(0);
  const isNotAuthenticated = isNil(token);

  const mockFlow = useMemo<PopulatedFlow | null>(() => {
    if (!template || !template.flows || template.flows.length === 0) {
      return null;
    }

    const selectedFlow = template.flows[selectedFlowIndex];
    if (!selectedFlow) {
      return null;
    }

    const flowId = apId();
    return {
      id: flowId,
      projectId: apId(),
      externalId: apId(),
      folderId: null,
      status: FlowStatus.DISABLED,
      publishedVersionId: null,
      metadata: null,
      operationStatus: FlowOperationStatus.NONE,
      created: template.created,
      updated: template.updated,
      version: {
        ...selectedFlow,
        id: apId(),
        flowId: flowId,
        created: template.created,
        updated: template.updated,
        state: FlowVersionState.LOCKED,
        updatedBy: null,
        agentIds: [],
        connectionIds: [],
        notes: selectedFlow.notes ?? [],
      },
    };
  }, [template, selectedFlowIndex]);

  useEffect(() => {
    setHasCanvasBeenInitialised(false);
    const timer = setTimeout(() => {
      setRenderKey((prev) => prev + 1);
    }, 50);
    return () => clearTimeout(timer);
  }, [selectedFlowIndex]);

  const handleUseTemplate = () => {
    if (isNil(token)) {
      navigate(
        `/sign-in?${FROM_QUERY_PARAM}=${location.pathname}${location.search}`,
      );
      return;
    }
    setIsDialogOpen(true);
  };

  const handleUseWithGuide = () => {
    if (template.blogUrl) {
      const url =
        template.blogUrl.startsWith('http://') ||
        template.blogUrl.startsWith('https://')
          ? template.blogUrl
          : `https://${template.blogUrl}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleShare = () =>
    clipboardUtils.copy({
      value: `${window.location.origin}/templates/${template.id}`,
    });

  const backTo = `/templates${templatesSearchFrom(location.state)}`;
  const hasManyFlows = (template.flows?.length ?? 0) > 1;
  const tagTitles = (template.tags ?? []).map((tag) => tag.title);

  return (
    <div className="absolute inset-0 flex w-full flex-col overflow-hidden">
      <ShellHeaderContent title={t('Templates')} />
      {template.type !== TemplateType.SHARED && (
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-gray-6 px-6 py-3 max-sm:px-4">
          <Button variant="ghost" size="sm" asChild>
            <RouterLink to={backTo}>
              <ArrowLeft className="size-4" />
              {t('Templates')}
            </RouterLink>
          </Button>
          <Button variant="outline" size="sm" onClick={handleShare}>
            <Link className="size-4" />
            {t('Copy link')}
          </Button>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
        <div className="grid w-full grid-cols-1 lg:h-full lg:grid-cols-[minmax(360px,2fr)_3fr]">
          <div className="flex min-w-0 flex-col gap-8 px-6 py-6 max-sm:px-4 lg:overflow-y-auto">
            <div className="flex flex-col gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-gray-12 text-balance">
                {template.name}
              </h1>
              {template.summary && (
                <p className="text-sm text-gray-11 text-pretty">
                  {template.summary}
                </p>
              )}
              <p className="text-xs text-gray-11">
                {[
                  template.author,
                  formatUtils.formatDate(new Date(template.created)),
                  ...tagTitles,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Button
                size="lg"
                className="w-full"
                onClick={handleUseTemplate}
                data-testid="use-template-button"
              >
                {t('Use template')}
              </Button>
              {template.type !== TemplateType.SHARED && template.blogUrl && (
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={handleUseWithGuide}
                >
                  {t('Open setup guide')}
                  <ExternalLink className="size-4" />
                </Button>
              )}
            </div>

            {template.description && (
              <section className="flex flex-col gap-2">
                <h2 className="text-sm font-semibold text-gray-12">
                  {t('What it does')}
                </h2>
                <p className="text-sm leading-relaxed text-gray-11 whitespace-pre-line text-pretty">
                  {template.description}
                </p>
              </section>
            )}

            {template.pieces.length > 0 && (
              <section className="flex flex-col gap-2">
                <h2 className="text-sm font-semibold text-gray-12">
                  {t('Apps used')}
                </h2>
                <ul className="flex flex-col divide-y divide-gray-6 border-y border-gray-6">
                  {template.pieces.map((pieceName: string) => (
                    <PieceCard key={pieceName} pieceName={pieceName} />
                  ))}
                </ul>
              </section>
            )}

            {hasManyFlows && template.flows && (
              <section className="flex flex-col gap-2">
                <h2 className="text-sm font-semibold text-gray-12">
                  {t('{count, plural, =1 {1 flow} other {# flows}} included', {
                    count: template.flows.length,
                  })}
                </h2>
                <div className="flex flex-col gap-2">
                  {template.flows.map((flow, index) => (
                    <FlowCard
                      key={index}
                      flow={flow}
                      isSelected={selectedFlowIndex === index}
                      onClick={() => setSelectedFlowIndex(index)}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>

          <div
            ref={canvasContainerRef}
            aria-label={t('Flow preview')}
            className="relative h-[420px] w-full overflow-hidden border-t border-gray-6 bg-gray-2 [--notch-clearance:initial] lg:h-full lg:border-t-0 lg:border-l"
          >
            {mockFlow && renderKey > 0 ? (
              <div key={renderKey} className="h-full w-full">
                <ReactFlowProvider>
                  <BuilderStateProvider
                    flow={mockFlow}
                    flowVersion={mockFlow.version}
                    readonly={true}
                    hideTestWidget={true}
                    run={null}
                    outputSampleData={{}}
                    inputSampleData={{}}
                  >
                    <FlowCanvas
                      setHasCanvasBeenInitialised={setHasCanvasBeenInitialised}
                    />
                    {canvasContainerRef.current && hasCanvasBeenInitialised && (
                      <CanvasControls
                        canvasHeight={canvasContainerRef.current.clientHeight}
                        canvasWidth={canvasContainerRef.current.clientWidth}
                        hasCanvasBeenInitialised={hasCanvasBeenInitialised}
                        selectedStep={null}
                      />
                    )}
                  </BuilderStateProvider>
                </ReactFlowProvider>
              </div>
            ) : mockFlow ? null : (
              <div className="flex h-full items-center justify-center text-sm text-gray-11">
                {t('No flow preview available')}
              </div>
            )}
          </div>
        </div>
      </div>
      {!isNotAuthenticated && (
        <UseTemplateDialog
          template={template}
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
        />
      )}
    </div>
  );
};

export { TemplateDetailsPage };

function templatesSearchFrom(state: unknown): string {
  if (
    typeof state === 'object' &&
    state !== null &&
    'templatesSearch' in state &&
    typeof state.templatesSearch === 'string'
  ) {
    return state.templatesSearch;
  }
  return '';
}
