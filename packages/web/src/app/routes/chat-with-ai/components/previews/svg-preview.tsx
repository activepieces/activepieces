import { t } from 'i18next';
import { Image } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { CodeBlockCode } from '@/components/prompt-kit/code-block';
import { useTheme } from '@/components/providers/theme-provider';

import { ArtifactCard, artifactActions, ArtifactWell } from './artifact-card';
import { previewUtils } from './preview-utils';

function wrapSvg(svg: string, background: string): string {
  return `<!doctype html><html><head><style>html,body{margin:0;height:100%;background:${background}}body{display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}svg{max-width:100%;max-height:100%;height:auto}</style></head><body>${svg}</body></html>`;
}

const STREAMING_REDRAW_MS = 400;

function useThrottledValue<T>(value: T, delayMs: number): T {
  const [shown, setShown] = useState(value);
  const lastShownAt = useRef(0);

  useEffect(() => {
    if (delayMs === 0) return;
    const wait = Math.max(0, lastShownAt.current + delayMs - Date.now());
    const timer = setTimeout(() => {
      lastShownAt.current = Date.now();
      setShown(value);
    }, wait);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return delayMs === 0 ? value : shown;
}

function SvgFrame({
  svg,
  streaming,
  className,
}: {
  svg: string;
  streaming: boolean;
  className: string;
}) {
  const { resolvedTheme } = useTheme();
  const background = resolvedTheme === 'dark' ? '#e4e4e7' : '#fff';
  const shownSvg = useThrottledValue(svg, streaming ? STREAMING_REDRAW_MS : 0);
  const doc = useMemo(
    () => wrapSvg(shownSvg, background),
    [shownSvg, background],
  );
  return (
    <iframe
      title={t('SVG preview')}
      sandbox=""
      srcDoc={doc}
      className={className}
    />
  );
}

export function SvgPreview({
  svg,
  label,
  fileName = 'image',
  streaming = false,
}: {
  svg: string;
  label?: string;
  fileName?: string;
  streaming?: boolean;
}) {
  const valid = useMemo(
    () => !streaming && previewUtils.isRenderableSvg(svg),
    [svg, streaming],
  );
  const renderable = valid || streaming;
  const code = (
    <ArtifactWell>
      <CodeBlockCode
        code={svg}
        language="xml"
        className="max-h-60 overflow-y-auto text-[13px] [&_pre]:break-words [&_pre]:whitespace-pre-wrap"
      />
    </ArtifactWell>
  );

  return (
    <ArtifactCard
      icon={Image}
      title={label ?? t('Image')}
      meta={t('SVG')}
      actions={[
        artifactActions.copy(svg),
        artifactActions.download({
          fileName,
          text: svg,
          mimeType: 'image/svg+xml',
          extension: 'svg',
        }),
      ]}
      renderExpanded={
        renderable
          ? () => (
              <SvgFrame
                svg={svg}
                streaming={streaming}
                className="h-full w-full border-0"
              />
            )
          : undefined
      }
      views={
        renderable
          ? {
              preview: (
                <ArtifactWell>
                  <SvgFrame
                    svg={svg}
                    streaming={streaming}
                    className="block h-60 w-full"
                  />
                </ArtifactWell>
              ),
              code,
            }
          : undefined
      }
    >
      {!renderable && (
        <>
          <p className="text-sm text-gray-11">
            {t("This image's code has an error.")}
          </p>
          {code}
        </>
      )}
    </ArtifactCard>
  );
}
