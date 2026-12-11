import { t } from 'i18next';

import { ChatStatusIcon } from '@/app/routes/chat-with-ai/components/chat-ui/chat-status';
import { ChatStatus } from '@/lib/statuses';

import { useAssistantTasks } from '@/features/assistant/assistant-tasks';

export function AssistantTaskChip() {
  const tasks = useAssistantTasks();
  const task = tasks[0];
  if (!task) return null;
  return (
    <span
      role="status"
      className="flex h-6 max-w-40 shrink-0 items-center gap-1.5 rounded-md bg-gray-3 px-2 text-xs text-gray-12"
    >
      <ChatStatusIcon status={ChatStatus.WORKING} className="size-3" />
      <span className="truncate">
        {t('{done} of {total}', { done: task.done, total: task.total })}
      </span>
    </span>
  );
}
