import { t } from 'i18next';
import { create } from 'zustand';

import { safeStorage } from '@/lib/safe-storage';

function teams(): ChatTeam[] {
  return [
    {
      id: 'sales',
      label: t('Sales'),
      exploreCategory: 'Sales',
      tasks: [
        t('Research my next prospect'),
        t('Draft a follow-up after my call'),
        t('Summarize my pipeline this week'),
        t('Find warm leads in my CRM'),
      ],
    },
    {
      id: 'marketing',
      label: t('Marketing'),
      exploreCategory: 'Marketing',
      tasks: [
        t("Plan this week's social posts"),
        t('Turn a blog post into a newsletter'),
        t('Summarize campaign results'),
        t('Research what competitors launched'),
      ],
    },
    {
      id: 'support',
      label: t('Support'),
      exploreCategory: 'Customer Service',
      tasks: [
        t("Summarize today's tickets"),
        t('Draft replies to open tickets'),
        t('Find recurring customer issues'),
        t('Write a help article'),
      ],
    },
    {
      id: 'operations',
      label: t('Operations'),
      exploreCategory: 'Operations',
      tasks: [
        t('Plan my week'),
        t('Prep me for my next meeting'),
        t('Track vendor deadlines'),
        t('Clean up a messy spreadsheet'),
      ],
    },
    {
      id: 'engineering',
      label: t('Engineering'),
      exploreCategory: 'Engineering',
      tasks: [
        t('Triage new GitHub issues'),
        t('Write release notes from merged PRs'),
        t("Summarize yesterday's incidents"),
        t('Draft my standup update'),
      ],
    },
    {
      id: 'people',
      label: t('People'),
      exploreCategory: 'HR',
      tasks: [
        t('Screen new applicants'),
        t('Draft an onboarding plan'),
        t('Summarize employee feedback'),
        t('Write a job post'),
      ],
    },
    {
      id: 'finance',
      label: t('Finance'),
      exploreCategory: 'Finance',
      tasks: [
        t('Chase unpaid invoices'),
        t("Categorize this month's expenses"),
        t('Build a KPI summary'),
        t('Reconcile payouts with invoices'),
      ],
    },
  ];
}

function defaultTasks(): string[] {
  return [
    t('Do my research'),
    t('Write my emails'),
    t('Prep me for meetings'),
    t('Plan my week'),
  ];
}

function find(id: string | null): ChatTeam | null {
  return teams().find((team) => team.id === id) ?? null;
}

function readSaved(): SavedTeam {
  const saved = safeStorage.readJson({ area: 'local', key: TEAM_KEY });
  if (isSavedTeam(saved)) return saved;
  return { teamId: null, company: '', onboarded: false };
}

function isSavedTeam(value: unknown): value is SavedTeam {
  return (
    typeof value === 'object' &&
    value !== null &&
    'onboarded' in value &&
    typeof value.onboarded === 'boolean'
  );
}

function save(next: SavedTeam): SavedTeam {
  safeStorage.writeJson({ area: 'local', key: TEAM_KEY, value: next });
  return next;
}

const TEAM_KEY = 'ap-chat-team-setup';

export const useChatTeam = create<ChatTeamState>((set, get) => ({
  ...readSaved(),
  complete: ({ teamId, company }) =>
    set(save({ teamId, company: company.trim(), onboarded: true })),
  skip: () => set(save({ ...pick(get()), onboarded: true })),
  reopen: () => set(save({ ...pick(get()), onboarded: false })),
}));

function pick({ teamId, company, onboarded }: SavedTeam): SavedTeam {
  return { teamId, company, onboarded };
}

export const chatTeamUtils = { teams, defaultTasks, find };

export type ChatTeam = {
  id: string;
  label: string;
  exploreCategory: string;
  tasks: string[];
};

type SavedTeam = {
  teamId: string | null;
  company: string;
  onboarded: boolean;
};

type ChatTeamState = SavedTeam & {
  complete: (answers: { teamId: string; company: string }) => void;
  skip: () => void;
  reopen: () => void;
};
