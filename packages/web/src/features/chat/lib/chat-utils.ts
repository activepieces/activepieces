import {
  AIProviderName,
  isNil,
  isObject,
  spreadIfDefined,
} from '@activepieces/core-utils';
import {
  ActionReceiptEvent,
  BatchProgressData,
  BuildPlanEvent,
  BuildPlanStep,
  AgentHistoryMessage,
  FileProducedEvent,
  ImageGeneratedEvent,
  LAZY_TOOL_NAME,
  ModelChoice,
  ModelOptions,
  PersistedAgentMessage,
  PersistedAgentPart,
  PersistedAgentPartType,
  PersistedAgentRole,
  PersistedToolCallStatus,
} from '@activepieces/shared';
import { t } from 'i18next';

import { formatUtils } from '@/lib/format-utils';

import { adminPageUtils } from './admin-pages';
import {
  AnyToolPart,
  ChatUIMessage,
  EMPTY_QUICK_REPLIES_DATA,
  QuickRepliesData,
  chatPartUtils,
} from './chat-types';
import { platformApiPages } from './platform-api-pages';

function stripPiecePrefix(name: string): string {
  return name.replace(/^@activepieces\/piece-/, '');
}

function humanizePieceName(raw: string): string {
  return formatUtils.convertEnumToHumanReadable(
    stripPiecePrefix(raw).replace(/-/g, '_'),
  );
}

const BROWSER_TOOL_PREFIX = 'browser_';

// i18next-parser reads translationKey('...') like t('...'), so these labels
// get extracted and are translated when they're shown.
const translationKey = (key: string): string => key;

const RUN_ACTION_LABEL = {
  active: translationKey('Running action'),
  done: translationKey('Ran action'),
};

