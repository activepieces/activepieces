import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { rushAuth } from './auth';
import { rushApiCall } from './common';

const HARNESSES = [
  { label: 'Claude Code', value: 'claude' },
  { label: 'Codex', value: 'codex' },
  { label: 'OpenCode', value: 'opencode' },
];

type SavedAgent = { id: string; name: string; harness?: string };

export const agentDropdown = Property.Dropdown({
  auth: rushAuth,
  displayName: 'Agent',
  description:
    'What runs the task: Claude Code, Codex or OpenCode, or one of your saved agents, which brings its own model, instructions, skills and connections.',
  required: true,
  refreshers: [],
  defaultValue: 'claude',
  options: async ({ auth }) => {
    if (!auth) {
      return {
        disabled: true,
        options: [],
        placeholder: 'Connect your Rush account first',
      };
    }
    const saved: SavedAgent[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const body = await rushApiCall<{
        agents: SavedAgent[];
        next_cursor?: string;
      }>({
        auth: auth.props,
        method: HttpMethod.GET,
        path: '/agents',
        queryParams: cursor ? { cursor } : undefined,
      });
      saved.push(...body.agents);
      cursor = body.next_cursor;
      if (!cursor) break;
    }
    return {
      disabled: false,
      options: [
        ...HARNESSES,
        ...saved.map((agent) => ({
          label: agent.harness
            ? `${agent.name} (saved agent, ${agent.harness})`
            : `${agent.name} (saved agent)`,
          value: agent.id,
        })),
      ],
    };
  },
});

export const sessionIdProp = Property.ShortText({
  displayName: 'Session ID',
  description:
    'The execution_id that Start Session or Run Task and Wait returned.',
  required: true,
});
