import '../src';
import { describe, expect, it } from 'vitest';
import type { OutputSchema } from '@activepieces/pieces-framework';
import {
  getCommentActionOutputSchema,
  getCurrentUserActionOutputSchema,
  getLabelActionOutputSchema,
  getProductivityStatsActionOutputSchema,
  getProjectActionOutputSchema,
  getSectionActionOutputSchema,
  getTaskActionOutputSchema,
  listActivityLogActionOutputSchema,
  taskCompletedTriggerOutputSchema,
} from '../src/lib/output-schemas';
import { todoistTaskCompletedTrigger } from '../src/lib/triggers/task-completed-trigger';

type Fields = OutputSchema['fields'];
type SpecTree = { [key: string]: SpecTree | null };

const itemSyncView: SpecTree = {
  user_id: null,
  id: null,
  project_id: null,
  section_id: null,
  parent_id: null,
  added_by_uid: null,
  assigned_by_uid: null,
  responsible_uid: null,
  labels: null,
  deadline: null,
  duration: null,
  is_collapsed: null,
  checked: null,
  is_deleted: null,
  added_at: null,
  completed_at: null,
  completed_by_uid: null,
  updated_at: null,
  due: null,
  priority: null,
  child_order: null,
  order_key: null,
  content: null,
  description: null,
  note_count: null,
  day_order: null,
  completed_count: null,
  postponed_count: null,
  attribution: null,
};

const anyProjectOrderKeyViewResponse: SpecTree = {
  id: null,
  can_assign_tasks: null,
  can_comment: null,
  order_key: null,
  is_collapsed: null,
  color: null,
  icon: null,
  creator_uid: null,
  created_at: null,
  is_archived: null,
  is_deleted: null,
  is_favorite: null,
  is_frozen: null,
  name: null,
  is_shared: null,
  updated_at: null,
  view_style: null,
  default_order_key: null,
  description: null,
  public_key: null,
  access: {
    visibility: null,
    configuration: {
      hide_collaborator_details: null,
      disable_duplication: null,
    },
  },
  role: null,
  parent_id: null,
  inbox_project: null,
  collaborator_role_default: null,
  folder_id: null,
  is_invite_only: null,
  is_link_sharing_enabled: null,
  status: null,
  workspace_id: null,
  is_pending_default_collaborator_invites: null,
  is_project_insights_enabled: null,
};

const sectionOrderKeyView: SpecTree = {
  id: null,
  user_id: null,
  project_id: null,
  added_at: null,
  updated_at: null,
  archived_at: null,
  name: null,
  description: null,
  order_key: null,
  is_collapsed: null,
  is_archived: null,
  is_deleted: null,
};

const labelOrderKeyRestView: SpecTree = {
  id: null,
  name: null,
  color: null,
  order_key: null,
  is_favorite: null,
};

const noteSyncView: SpecTree = {
  id: null,
  posted_uid: null,
  content: null,
  file_attachment: null,
  uids_to_notify: null,
  is_deleted: null,
  posted_at: null,
  reactions: null,
  attribution: null,
};

const userSyncView: SpecTree = {
  id: null,
  email: null,
  full_name: null,
  has_password: null,
  verification_status: null,
  mfa_enabled: null,
  is_premium: null,
  premium_status: null,
  premium_until: null,
  free_trial_expires_at: null,
  has_started_a_trial: null,
  joined_at: null,
  is_deleted: null,
  deleted_at: null,
  business_account_id: null,
  date_format: null,
  time_format: null,
  sort_order: null,
  theme_id: null,
  theme_appearance: null,
  start_day: null,
  weekend_start_day: null,
  next_week: null,
  auto_reminder: null,
  urgent_reminder_device: {
    device_platform: null,
    device_id: null,
    device_name: null,
  },
  status: {
    message: null,
    emoji: null,
    active_until: null,
    effects: {
      pause_notifications: {
        scope: {
          mode: null,
        },
      },
      pause_activity: {
        scope: {
          mode: null,
        },
      },
    },
  },
  start_page: null,
  inbox_project_id: null,
  lang: null,
  tz_info: {
    timezone: null,
    gmt_string: null,
    hours: null,
    minutes: null,
    is_dst: null,
  },
  karma: null,
  karma_trend: null,
  daily_goal: null,
  weekly_goal: null,
  days_off: null,
  is_celebrations_enabled: null,
  completed_count: null,
  completed_today: null,
  share_limit: null,
  features: null,
  feature_identifier: null,
  joinable_workspace: null,
  onboarding_completed: null,
  onboarding_initiated: null,
  onboarding_started: null,
  onboarding_level: null,
  onboarding_persona: null,
  onboarding_role: null,
  onboarding_team_mode: null,
  onboarding_use_cases: null,
  getting_started_guide_projects: {
    project_id: null,
    onboarding_use_case: null,
    completed: null,
    closed: null,
  },
  onboarded_dated_tasks_created: null,
  onboarded_tasks_completed: null,
  onboarded_mobile_accessed: null,
  onboarded_desktop_accessed: null,
  onboarded_desktop_skipped: null,
  is_onboarded: null,
  team_onboarded_project_created: null,
  team_onboarded_teammate_invited: null,
  team_onboarded_template_created: null,
  team_onboarded_toolkit_accessed: null,
  team_onboarded_variant: null,
  team_onboarded_workspace_id: null,
  is_team_onboarded: null,
  activated_user: null,
  has_magic_number: null,
  has_accepted_support_assistant_terms: null,
  capture_sessions_usage: {
    current_count: null,
    limit: null,
    remaining: null,
    reset_date: null,
  },
  image_id: null,
  avatar_big: null,
  avatar_medium: null,
  avatar_s640: null,
  avatar_small: null,
};

