import { QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { useTranslation } from 'react-i18next';

import { ApErrorDialog } from '@/components/custom/ap-error-dialog/ap-error-dialog';
import { EmbeddingProvider } from '@/components/providers/embed-provider';
import TelemetryProvider from '@/components/providers/telemetry-provider';
import { ThemeProvider } from '@/components/providers/theme-provider';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AssistantPanelViewProvider } from '@/features/assistant/assistant-panel';
import { RefreshAnalyticsProvider } from '@/features/platform-admin';

import { AssistantPanelView } from './components/assistant/assistant-panel-view';
import { EmbeddingAnalyticsLoader } from './components/embedding-analytics-loader';
import { EmbeddingFontLoader } from './components/embedding-font-loader';
import { GlobalErrorBoundary } from './components/global-error-boundary';
import { InitialDataGuard } from './components/initial-data-guard';
import { ApRouter } from './guards';
import { queryClient } from './query-client';

export function App() {
  const { i18n } = useTranslation();
  return (
    <GlobalErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <RefreshAnalyticsProvider>
          <EmbeddingProvider>
            <InitialDataGuard>
              <EmbeddingFontLoader>
                <EmbeddingAnalyticsLoader />
                <TelemetryProvider>
                  <TooltipProvider>
                    <ThemeProvider storageKey="vite-ui-theme">
                      <AssistantPanelViewProvider view={AssistantPanelView}>
                        <React.Fragment key={i18n.language}>
                          <ApRouter />
                          <ApErrorDialog />
                        </React.Fragment>
                      </AssistantPanelViewProvider>
                    </ThemeProvider>
                  </TooltipProvider>
                </TelemetryProvider>
              </EmbeddingFontLoader>
            </InitialDataGuard>
          </EmbeddingProvider>
        </RefreshAnalyticsProvider>
      </QueryClientProvider>
    </GlobalErrorBoundary>
  );
}