const TOOL_LABELS: Record<string, { active: string; done: string }> = {
  [LAZY_TOOL_NAME]: {
    active: translationKey('Working on it'),
    done: translationKey('Finished a step'),
  },
  ap_execute_action: RUN_ACTION_LABEL,
  ap_run_action: RUN_ACTION_LABEL,
  ap_discover_action_auth: {
    active: translationKey('Checking connections'),
    done: translationKey('Checked connections'),
  },
  ap_show_mcp_reconnect: {
    active: translationKey('Reconnecting integration'),
    done: translationKey('Reconnected integration'),
  },
  ap_list_across_projects: {
    active: translationKey('Listing resources'),
    done: translationKey('Listed resources'),
  },
  ap_research_pieces: {
    active: translationKey('Searching integrations'),
    done: translationKey('Searched integrations'),
  },
  ap_build_flow: {
    active: translationKey('Building automation'),
    done: translationKey('Built automation'),
  },
  ap_run_task: {
    active: translationKey('Working on a task'),
    done: translationKey('Finished a task'),
  },
  ap_deep_research: {
    active: translationKey('Researching'),
    done: translationKey('Researched'),
  },
  ap_create_flow: {
    active: translationKey('Creating automation'),
    done: translationKey('Created automation'),
  },
  ap_validate_step_config: {
    active: translationKey('Validating setup'),
    done: translationKey('Validated setup'),
  },
  ap_validate_flow: {
    active: translationKey('Validating automation'),
    done: translationKey('Validated automation'),
  },
  ap_test_flow: {
    active: translationKey('Testing automation'),
    done: translationKey('Tested automation'),
  },
  ap_add_step: {
    active: translationKey('Adding step'),
    done: translationKey('Added step'),
  },
  ap_update_step: {
    active: translationKey('Updating step'),
    done: translationKey('Updated step'),
  },
  ap_apply_flow_operations: {
    active: translationKey('Editing flow'),
    done: translationKey('Edited flow'),
  },
  ap_update_trigger: {
    active: translationKey('Updating starting event'),
    done: translationKey('Updated starting event'),
  },
  ap_manage_notes: {
    active: translationKey('Adding notes'),
    done: translationKey('Added notes'),
  },
  ap_list_connections: {
    active: translationKey('Checking connections'),
    done: translationKey('Checked connections'),
  },
  ap_get_piece_props: {
    active: translationKey('Loading settings'),
    done: translationKey('Loaded settings'),
  },
  ap_resolve_property_options: {
    active: translationKey('Loading options'),
    done: translationKey('Loaded options'),
  },
  ap_resolve_property_chain: {
    active: translationKey('Loading field options'),
    done: translationKey('Loaded field options'),
  },
  ap_generate_image: {
    active: translationKey('Generating image'),
    done: translationKey('Generated image'),
  },
  ap_run_code: {
    active: translationKey('Writing code'),
    done: translationKey('Ran code'),
  },
  ap_web_search: {
    active: translationKey('Searching the web'),
    done: translationKey('Searched the web'),
  },
  ap_fetch_url: {
    active: translationKey('Reading the page'),
    done: translationKey('Read the page'),
  },
  ap_scrape_url: {
    active: translationKey('Reading the page'),
    done: translationKey('Read the page'),
  },
  browser_request_approval: {
    active: translationKey('Asking for approval'),
    done: translationKey('Asked for approval'),
  },
  browser_navigate: {
    active: translationKey('Opening'),
    done: translationKey('Opened'),
  },
  browser_navigate_back: {
    active: translationKey('Going back'),
    done: translationKey('Went back'),
  },
  browser_snapshot: {
    active: translationKey('Reading the page'),
    done: translationKey('Read the page'),
  },
  browser_take_screenshot: {
    active: translationKey('Taking a screenshot'),
    done: translationKey('Took a screenshot'),
  },
  browser_click: {
    active: translationKey('Clicking'),
    done: translationKey('Clicked'),
  },
  browser_hover: {
    active: translationKey('Hovering over'),
    done: translationKey('Hovered over'),
  },
  browser_type: {
    active: translationKey('Typing into'),
    done: translationKey('Typed into'),
  },
  browser_fill_form: {
    active: translationKey('Filling in the form'),
    done: translationKey('Filled in the form'),
  },
  browser_select_option: {
    active: translationKey('Choosing an option in'),
    done: translationKey('Chose an option in'),
  },
  browser_press_key: {
    active: translationKey('Pressing'),
    done: translationKey('Pressed'),
  },
  browser_wait_for: {
    active: translationKey('Waiting for the page'),
    done: translationKey('Waited for the page'),
  },
  browser_handle_dialog: {
    active: translationKey('Answering a dialog'),
    done: translationKey('Answered a dialog'),
  },
  browser_close: {
    active: translationKey('Closing the browser'),
    done: translationKey('Closed the browser'),
  },
  browser_request_user: {
    active: translationKey('Asking you to take over'),
    done: translationKey('Asked you to take over'),
  },
  ap_explore_data: {
    active: translationKey('Exploring your data'),
    done: translationKey('Explored your data'),
  },
  ap_platform_read: {
    active: translationKey('Reading admin settings'),
    done: translationKey('Read admin settings'),
  },
  ap_platform_guide: {
    active: translationKey('Checking the admin guide'),
    done: translationKey('Checked the admin guide'),
  },
};

function translateLabel(key: string | undefined): string | undefined {
  return key === undefined ? undefined : (t as (key: string) => string)(key);
}

function cleanMcpToolName(raw: string): string {
  const mcpMatch = /^mcp__[^_]+__(.+)$/.exec(raw);
  if (!mcpMatch) return raw;
  return formatUtils.convertEnumToHumanReadable(mcpMatch[1]);
}

