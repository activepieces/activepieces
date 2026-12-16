import { api } from '@/lib/api';

export const toolSourcesApi = {
  list({ projectId }: { projectId: string }) {
    return api.get<AgentToolSourceOptions>('/v1/ai-tools/sources', {
      projectId,
    });
  },
};

export type ToolSourceOption = { value: string; label: string };

export type AgentToolSourceOptions = {
  search: ToolSourceOption[];
  images: ToolSourceOption[];
  scrape: ToolSourceOption[];
};
