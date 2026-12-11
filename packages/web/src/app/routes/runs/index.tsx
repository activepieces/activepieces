import { useRunsAssistantContext } from '@/features/assistant/assistant-page-contexts';
import { RunsTable } from '@/features/flow-runs';

import { ReconnectAndRetry } from './reconnect-and-retry';

const RunsPage = () => {
  useRunsAssistantContext();
  return (
    <RunsTable
      notice={({ runs, retry }) => (
        <ReconnectAndRetry runs={runs} onRetry={retry} />
      )}
    />
  );
};

export { RunsPage };
