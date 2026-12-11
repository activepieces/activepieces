import { FlowRun, FlowRunStatus, PopulatedFlow } from '@activepieces/shared';
import { t } from 'i18next';
import { useSearchParams } from 'react-router-dom';

import { settingsCatalog } from '@/features/settings-nav';

import { AssistantPageContext, useAssistantContext } from './assistant-context';

export function useRunsAssistantContext() {
  const [params] = useSearchParams();
  const statuses = params.getAll('status');
  const flows = params.getAll('flowId');
  useAssistantContext({
    kind: 'runs',
    label: t('Runs'),
    filters: {
      status: statuses.map(statusLabel).join(', '),
      flow:
        flows.length > 0
          ? t('{count, plural, =1 {1 flow} other {# flows}}', {
              count: flows.length,
            })
          : '',
      after: params.get('createdAfter') ? t('Date range') : '',
    },
  });
}

export function useAutomationsAssistantContext() {
  const [params] = useSearchParams();
  const name = params.get('name') ?? '';
  useAssistantContext({
    kind: 'automations',
    label: t('Automations'),
    filters: { name: name ? t('Named "{name}"', { name }) : '' },
  });
}

function runContext(
  data: { run: FlowRun; flow: PopulatedFlow } | undefined,
): AssistantPageContext | null {
  if (!data) return null;
  const failed = data.run.failedStep?.displayName;
  return {
    kind: 'run',
    id: data.run.id,
    label: t('Run of {flow}', { flow: data.flow.version.displayName }),
    filters: {
      status: failed
        ? t('Failed at {step}', { step: failed })
        : statusLabel(data.run.status),
    },
  };
}

function settingsContext(pathname: string): AssistantPageContext {
  const page = settingsCatalog.pageForPath(pathname);
  return {
    kind: 'settings',
    id: page?.id,
    label: page
      ? t('Settings · {section}', {
          section: settingsCatalog.pageLabel(page.id),
        })
      : t('Settings'),
  };
}

function statusLabel(status: string | undefined): string {
  switch (status) {
    case FlowRunStatus.FAILED:
      return t('Failed');
    case FlowRunStatus.SUCCEEDED:
      return t('Succeeded');
    case FlowRunStatus.RUNNING:
      return t('Running');
    case FlowRunStatus.TIMEOUT:
      return t('Timed out');
    case FlowRunStatus.PAUSED:
      return t('Paused');
    case FlowRunStatus.QUEUED:
      return t('Queued');
    default:
      return (status ?? '').toLowerCase();
  }
}

export const assistantPageContexts = { runContext, settingsContext };