const productivityStatsResponse: SpecTree = {
  days_items: {
    date: null,
    items: {
      id: null,
      completed: null,
    },
    total_completed: null,
  },
  week_items: {
    from: null,
    to: null,
    items: {
      id: null,
      completed: null,
    },
    total_completed: null,
  },
  project_colors: null,
  completed_count: null,
  karma: null,
  karma_trend: null,
  karma_graph_data: {
    date: null,
    karma_avg: null,
  },
  karma_last_update: null,
  karma_update_reasons: {
    time: null,
    new_karma: null,
    positive_karma: null,
    negative_karma: null,
    positive_karma_reasons: null,
    negative_karma_reasons: null,
  },
  goals: {
    user: null,
    user_id: null,
    daily_goal: null,
    weekly_goal: null,
    ignore_days: null,
    vacation_mode: null,
    karma_disabled: null,
    current_daily_streak: {
      count: null,
      start: null,
      end: null,
    },
    current_weekly_streak: {
      count: null,
      start: null,
      end: null,
    },
    last_daily_streak: {
      count: null,
      start: null,
      end: null,
    },
    last_weekly_streak: {
      count: null,
      start: null,
      end: null,
    },
    max_daily_streak: {
      count: null,
      start: null,
      end: null,
    },
    max_weekly_streak: {
      count: null,
      start: null,
      end: null,
    },
  },
};

const activityEvents: SpecTree = {
  object_type: null,
  object_id: null,
  event_type: null,
  event_date: null,
  id: null,
  parent_project_id: null,
  parent_item_id: null,
  initiator_id: null,
  extra_data_id: null,
  extra_data: null,
};

function missingFromSchema({ fields, spec, path }: { fields: Fields; spec: SpecTree; path: string }): string[] {
  const missing: string[] = [];
  for (const [key, child] of Object.entries(spec)) {
    const field = fields.find((f) => f.key === key);
    const childPath = path ? `${path}.${key}` : key;
    if (!field) {
      missing.push(childPath);
      continue;
    }
    if (child === null || field.dynamicKey) {
      continue;
    }
    const nested = field.children ?? field.listItems;
    if (!nested) {
      missing.push(`${childPath} (no nested fields)`);
      continue;
    }
    missing.push(...missingFromSchema({ fields: nested, spec: child, path: childPath }));
  }
  return missing;
}

function notInSpec({ fields, spec, allowed }: { fields: Fields; spec: SpecTree; allowed: string[] }): string[] {
  return fields.map((f) => f.key).filter((key) => !(key in spec) && !allowed.includes(key));
}

function missingFromValue({ fields, value, path }: { fields: Fields; value: unknown; path: string }): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return [];
  }
  const missing: string[] = [];
  for (const [key, child] of Object.entries(value)) {
    const field = fields.find((f) => f.key === key);
    const childPath = path ? `${path}.${key}` : key;
    if (!field) {
      missing.push(childPath);
      continue;
    }
    if (field.children) {
      missing.push(...missingFromValue({ fields: field.children, value: child, path: childPath }));
    }
  }
  return missing;
}

function listItemsOf({ fields, key }: { fields: Fields; key: string }): Fields {
  return fields.find((f) => f.key === key)?.listItems ?? [];
}

const cases: [string, Fields, SpecTree, string[]][] = [
  ['task', getTaskActionOutputSchema.fields, itemSyncView, []],
  ['completed task trigger', taskCompletedTriggerOutputSchema.fields, itemSyncView, []],
  ['project', getProjectActionOutputSchema.fields, anyProjectOrderKeyViewResponse, ['child_order', 'default_order', 'public_access']],
  ['section', getSectionActionOutputSchema.fields, sectionOrderKeyView, ['section_order']],
  ['label', getLabelActionOutputSchema.fields, labelOrderKeyRestView, ['order']],
  ['comment', getCommentActionOutputSchema.fields, noteSyncView, ['item_id', 'project_id']],
  ['user', getCurrentUserActionOutputSchema.fields, userSyncView, []],
  ['productivity stats', getProductivityStatsActionOutputSchema.fields, productivityStatsResponse, []],
  [
    'activity event',
    listItemsOf({ fields: listActivityLogActionOutputSchema.fields, key: 'events' }),
    activityEvents,
    [],
  ],
];

describe('PIE-1380 output schemas match the Todoist v1 OpenAPI response schemas', () => {
  it.each(cases)('%s covers every documented key', (_name, fields, spec) => {
    expect(missingFromSchema({ fields, spec, path: '' })).toEqual([]);
  });

  it.each(cases)('%s has no undocumented top-level keys', (_name, fields, spec, allowed) => {
    expect(notInSpec({ fields, spec, allowed })).toEqual([]);
  });

  it('user schema never exposes credential keys', () => {
    const keys = getCurrentUserActionOutputSchema.fields.map((f) => f.key);
    expect(keys).not.toContain('token');
    expect(keys).not.toContain('websocket_url');
    const device = getCurrentUserActionOutputSchema.fields.find((f) => f.key === 'urgent_reminder_device');
    expect(device?.children?.map((f) => f.key)).not.toContain('device_token');
  });

  it('trigger sampleData keys all exist in its schema', () => {
    expect(
      missingFromValue({
        fields: taskCompletedTriggerOutputSchema.fields,
        value: todoistTaskCompletedTrigger.sampleData,
        path: '',
      }),
    ).toEqual([]);
  });
});
