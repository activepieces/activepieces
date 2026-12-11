import { create } from 'zustand';

function update(task: AssistantTask): void {
  useAssistantTasksStore.setState((state) => ({
    tasks: { ...state.tasks, [task.id]: task },
  }));
}

function end(id: string): void {
  useAssistantTasksStore.setState((state) => {
    if (!(id in state.tasks)) return state;
    const { [id]: _ended, ...rest } = state.tasks;
    return { tasks: rest };
  });
}

export function useAssistantTasks(): AssistantTask[] {
  const tasks = useAssistantTasksStore((s) => s.tasks);
  return Object.values(tasks);
}

const useAssistantTasksStore = create<{ tasks: Record<string, AssistantTask> }>(
  () => ({ tasks: {} }),
);

export const assistantTasks = { update, end };

export type AssistantTask = {
  id: string;
  label: string;
  done: number;
  total: number;
};
