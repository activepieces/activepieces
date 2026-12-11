import { assistantClientActions } from './assistant-client-actions';

function isAssistantTool(name: string): boolean {
  return CARD_TOOL_NAMES.has(name) || assistantClientActions.isClientTool(name);
}

const CARD_TOOLS = {
  plan: 'ap_assistant_plan',
  change: 'ap_assistant_change',
  refusal: 'ap_assistant_refusal',
  receipt: 'ap_assistant_receipt',
  progress: 'ap_assistant_progress',
  results: 'ap_assistant_results',
  story: 'ap_assistant_story',
} as const;

const CARD_TOOL_NAMES = new Set<string>(Object.values(CARD_TOOLS));

export const assistantTools = { isAssistantTool, CARD_TOOLS };
