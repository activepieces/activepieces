import { useRunsAssistantContext } from '@/features/assistant/assistant-page-contexts';
import { RunsTable } from '@/features/flow-runs';

const RunsPage = () => {
  useRunsAssistantContext();
  return <RunsTable />;
};

export { RunsPage };