function labelForRawToolName(raw: string, variant: 'active' | 'done'): string {
  if (raw.startsWith('mcp__')) {
    return cleanMcpToolName(raw);
  }
  const generated = /^(.+)_[a-z0-9]{6}_mcp$/.exec(raw);
  if (generated) {
    return formatUtils.convertEnumToHumanReadable(
      generated[1].replace(/-/g, '_').replace(/^(.+)_\1(?=_|$)/, '$1'),
    );
  }
  const label = translateLabel(TOOL_LABELS[raw]?.[variant]);
  if (label) return label;
  if (raw.startsWith(BROWSER_TOOL_PREFIX)) {
    return variant === 'active'
      ? t('Using the browser')
      : t('Used the browser');
  }
  if (!raw.startsWith('ap_'))
    return formatUtils.convertEnumToHumanReadable(raw);
  const words = raw.replace(/^ap_/, '').split('_').join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function formatToolName({
  part,
  includeContext = true,
}: {
  part: AnyToolPart;
  includeContext?: boolean;
}): string {
  const input = isObject(part.input) ? part.input : undefined;

  if (input && typeof input.title === 'string' && input.title) {
    return input.title;
  }

  const raw = chatPartUtils.getToolPartName(part);
  const platformStep = platformStepLabel({ part, variant: 'active' });
  if (platformStep) return platformStep;
  const baseName = labelForRawToolName(raw, 'active');

  if (!includeContext) return baseName;
  const context = extractToolContext({ input });
  return context ? `${baseName} — ${context}` : baseName;
}

function extractToolContext({
  input,
}: {
  input: Record<string, unknown> | undefined;
}): string | null {
  if (!input) return null;
  const parts: string[] = [];

  const browserTarget = browserTargetOf({ input });
  if (browserTarget) {
    return browserTarget;
  }
  if (typeof input.pieceName === 'string') {
    parts.push(humanizePieceName(input.pieceName));
  }
  if (typeof input.actionName === 'string' && input.actionName) {
    parts.push(formatUtils.convertEnumToHumanReadable(input.actionName));
  } else if (typeof input.displayName === 'string' && input.displayName) {
    parts.push(input.displayName);
  }
  if (typeof input.triggerName === 'string' && input.triggerName) {
    parts.push(formatUtils.convertEnumToHumanReadable(input.triggerName));
  }
  if (typeof input.flowId === 'string' && parts.length === 0) {
    parts.push(input.flowId.slice(0, 8));
  }
  if (typeof input.query === 'string' && parts.length === 0) {
    parts.push(
      `"${input.query.slice(0, 30)}${input.query.length > 30 ? '…' : ''}"`,
    );
  }
  if (
    isObject(input.settings) &&
    typeof input.settings.pieceName === 'string' &&
    parts.length === 0
  ) {
    parts.push(humanizePieceName(input.settings.pieceName));
  }

  return parts.length > 0 ? parts.join(' ') : null;
}

function browserTargetOf({
  input,
}: {
  input: Record<string, unknown>;
}): string | null {
  if (typeof input.url === 'string') {
    const parsed = URL.canParse(input.url) ? new URL(input.url) : null;
    return parsed?.hostname ?? null;
  }
  if (typeof input.element === 'string' && input.element) {
    return input.element.slice(0, 60);
  }
  if (typeof input.key === 'string' && input.key) {
    return input.key;
  }
  return null;
}

function historyMsgToParts(msg: AgentHistoryMessage): ChatUIMessage['parts'] {
  const parts: ChatUIMessage['parts'] = [];
  if (msg.thoughts) {
    parts.push({ type: 'reasoning', text: msg.thoughts });
  }
  if (msg.content) {
    parts.push({ type: 'text', text: msg.content });
  }
  if (msg.toolCalls) {
    for (const tc of msg.toolCalls) {
      if (tc.status === 'completed') {
        parts.push({
          type: 'dynamic-tool',
          toolCallId: tc.toolCallId,
          toolName: tc.title,
          title: tc.title,
          state: 'output-available',
          input: tc.input ?? {},
          output: tc.output,
        });
      } else {
        parts.push({
          type: 'dynamic-tool',
          toolCallId: tc.toolCallId,
          toolName: tc.title,
          title: tc.title,
          state: 'output-error',
          input: tc.input ?? {},
          errorText:
            typeof tc.output === 'string' ? tc.output : 'Tool call failed',
        });
      }
    }
  }
  return parts;
}

function isPersistedFormat(data: unknown[]): data is PersistedAgentMessage[] {
  if (data.length === 0) return false;
  const first = data[0] as Record<string, unknown>;
  return Array.isArray(first.parts) && !('content' in first);
}

function persistedPartToUIPart(
  part: PersistedAgentPart,
  idx: number,
): ChatUIMessage['parts'][number] {
  switch (part.type) {
    case PersistedAgentPartType.TEXT:
      return { type: 'text', text: part.text };
    case PersistedAgentPartType.REASONING:
      return { type: 'reasoning', text: part.text };
    case PersistedAgentPartType.THINKING_STATUS:
      return {
        type: 'dynamic-tool',
        toolCallId: `thinking-status-${idx}`,
        toolName: 'ap_update_thinking_status',
        title: 'ap_update_thinking_status',
        state: 'output-available' as const,
        input: { status: part.text },
        output: JSON.stringify({ success: true }),
      };
    case PersistedAgentPartType.TOOL_CALL: {
      const toolTitle = part.title ?? part.toolName;
      if (part.status === PersistedToolCallStatus.COMPLETED) {
        return {
          type: 'dynamic-tool',
          toolCallId: part.toolCallId,
          toolName: part.toolName,
          title: toolTitle,
          state: 'output-available',
          input: part.input,
          output:
            typeof part.output === 'string'
              ? part.output
              : JSON.stringify(part.output),
        };
      }
      return {
        type: 'dynamic-tool',
        toolCallId: part.toolCallId,
        toolName: part.toolName,
        title: toolTitle,
        state: 'output-error',
        input: part.input,
        errorText: part.errorText ?? 'Tool call failed',
      };
    }
    case PersistedAgentPartType.SOURCE_URL:
      return {
        type: 'source-url',
        sourceId: part.sourceId,
        url: part.url,
        title: part.title,
      };
    case PersistedAgentPartType.SOURCE_DOCUMENT:
      return {
        type: 'source-document',
        sourceId: part.sourceId,
        mediaType: part.mediaType,
        title: part.title,
        filename: part.filename,
      };
    case PersistedAgentPartType.BUILD_PLAN:
      return {
        type: 'dynamic-tool',
        toolCallId: `build-plan-${part.buildId}-${idx}`,
        toolName: 'ap_set_build_plan',
        title: 'ap_set_build_plan',
        state: 'output-available',
        input:
          typeof part.data['phase'] === 'string'
            ? { phase: part.data['phase'] }
            : {},
        output: JSON.stringify({ ok: true, buildId: part.buildId }),
      };
    case PersistedAgentPartType.BATCH_PROGRESS:
    case PersistedAgentPartType.ACTION_RECEIPT:
    case PersistedAgentPartType.IMAGE:
    case PersistedAgentPartType.FILE:
      return { type: 'text', text: '' } as ChatUIMessage['parts'][number];
    default: {
      const _exhaustive: never = part;
      throw new Error(
        `Unknown persisted part type: ${JSON.stringify(_exhaustive)}`,
      );
    }
  }
}

function mapPersistedToUIMessages(
  data: PersistedAgentMessage[],
): ChatUIMessage[] {
  return data.map((msg, idx) => ({
    id: `hist-${idx}`,
    role: msg.role,
    parts: msg.parts.map((p, i) =>
      p.type === PersistedAgentPartType.FILE &&
      msg.role === PersistedAgentRole.USER
        ? {
            type: 'file' as const,
            mediaType: p.mediaType,
            url: p.url,
            filename: p.fileName,
          }
        : persistedPartToUIPart(p, i),
    ),
    ...(msg.thinkingDurationMs !== undefined && {
      thinkingDurationMs: msg.thinkingDurationMs,
    }),
    ...(msg.toolDurationMs !== undefined && {
      toolDurationMs: msg.toolDurationMs,
    }),
    ...(msg.feedback !== undefined && { feedback: msg.feedback }),
  }));
}

function mapHistoryToUIMessages(
  data: PersistedAgentMessage[] | AgentHistoryMessage[],
): ChatUIMessage[] {
  if (data.length === 0) return [];
  if (isPersistedFormat(data)) {
    return mapPersistedToUIMessages(data);
  }

  const legacyData = data as AgentHistoryMessage[];
  const result: ChatUIMessage[] = [];
  for (let i = 0; i < legacyData.length; i++) {
    const msg = legacyData[i];
    const parts = historyMsgToParts(msg);
    const lastResult = result[result.length - 1];
    if (msg.role === 'assistant' && lastResult?.role === 'assistant') {
      lastResult.parts.push(...parts);
    } else {
      result.push({ id: `hist-${i}`, role: msg.role, parts });
    }
  }
  return result;
}

function extractQuickRepliesFromHistory(
  messages: ChatUIMessage[],
): QuickRepliesData {
  const lastMessage = messages[messages.length - 1];
  if (!lastMessage || lastMessage.role !== 'assistant') {
    return EMPTY_QUICK_REPLIES_DATA;
  }

  for (let i = lastMessage.parts.length - 1; i >= 0; i--) {
    const p = lastMessage.parts[i];
    if (
      chatPartUtils.isAnyToolPart(p) &&
      chatPartUtils.getToolPartName(p) === 'ap_show_quick_replies'
    ) {
      return chatPartUtils.readQuickRepliesInput(p.input);
    }
  }
  return EMPTY_QUICK_REPLIES_DATA;
}

function formatToolActiveTitle({ part }: { part: AnyToolPart }): string {
  const input = isObject(part.input) ? part.input : undefined;
  if (input && typeof input.activeTitle === 'string' && input.activeTitle) {
    return input.activeTitle;
  }
  const raw = chatPartUtils.getToolPartName(part);
  return (
    platformStepLabel({ part, variant: 'active' }) ??
    labelForRawToolName(raw, 'active')
  );
}

function formatToolDoneTitle({ part }: { part: AnyToolPart }): string {
  const input = isObject(part.input) ? part.input : undefined;
  if (input && typeof input.doneTitle === 'string' && input.doneTitle) {
    return input.doneTitle;
  }
  const raw = chatPartUtils.getToolPartName(part);
  return (
    platformStepLabel({ part, variant: 'done' }) ??
    labelForRawToolName(raw, 'done')
  );
}

function platformStepLabel({
  part,
  variant,
}: {
  part: AnyToolPart;
  variant: 'active' | 'done';
}): string | null {
  const raw = chatPartUtils.getToolPartName(part);
  const input = isObject(part.input) ? part.input : {};
  const active = variant === 'active';
  if (raw === 'ap_platform_read') {
    const route = platformApiPages.of(input.path);
    const page = route === null ? undefined : adminPageUtils.match(route)?.name;
    if (page === undefined) return null;
    return active
      ? t('Checking the {page} page', { page })
      : t('Checked the {page} page', { page });
  }
  if (raw === 'ap_platform_guide') {
    const page =
      typeof input.page === 'string'
        ? adminPageUtils.byDoc(input.page)?.name
        : undefined;
    if (page === undefined) return null;
    return active
      ? t('Checking the {page} guide', { page })
      : t('Checked the {page} guide', { page });
  }
  return null;
}

function extractReceiptsFromHistory(
  data: PersistedAgentMessage[] | AgentHistoryMessage[],
): Record<string, ActionReceiptEvent> {
  const receipts: Record<string, ActionReceiptEvent> = {};
  if (data.length === 0 || !isPersistedFormat(data)) return receipts;
  for (const msg of data) {
    for (const part of msg.parts) {
      if (part.type === PersistedAgentPartType.ACTION_RECEIPT) {
        const { type: _, output, ...rest } = part;
        receipts[part.toolCallId] = { ...rest, output: output ?? null };
      }
    }
  }
  return receipts;
}

function extractBatchProgressFromHistory(
  data: PersistedAgentMessage[] | AgentHistoryMessage[],
): Record<string, BatchProgressData> {
  const batches: Record<string, BatchProgressData> = {};
  if (data.length === 0 || !isPersistedFormat(data)) return batches;
  for (const msg of data) {
    for (const part of msg.parts) {
      if (
        part.type === PersistedAgentPartType.BATCH_PROGRESS &&
        part.toolCallId &&
        part.data['done'] !== true
      ) {
        batches[part.toolCallId] = part.data as BatchProgressData;
      }
    }
  }
  return batches;
}

function extractImagesFromHistory(
  data: PersistedAgentMessage[] | AgentHistoryMessage[],
): Record<string, ImageGeneratedEvent> {
  const images: Record<string, ImageGeneratedEvent> = {};
  if (data.length === 0 || !isPersistedFormat(data)) return images;
  for (const msg of data) {
    for (const part of msg.parts) {
      if (part.type === PersistedAgentPartType.IMAGE) {
        const { type: _type, ...rest } = part;
        images[part.toolCallId] = rest;
      }
    }
  }
  return images;
}

function unusedObjectUrls({
  tracked,
  keep,
}: {
  tracked: Set<string>;
  keep: ChatUIMessage['parts'];
}): string[] {
  const kept = new Set(
    keep.flatMap((part) => (part.type === 'file' ? [part.url] : [])),
  );
  return [...tracked].filter((url) => !kept.has(url));
}

function extractFilesFromHistory(
  data: PersistedAgentMessage[] | AgentHistoryMessage[],
): Record<string, FileProducedEvent[]> {
  const files: Record<string, FileProducedEvent[]> = {};
  if (data.length === 0 || !isPersistedFormat(data)) return files;
  for (const msg of data) {
    if (msg.role === PersistedAgentRole.USER) continue;
    for (const part of msg.parts) {
      if (part.type === PersistedAgentPartType.FILE) {
        const { type: _type, ...rest } = part;
        const existing = files[part.toolCallId] ?? [];
        existing.push(rest);
        files[part.toolCallId] = existing;
      }
    }
  }
  return files;
}

function extractBuildsFromHistory(
  data: PersistedAgentMessage[] | AgentHistoryMessage[],
): Record<string, BuildPlanEvent> {
  const builds: Record<string, BuildPlanEvent> = {};
  if (data.length === 0) return builds;

  if (isPersistedFormat(data)) {
    for (const msg of data) {
      for (const part of msg.parts) {
        if (part.type !== PersistedAgentPartType.BUILD_PLAN) continue;
        const event = toBuildPlanEvent({
          buildId: part.buildId,
          data: part.data,
        });
        if (event && shouldReplaceBuild(builds[event.buildId], event)) {
          builds[event.buildId] = event;
        }
      }
    }
    return builds;
  }

  for (const msg of data) {
    if (msg.role !== 'assistant' || !msg.toolCalls) continue;
    for (const tc of msg.toolCalls) {
      if (
        tc.title !== 'ap_set_build_plan' ||
        tc.status !== 'completed' ||
        !tc.input
      ) {
        continue;
      }
      const buildId = extractBuildIdFromToolOutput(tc.output);
      if (!buildId) continue;
      const event = toBuildPlanEvent({ buildId, data: tc.input });
      if (event && shouldReplaceBuild(builds[buildId], event)) {
        builds[buildId] = event;
      }
    }
  }
  return builds;
}

const BUILD_PLAN_PHASES: BuildPlanEvent['phase'][] = [
  'detecting',
  'building',
  'testing',
  'done',
  'failed',
];
const BUILD_PLAN_STEP_STATUSES: BuildPlanStep['status'][] = [
  'pending',
  'in_progress',
  'done',
  'failed',
];

function parsePhase(value: unknown): BuildPlanEvent['phase'] | null {
  return BUILD_PLAN_PHASES.find((phase) => phase === value) ?? null;
}

function buildPlanPhaseRank(phase: BuildPlanEvent['phase']): number {
  const idx = BUILD_PLAN_PHASES.indexOf(phase);
  return idx === -1 ? 0 : idx;
}

// A single build emits many plan updates (detecting → building → done), and the
// persisted history can replay them out of order, so we keep the most advanced
// phase rather than the last one seen.
function shouldReplaceBuild(
  existing: BuildPlanEvent | undefined,
  candidate: BuildPlanEvent,
): boolean {
  if (!existing) return true;
  return (
    buildPlanPhaseRank(candidate.phase) >= buildPlanPhaseRank(existing.phase)
  );
}

function extractBuildIdFromToolOutput(
  output: string | undefined,
): string | null {
  if (!output) return null;
  try {
    const parsed: unknown = JSON.parse(output);
    if (isObject(parsed) && typeof parsed['buildId'] === 'string') {
      return parsed['buildId'];
    }
  } catch {
    return null;
  }
  return null;
}

function parseSteps(value: unknown): BuildPlanStep[] | null {
  if (!Array.isArray(value)) return null;
  const steps: BuildPlanStep[] = [];
  for (const item of value) {
    if (!isObject(item)) return null;
    const { id, label, status, error, flowName, flowId } = item;
    const validStatus = BUILD_PLAN_STEP_STATUSES.find((s) => s === status);
    if (typeof id !== 'string' || typeof label !== 'string' || !validStatus) {
      return null;
    }
    const trimmedError = typeof error === 'string' ? error.trim() : '';
    steps.push({
      id,
      label,
      status: validStatus,
      ...spreadIfDefined('error', trimmedError || undefined),
      ...spreadIfDefined(
        'flowName',
        typeof flowName === 'string' ? flowName : undefined,
      ),
      ...spreadIfDefined(
        'flowId',
        typeof flowId === 'string' ? flowId : undefined,
      ),
    });
  }
  return steps;
}

function toBuildPlanEvent({
  buildId,
  data,
}: {
  buildId: string;
  data: Record<string, unknown>;
}): BuildPlanEvent | null {
  const phase = parsePhase(data['phase']);
  const steps = parseSteps(data['steps']);
  if (!phase || !steps) return null;
  return {
    buildId,
    phase,
    steps,
    flowName:
      typeof data['flowName'] === 'string' ? data['flowName'] : undefined,
    tagline: typeof data['tagline'] === 'string' ? data['tagline'] : undefined,
    flowId: typeof data['flowId'] === 'string' ? data['flowId'] : undefined,
    projectId:
      typeof data['projectId'] === 'string' ? data['projectId'] : undefined,
    updatedAt: typeof data['updatedAt'] === 'string' ? data['updatedAt'] : '',
  };
}

function sanitizeTitle(title: string): string {
  return title.replace(/[*_`~#]/g, '').trim();
}

function displayTitle(title: string | null | undefined): string {
  const clean = isNil(title) ? '' : sanitizeTitle(title);
  return clean.length > 0 ? clean : t('New chat');
}

function reopensSameConversation({
  current,
  next,
}: {
  current: string | null;
  next: string;
}): boolean {
  return current === next;
}

function choiceOf({
  pick,
  options,
}: {
  pick: ChatModelPick | null;
  options: ModelOptions;
}): ModelChoice | null {
  if (isNil(pick)) {
    return null;
  }
  if (!isNil(pick.modelTierId)) {
    return { type: 'tier', tierId: pick.modelTierId };
  }
  if (isNil(pick.modelName)) {
    return null;
  }
  if (isNil(pick.providerConfigId)) {
    return legacyChoiceOf({ modelName: pick.modelName, options });
  }
  const provider =
    pick.providerConfigId === options.credits?.providerConfigId
      ? AIProviderName.ACTIVEPIECES
      : options.keys.find(
          (key) => key.providerConfigId === pick.providerConfigId,
        )?.provider ?? AIProviderName.CUSTOM;
  return {
    type: 'model',
    provider,
    providerConfigId: pick.providerConfigId,
    modelId: pick.modelName,
  };
}

function legacyChoiceOf({
  modelName,
  options,
}: {
  modelName: string;
  options: ModelOptions;
}): ModelChoice | null {
  const credits = options.credits;
  if (!isNil(credits) && credits.tiers.some((tier) => tier.id === modelName)) {
    return {
      type: 'model',
      provider: AIProviderName.ACTIVEPIECES,
      providerConfigId: credits.providerConfigId,
      modelId: modelName,
    };
  }
  const key = options.keys.find((candidate) =>
    candidate.models.some((model) => model.id === modelName),
  );
  return isNil(key)
    ? null
    : {
        type: 'model',
        provider: key.provider,
        providerConfigId: key.providerConfigId,
        modelId: modelName,
      };
}

function pickOf({ choice }: { choice: ModelChoice }): ChatModelPick {
  return choice.type === 'tier'
    ? { modelTierId: choice.tierId, providerConfigId: null, modelName: null }
    : {
        modelTierId: null,
        providerConfigId: choice.providerConfigId,
        modelName: choice.modelId,
      };
}

export const chatUtils = {
  choiceOf,
  pickOf,
  reopensSameConversation,
  sanitizeTitle,
  displayTitle,
  formatToolLabel: ({ part }: { part: AnyToolPart }) =>
    formatToolName({ part }),
  formatToolActionName: formatToolActiveTitle,
  formatToolDoneTitle,
  mapHistoryToUIMessages,
  extractQuickRepliesFromHistory,
  extractReceiptsFromHistory,
  extractBatchProgressFromHistory,
  extractImagesFromHistory,
  extractFilesFromHistory,
  unusedObjectUrls,
  extractBuildsFromHistory,
};

export type ChatModelPick = {
  modelTierId: string | null;
  providerConfigId: string | null;
  modelName: string | null;
};
