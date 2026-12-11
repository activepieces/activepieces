function isAssistantTool(name: string): boolean {
  return CARD_TOOL_NAMES.has(name) || CLIENT_TOOL_NAMES.has(name);
}

function isClientTool(name: string): boolean {
  return CLIENT_TOOL_NAMES.has(name);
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

const CLIENT_TOOLS = {
  navigate: 'ap_ui_navigate',
  setFilter: 'ap_ui_set_filter',
  highlight: 'ap_ui_highlight',
  openSetting: 'ap_ui_open_setting',
  openDialog: 'ap_ui_open_dialog',
} as const;

const CARD_TOOL_NAMES = new Set<string>(Object.values(CARD_TOOLS));
const CLIENT_TOOL_NAMES = new Set<string>(Object.values(CLIENT_TOOLS));

export const assistantTools = {
  isAssistantTool,
  isClientTool,
  CARD_TOOLS,
  CLIENT_TOOLS,
};
