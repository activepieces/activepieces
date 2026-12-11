import { RunsTable } from '@/features/flow-runs';
import { useRunsAssistantContext } from '@/features/assistant/assistant-page-contexts';

const RunsPage = () => {
  useRunsAssistantContext();
  return <RunsTable />;
};

export { RunsPage };
