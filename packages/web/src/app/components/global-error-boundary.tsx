import { t } from 'i18next';
import { AlertTriangle, Check, Copy, RefreshCcw } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useRouteError } from 'react-router-dom';

import { SystemScreen } from '@/components/custom/centered-screen';
import { Button } from '@/components/ui/button';
import { errorReporting } from '@/lib/error-reporting';

function buildDiagnosticsText(
  error: unknown,
  componentStack?: string | null,
): string {
  const err =
    error instanceof Error
      ? error
      : new Error(String(error ?? 'Unknown error'));
  return [
    `Message: ${err.message}`,
    `URL: ${window.location.origin}${window.location.pathname}`,
    `User Agent: ${navigator.userAgent}`,
    `Time: ${new Date().toISOString()}`,
    '',
    `Stack:`,
    err.stack ?? '(no stack)',
    '',
    `Component Stack:`,
    componentStack ?? '(no component stack)',
  ].join('\n');
}

function writeToClipboard(text: string): Promise<void> {
  return (
    navigator.clipboard?.writeText(text) ??
    Promise.reject(new Error('clipboard unavailable'))
  );
}

const ErrorFallbackContent = ({
  error,
  componentStack,
}: {
  error: unknown;
  componentStack?: string | null;
}) => {
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const copyResetTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isChunkError = errorReporting.isChunkLoadError(error);
  const diagnostics = buildDiagnosticsText(error, componentStack);

  useEffect(() => () => clearTimeout(copyResetTimer.current), []);

  const flashCopyState = (state: CopyState) => {
    clearTimeout(copyResetTimer.current);
    setCopyState(state);
    copyResetTimer.current = setTimeout(() => setCopyState('idle'), 3000);
  };

  const detailsLabel =
    copyState === 'copied'
      ? t('Copied')
      : copyState === 'failed'
      ? t('Failed to copy to clipboard')
      : t('Technical details');

  return (
    <SystemScreen
      icon={isChunkError ? RefreshCcw : AlertTriangle}
      title={
        isChunkError
          ? t('A new version is available')
          : t("This page couldn't load")
      }
      description={
        isChunkError
          ? t('The app was updated. Reload to get the latest version.')
          : t(
              'An unexpected error stopped this page. Your data is safe. Reload to try again.',
            )
      }
      actions={
        <>
          <Button size="lg" onClick={() => window.location.reload()}>
            {t('Reload page')}
          </Button>
          <Button size="lg" variant="outline" asChild>
            <a href="/">{t('Go to home')}</a>
          </Button>
        </>
      }
    >
      <div className="mt-8 flex w-full flex-col gap-2 border-t border-gray-6 pt-4">
        <div className="flex items-center justify-between">
          <span className="text-xs text-gray-11" aria-live="polite">
            {detailsLabel}
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={t('Copy technical details')}
            className="text-gray-11"
            onClick={() => {
              writeToClipboard(diagnostics)
                .then(() => flashCopyState('copied'))
                .catch(() => flashCopyState('failed'));
            }}
          >
            {copyState === 'copied' ? (
              <Check className="size-4" />
            ) : (
              <Copy className="size-4" />
            )}
          </Button>
        </div>
        <pre className="max-h-40 overflow-auto rounded-lg bg-gray-2 p-3 font-mono text-xs leading-5 text-gray-11 whitespace-pre-wrap break-words select-all">
          {diagnostics}
        </pre>
      </div>
    </SystemScreen>
  );
};

export const GlobalErrorBoundary = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const [componentStack, setComponentStack] = useState<string | null>(null);
  return (
    <ErrorBoundary
      onError={(error, info) => {
        setComponentStack(info.componentStack ?? null);
        errorReporting.report({
          error,
          componentStack: info.componentStack,
          source: 'react-error-boundary',
        });
      }}
      fallbackRender={({ error }) => (
        <ErrorFallbackContent error={error} componentStack={componentStack} />
      )}
    >
      {children}
    </ErrorBoundary>
  );
};

export const RouteErrorBoundary = () => {
  const error = useRouteError();
  useEffect(() => {
    errorReporting.report({ error, source: 'route-error' });
  }, [error]);
  return <ErrorFallbackContent error={error} />;
};

type CopyState = 'idle' | 'copied' | 'failed';
