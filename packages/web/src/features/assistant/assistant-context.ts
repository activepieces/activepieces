import { t } from 'i18next';
import { useEffect, useState } from 'react';
import { create } from 'zustand';

import { useAssistantPanel } from './assistant-panel-store';

export function useAssistantContext(context: AssistantPageContext | null) {
  const [stable, setStable] = useState(context);
  const key = context ? keyOf(context) : null;
  if (key !== (stable ? keyOf(stable) : null)) setStable(context);
  useEffect(() => {
    if (!stable) return;
    const token = Symbol(stable.kind);
    useAssistantContextStore.setState((state) => ({
      entries: [...state.entries, { token, context: stable }],
    }));
    return () => {
      useAssistantContextStore.setState((state) => ({
        entries: state.entries.filter((entry) => entry.token !== token),
      }));
    };
  }, [stable]);
}

export function useCurrentAssistantContext(): AssistantPageContext | null {
  const entries = useAssistantContextStore((s) => s.entries);
  const dismissed = useAssistantContextStore((s) => s.dismissedKey);
  const focused = useAssistantContextStore((s) => s.focused);
  return focused ?? shownContext({ entries, dismissed });
}

function shownContext({
  entries,
  dismissed,
}: {
  entries: ContextEntry[];
  dismissed: string | null;
}): AssistantPageContext | null {
  const context = entries[entries.length - 1]?.context ?? null;
  if (!context || keyOf(context) === dismissed) return null;
  return context;
}

function current(): AssistantPageContext | null {
  const { entries, dismissedKey, focused } =
    useAssistantContextStore.getState();
  return focused ?? shownContext({ entries, dismissed: dismissedKey });
}

function focus(context: AssistantPageContext | null): void {
  useAssistantContextStore.setState({ focused: context });
}

function dismiss(): void {
  const { entries, focused } = useAssistantContextStore.getState();
  if (focused) {
    useAssistantContextStore.setState({ focused: null });
    return;
  }
  const context = entries[entries.length - 1]?.context;
  if (context)
    useAssistantContextStore.setState({ dismissedKey: keyOf(context) });
}

function takeOutgoing(): AssistantOutgoingContext {
  const outgoing = {
    mode: useAssistantPanel.getState().mode,
    page: current(),
    mentions: useAssistantContextStore.getState().pendingMentions,
  };
  useAssistantContextStore.setState({ pendingMentions: [], focused: null });
  return outgoing;
}

function addMention(mention: AssistantMention): void {
  useAssistantContextStore.setState((state) => ({
    pendingMentions: [
      ...state.pendingMentions.filter((item) => item.id !== mention.id),
      mention,
    ],
  }));
}

function encodeMentions(text: string): string {
  return useAssistantContextStore
    .getState()
    .pendingMentions.reduce(
      (result, mention) =>
        result
          .split(`@${mention.label}`)
          .join(`@[${mention.label}](${mention.kind}:${mention.id})`),
      text,
    );
}

function parseMentions(text: string): MentionSegment[] {
  const segments: MentionSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(MENTION_PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ text: text.slice(last, index) });
    segments.push({
      text: match[1],
      mention: { label: match[1], kind: match[2], id: match[3] },
    });
    last = index + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last) });
  return segments;
}

function chipParts(context: AssistantPageContext): string[] {
  const filters = Object.values(context.filters ?? {}).filter(
    (value) => value.length > 0,
  );
  const selected = context.selection?.ids.length ?? 0;
  return [
    context.label,
    ...filters,
    ...(selected > 0 ? [t('{count} selected', { count: selected })] : []),
  ];
}

function keyOf(context: AssistantPageContext): string {
  return JSON.stringify([
    context.kind,
    context.id ?? null,
    context.label,
    context.selection?.ids ?? [],
    context.filters ?? {},
  ]);
}

const useAssistantContextStore = create<{
  entries: ContextEntry[];
  dismissedKey: string | null;
  pendingMentions: AssistantMention[];
  focused: AssistantPageContext | null;
}>(() => ({
  entries: [],
  dismissedKey: null,
  pendingMentions: [],
  focused: null,
}));

export const assistantContextUtils = {
  current,
  focus,
  dismiss,
  takeOutgoing,
  addMention,
  encodeMentions,
  parseMentions,
  chipParts,
};

const MENTION_PATTERN = /@\[([^\]]+)\]\(([a-z]+):([^)]+)\)/g;

type ContextEntry = { token: symbol; context: AssistantPageContext };

export type AssistantContextKind =
  | 'home'
  | 'automations'
  | 'flow'
  | 'runs'
  | 'run'
  | 'tables'
  | 'table'
  | 'connections'
  | 'connection'
  | 'settings'
  | 'agent'
  | 'chat'
  | 'page';

export type AssistantPageContext = {
  kind: AssistantContextKind;
  id?: string;
  label: string;
  selection?: { ids: string[]; noun?: string };
  filters?: Record<string, string>;
};

export type AssistantMention = {
  kind: AssistantMentionKind;
  id: string;
  label: string;
};

export type AssistantMentionKind =
  | 'flow'
  | 'table'
  | 'run'
  | 'connection'
  | 'person'
  | 'folder'
  | 'setting'
  | 'chat';

export type MentionSegment = {
  text: string;
  mention?: { label: string; kind: string; id: string };
};

export type AssistantOutgoingContext = {
  mode: 'ask' | 'do';
  page: AssistantPageContext | null;
  mentions: AssistantMention[];
};
