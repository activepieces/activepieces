import { describe, expect, it } from 'vitest';

import { assistantTools } from '@/features/assistant/assistant-tools';

describe('assistant tools', () => {
  it('knows card and client tools, and nothing else', () => {
    expect(assistantTools.isAssistantTool('ap_assistant_change')).toBe(true);
    expect(assistantTools.isAssistantTool('ap_ui_navigate')).toBe(true);
    expect(assistantTools.isClientTool('ap_assistant_change')).toBe(false);
    expect(assistantTools.isAssistantTool('ap_list_flows')).toBe(false);
  });
});
