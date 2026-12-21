import { OutputSchema } from '@activepieces/pieces-framework';

const taskFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Task ID' },
  { key: 'content', label: 'Content' },
  { key: 'description', label: 'Description' },
  { key: 'project_id', label: 'Project ID' },
  { key: 'section_id', label: 'Section ID' },
  { key: 'parent_id', label: 'Parent Task ID' },
  { key: 'labels', label: 'Labels' },
  { key: 'priority', label: 'Priority', format: 'number' },
  {
    key: 'due',
    label: 'Due',
    children: [
      { key: 'date', label: 'Date', description: 'YYYY-MM-DD, or a full datetime for timed tasks' },
      { key: 'string', label: 'Human-Readable Date' },
      { key: 'is_recurring', label: 'Is Recurring', format: 'boolean' },
      { key: 'timezone', label: 'Timezone' },
      { key: 'lang', label: 'Language' },
    ],
  },
  {
    key: 'deadline',
    label: 'Deadline',
    children: [
      { key: 'date', label: 'Date', format: 'date' },
      { key: 'lang', label: 'Language' },
    ],
  },
  {
    key: 'duration',
    label: 'Duration',
    children: [
      { key: 'amount', label: 'Amount', format: 'number' },
      { key: 'unit', label: 'Unit' },
    ],
  },
  { key: 'child_order', label: 'Child Order', format: 'number' },
  { key: 'day_order', label: 'Day Order', format: 'number' },
  { key: 'note_count', label: 'Comment Count', format: 'number' },
  { key: 'is_collapsed', label: 'Is Collapsed', format: 'boolean' },
  { key: 'checked', label: 'Completed', format: 'boolean' },
  { key: 'is_deleted', label: 'Is Deleted', format: 'boolean' },
  { key: 'added_at', label: 'Added At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
  { key: 'completed_at', label: 'Completed At', format: 'datetime' },
  { key: 'added_by_uid', label: 'Added By User ID' },
  { key: 'completed_by_uid', label: 'Completed By User ID' },
  { key: 'responsible_uid', label: 'Assigned To User ID' },
  { key: 'assigned_by_uid', label: 'Assigned By User ID' },
  { key: 'user_id', label: 'Owner User ID' },
  { key: 'order_key', label: 'Order Key' },
  { key: 'completed_count', label: 'Completed Count', format: 'number' },
  { key: 'postponed_count', label: 'Postponed Count', format: 'number' },
  { key: 'attribution', label: 'Attribution', dynamicKey: true },
];

export const createTaskActionOutputSchema: OutputSchema = { fields: taskFields };
export const getTaskActionOutputSchema: OutputSchema = { fields: taskFields };
export const findTaskActionOutputSchema: OutputSchema = { fields: taskFields };
export const updateTaskActionOutputSchema: OutputSchema = { fields: taskFields };
export const moveTaskActionOutputSchema: OutputSchema = { fields: taskFields };
export const quickAddTaskActionOutputSchema: OutputSchema = { fields: taskFields };

export const filterTasksActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'tasks',
      label: 'Tasks',
      value: 'tasks',
      labelKey: 'content',
      listItems: taskFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const listCompletedTasksActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'tasks',
      label: 'Tasks',
      value: 'tasks',
      labelKey: 'content',
      listItems: taskFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const listCompletedTasksByDueDateActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'tasks',
      label: 'Tasks',
      value: 'tasks',
      labelKey: 'content',
      listItems: taskFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const listActivityLogActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'events',
      label: 'Events',
      value: 'events',
      labelKey: 'event_type',
      listItems: [
        { key: 'id', label: 'Event ID' },
        { key: 'event_type', label: 'Event Type' },
        { key: 'event_date', label: 'Event Date', format: 'datetime' },
        { key: 'object_type', label: 'Object Type' },
        { key: 'object_id', label: 'Object ID' },
        { key: 'parent_project_id', label: 'Parent Project ID' },
        { key: 'parent_item_id', label: 'Parent Task ID' },
        { key: 'initiator_id', label: 'Initiator User ID' },
        { key: 'extra_data', label: 'Extra Data' },
        { key: 'extra_data_id', label: 'Extra Data ID' },
      ],
    },
    { key: 'count', label: 'Count', format: 'number' },
    { key: 'has_more', label: 'Has More', format: 'boolean' },
  ],
};

const projectFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Project ID' },
  { key: 'name', label: 'Name' },
  { key: 'description', label: 'Description' },
  { key: 'color', label: 'Color' },
  { key: 'parent_id', label: 'Parent Project ID' },
  { key: 'view_style', label: 'View Style' },
  { key: 'inbox_project', label: 'Is Inbox', format: 'boolean' },
  { key: 'is_favorite', label: 'Is Favorite', format: 'boolean' },
  { key: 'is_archived', label: 'Is Archived', format: 'boolean' },
  { key: 'is_shared', label: 'Is Shared', format: 'boolean' },
  { key: 'creator_uid', label: 'Creator User ID' },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
  { key: 'order_key', label: 'Order Key' },
  { key: 'default_order_key', label: 'Default Order Key' },
  { key: 'is_collapsed', label: 'Is Collapsed', format: 'boolean' },
  { key: 'is_deleted', label: 'Is Deleted', format: 'boolean' },
  { key: 'is_frozen', label: 'Is Frozen', format: 'boolean' },
  { key: 'can_assign_tasks', label: 'Can Assign Tasks', format: 'boolean' },
  { key: 'can_comment', label: 'Can Comment', format: 'boolean' },
  { key: 'icon', label: 'Icon' },
  { key: 'status', label: 'Status' },
  { key: 'collaborator_role_default', label: 'Default Collaborator Role' },
  { key: 'is_invite_only', label: 'Is Invite Only', format: 'boolean' },
  { key: 'is_link_sharing_enabled', label: 'Is Link Sharing Enabled', format: 'boolean' },
  {
    key: 'is_pending_default_collaborator_invites',
    label: 'Has Pending Default Collaborator Invites',
    format: 'boolean',
  },
  { key: 'is_project_insights_enabled', label: 'Is Project Insights Enabled', format: 'boolean' },
  { key: 'public_key', label: 'Public Key' },
  { key: 'role', label: 'Role' },
  { key: 'workspace_id', label: 'Workspace ID' },
  { key: 'folder_id', label: 'Folder ID' },
  {
    key: 'access',
    label: 'Access',
    children: [
      { key: 'visibility', label: 'Visibility' },
      {
        key: 'configuration',
        label: 'Configuration',
        children: [
          { key: 'hide_collaborator_details', label: 'Hide Collaborator Details', format: 'boolean' },
          { key: 'disable_duplication', label: 'Disable Duplication', format: 'boolean' },
        ],
      },
    ],
  },
];

export const createProjectActionOutputSchema: OutputSchema = { fields: projectFields };
export const getProjectActionOutputSchema: OutputSchema = { fields: projectFields };
export const updateProjectActionOutputSchema: OutputSchema = { fields: projectFields };

export const listProjectsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'projects',
      label: 'Projects',
      value: 'projects',
      labelKey: 'name',
      listItems: projectFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const searchProjectsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'projects',
      label: 'Projects',
      value: 'projects',
      labelKey: 'name',
      listItems: projectFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const listArchivedProjectsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'projects',
      label: 'Projects',
      value: 'projects',
      labelKey: 'name',
      listItems: projectFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

const sectionFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Section ID' },
  { key: 'name', label: 'Name' },
  { key: 'description', label: 'Description' },
  { key: 'project_id', label: 'Project ID' },
  { key: 'section_order', label: 'Order', format: 'number' },
  { key: 'is_archived', label: 'Is Archived', format: 'boolean' },
  { key: 'is_deleted', label: 'Is Deleted', format: 'boolean' },
  { key: 'added_at', label: 'Added At', format: 'datetime' },
  { key: 'updated_at', label: 'Updated At', format: 'datetime' },
  { key: 'archived_at', label: 'Archived At', format: 'datetime' },
  { key: 'is_collapsed', label: 'Is Collapsed', format: 'boolean' },
  { key: 'user_id', label: 'Owner User ID' },
  { key: 'order_key', label: 'Order Key' },
];

export const createSectionActionOutputSchema: OutputSchema = { fields: sectionFields };
export const getSectionActionOutputSchema: OutputSchema = { fields: sectionFields };
export const updateSectionActionOutputSchema: OutputSchema = { fields: sectionFields };

export const listSectionsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'sections',
      label: 'Sections',
      value: 'sections',
      labelKey: 'name',
      listItems: sectionFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const searchSectionsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'sections',
      label: 'Sections',
      value: 'sections',
      labelKey: 'name',
      listItems: sectionFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const listArchivedSectionsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'sections',
      label: 'Sections',
      value: 'sections',
      labelKey: 'name',
      listItems: sectionFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

const labelFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Label ID' },
  { key: 'name', label: 'Name' },
  { key: 'color', label: 'Color' },
  { key: 'order', label: 'Order', format: 'number' },
  { key: 'is_favorite', label: 'Is Favorite', format: 'boolean' },
  { key: 'order_key', label: 'Order Key' },
];

export const createLabelActionOutputSchema: OutputSchema = { fields: labelFields };
export const getLabelActionOutputSchema: OutputSchema = { fields: labelFields };
export const updateLabelActionOutputSchema: OutputSchema = { fields: labelFields };

export const listLabelsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'labels',
      label: 'Labels',
      value: 'labels',
      labelKey: 'name',
      listItems: labelFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const searchLabelsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'labels',
      label: 'Labels',
      value: 'labels',
      labelKey: 'name',
      listItems: labelFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const listSharedLabelsActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'shared_labels', label: 'Shared Labels', value: 'shared_labels' },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

const commentFields: OutputSchema['fields'] = [
  { key: 'id', label: 'Comment ID' },
  { key: 'content', label: 'Content' },
  { key: 'item_id', label: 'Task ID' },
  { key: 'project_id', label: 'Project ID' },
  { key: 'posted_uid', label: 'Posted By User ID' },
  { key: 'posted_at', label: 'Posted At', format: 'datetime' },
  { key: 'is_deleted', label: 'Is Deleted', format: 'boolean' },
  { key: 'file_attachment', label: 'File Attachment' },
  { key: 'uids_to_notify', label: 'User IDs To Notify' },
  { key: 'reactions', label: 'Reactions', dynamicKey: true },
  { key: 'attribution', label: 'Attribution', dynamicKey: true },
];

export const createTaskCommentActionOutputSchema: OutputSchema = { fields: commentFields };
export const createProjectCommentActionOutputSchema: OutputSchema = { fields: commentFields };
export const getCommentActionOutputSchema: OutputSchema = { fields: commentFields };

export const listCommentsActionOutputSchema: OutputSchema = {
  fields: [
    {
      key: 'comments',
      label: 'Comments',
      value: 'comments',
      labelKey: 'content',
      listItems: commentFields,
    },
    { key: 'count', label: 'Count', format: 'number' },
  ],
};

export const getCurrentUserActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'id', label: 'User ID' },
    { key: 'email', label: 'Email', format: 'email' },
    { key: 'full_name', label: 'Full Name' },
    { key: 'lang', label: 'Language' },
    { key: 'inbox_project_id', label: 'Inbox Project ID' },
    { key: 'karma', label: 'Karma', format: 'number' },
    { key: 'karma_trend', label: 'Karma Trend' },
    { key: 'is_premium', label: 'Is Premium', format: 'boolean' },
    { key: 'premium_status', label: 'Premium Status' },
    { key: 'mfa_enabled', label: 'MFA Enabled', format: 'boolean' },
    { key: 'daily_goal', label: 'Daily Goal', format: 'number' },
    { key: 'weekly_goal', label: 'Weekly Goal', format: 'number' },
    { key: 'completed_count', label: 'Total Completed Count', format: 'number' },
    { key: 'completed_today', label: 'Completed Today', format: 'number' },
    { key: 'joined_at', label: 'Joined At', format: 'datetime' },
    {
      key: 'tz_info',
      label: 'Timezone',
      children: [
        { key: 'timezone', label: 'Timezone Name' },
        { key: 'gmt_string', label: 'GMT Offset' },
        { key: 'hours', label: 'Offset Hours', format: 'number' },
        { key: 'minutes', label: 'Offset Minutes', format: 'number' },
        { key: 'is_dst', label: 'Is DST', format: 'number' },
      ],
    },
    { key: 'avatar_big', label: 'Avatar (Big)', format: 'url' },
    { key: 'avatar_medium', label: 'Avatar (Medium)', format: 'url' },
    { key: 'avatar_s640', label: 'Avatar (640px)', format: 'url' },
    { key: 'avatar_small', label: 'Avatar (Small)', format: 'url' },
    { key: 'image_id', label: 'Image ID' },
    { key: 'auto_reminder', label: 'Auto Reminder (Minutes)', format: 'number' },
    { key: 'business_account_id', label: 'Business Account ID' },
    { key: 'date_format', label: 'Date Format', format: 'number' },
    { key: 'time_format', label: 'Time Format', format: 'number' },
    { key: 'days_off', label: 'Days Off' },
    { key: 'feature_identifier', label: 'Feature Identifier' },
    { key: 'features', label: 'Features', dynamicKey: true },
    { key: 'has_password', label: 'Has Password', format: 'boolean' },
    { key: 'is_deleted', label: 'Is Deleted', format: 'boolean' },
    { key: 'next_week', label: 'Next Week Day', format: 'number' },
    { key: 'premium_until', label: 'Premium Until', format: 'datetime' },
    { key: 'start_day', label: 'Start Day', format: 'number' },
    { key: 'start_page', label: 'Start Page' },
    { key: 'theme_id', label: 'Theme ID' },
    { key: 'verification_status', label: 'Verification Status' },
    { key: 'weekend_start_day', label: 'Weekend Start Day', format: 'number' },
    { key: 'free_trial_expires_at', label: 'Free Trial Expires At', format: 'datetime' },
    { key: 'has_started_a_trial', label: 'Has Started A Trial', format: 'boolean' },
    { key: 'deleted_at', label: 'Deleted At', format: 'datetime' },
    { key: 'sort_order', label: 'Sort Order', format: 'number' },
    { key: 'theme_appearance', label: 'Theme Appearance' },
    {
      key: 'status',
      label: 'Status',
      children: [
        { key: 'message', label: 'Message' },
        { key: 'emoji', label: 'Emoji' },
        { key: 'active_until', label: 'Active Until', format: 'datetime' },
        { key: 'effects', label: 'Effects', dynamicKey: true },
      ],
    },
    { key: 'share_limit', label: 'Share Limit', format: 'number' },
    { key: 'is_celebrations_enabled', label: 'Celebrations Enabled', format: 'boolean' },
    {
      key: 'capture_sessions_usage',
      label: 'Capture Sessions Usage',
      children: [
        { key: 'current_count', label: 'Current Count', format: 'number' },
        { key: 'limit', label: 'Limit', format: 'number' },
        { key: 'remaining', label: 'Remaining', format: 'number' },
        { key: 'reset_date', label: 'Reset Date' },
      ],
    },
    { key: 'joinable_workspace', label: 'Joinable Workspace' },
    {
      key: 'urgent_reminder_device',
      label: 'Urgent Reminder Device',
      children: [
        { key: 'device_platform', label: 'Device Platform' },
        { key: 'device_id', label: 'Device ID' },
        { key: 'device_name', label: 'Device Name' },
      ],
    },
    {
      key: 'getting_started_guide_projects',
      label: 'Getting Started Guide Projects',
      labelKey: 'project_id',
      listItems: [
        { key: 'project_id', label: 'Project ID' },
        { key: 'onboarding_use_case', label: 'Use Case' },
        { key: 'completed', label: 'Completed', format: 'boolean' },
        { key: 'closed', label: 'Closed', format: 'boolean' },
      ],
    },
    { key: 'onboarding_completed', label: 'Onboarding Completed', format: 'boolean' },
    { key: 'onboarding_initiated', label: 'Onboarding Initiated', format: 'boolean' },
    { key: 'onboarding_started', label: 'Onboarding Started', format: 'boolean' },
    { key: 'onboarding_level', label: 'Onboarding Level' },
    { key: 'onboarding_persona', label: 'Onboarding Persona' },
    { key: 'onboarding_role', label: 'Onboarding Role' },
    { key: 'onboarding_team_mode', label: 'Onboarding Team Mode', format: 'boolean' },
    { key: 'onboarding_use_cases', label: 'Onboarding Use Cases' },
    { key: 'onboarded_dated_tasks_created', label: 'Onboarded Dated Tasks Created', format: 'boolean' },
    { key: 'onboarded_tasks_completed', label: 'Onboarded Tasks Completed', format: 'boolean' },
    { key: 'onboarded_mobile_accessed', label: 'Onboarded Mobile Accessed', format: 'boolean' },
    { key: 'onboarded_desktop_accessed', label: 'Onboarded Desktop Accessed', format: 'boolean' },
    { key: 'onboarded_desktop_skipped', label: 'Onboarded Desktop Skipped', format: 'boolean' },
    { key: 'is_onboarded', label: 'Is Onboarded', format: 'boolean' },
    { key: 'team_onboarded_project_created', label: 'Team Onboarded Project Created', format: 'boolean' },
    { key: 'team_onboarded_teammate_invited', label: 'Team Onboarded Teammate Invited', format: 'boolean' },
    { key: 'team_onboarded_template_created', label: 'Team Onboarded Template Created', format: 'boolean' },
    { key: 'team_onboarded_toolkit_accessed', label: 'Team Onboarded Toolkit Accessed', format: 'boolean' },
    { key: 'team_onboarded_variant', label: 'Team Onboarded Variant' },
    { key: 'team_onboarded_workspace_id', label: 'Team Onboarded Workspace ID' },
    { key: 'is_team_onboarded', label: 'Is Team Onboarded', format: 'boolean' },
    { key: 'activated_user', label: 'Activated User', format: 'boolean' },
    { key: 'has_magic_number', label: 'Has Magic Number', format: 'boolean' },
    { key: 'has_accepted_support_assistant_terms', label: 'Accepted Support Assistant Terms', format: 'boolean' },
  ],
};

export const getProductivityStatsActionOutputSchema: OutputSchema = {
  fields: [
    { key: 'completed_count', label: 'Total Completed Count', format: 'number' },
    { key: 'karma', label: 'Karma', format: 'number' },
    { key: 'karma_trend', label: 'Karma Trend' },
    { key: 'karma_last_update', label: 'Karma Last Update', format: 'number' },
    {
      key: 'goals',
      label: 'Goals',
      children: [
        { key: 'daily_goal', label: 'Daily Goal', format: 'number' },
        { key: 'weekly_goal', label: 'Weekly Goal', format: 'number' },
        {
          key: 'current_daily_streak',
          label: 'Current Daily Streak',
          children: [
            { key: 'count', label: 'Count', format: 'number' },
            { key: 'start', label: 'Start', format: 'date' },
            { key: 'end', label: 'End', format: 'date' },
          ],
        },
        {
          key: 'current_weekly_streak',
          label: 'Current Weekly Streak',
          children: [
            { key: 'count', label: 'Count', format: 'number' },
            { key: 'start', label: 'Start', format: 'date' },
            { key: 'end', label: 'End', format: 'date' },
          ],
        },
        {
          key: 'last_daily_streak',
          label: 'Last Daily Streak',
          children: [
            { key: 'count', label: 'Count', format: 'number' },
            { key: 'start', label: 'Start', format: 'date' },
            { key: 'end', label: 'End', format: 'date' },
          ],
        },
        {
          key: 'last_weekly_streak',
          label: 'Last Weekly Streak',
          children: [
            { key: 'count', label: 'Count', format: 'number' },
            { key: 'start', label: 'Start', format: 'date' },
            { key: 'end', label: 'End', format: 'date' },
          ],
        },
        {
          key: 'max_daily_streak',
          label: 'Max Daily Streak',
          children: [
            { key: 'count', label: 'Count', format: 'number' },
            { key: 'start', label: 'Start', format: 'date' },
            { key: 'end', label: 'End', format: 'date' },
          ],
        },
        {
          key: 'max_weekly_streak',
          label: 'Max Weekly Streak',
          children: [
            { key: 'count', label: 'Count', format: 'number' },
            { key: 'start', label: 'Start', format: 'date' },
            { key: 'end', label: 'End', format: 'date' },
          ],
        },
        { key: 'ignore_days', label: 'Ignored Days' },
        { key: 'vacation_mode', label: 'Vacation Mode', format: 'number' },
        { key: 'karma_disabled', label: 'Karma Disabled', format: 'number' },
        { key: 'user', label: 'User' },
        { key: 'user_id', label: 'User ID' },
      ],
    },
    {
      key: 'days_items',
      label: 'Daily Breakdown',
      labelKey: 'date',
      listItems: [
        { key: 'date', label: 'Date', format: 'date' },
        { key: 'total_completed', label: 'Total Completed', format: 'number' },
        {
          key: 'items',
          label: 'Completed By Project',
          labelKey: 'id',
          listItems: [
            { key: 'id', label: 'Project ID' },
            { key: 'completed', label: 'Completed', format: 'number' },
          ],
        },
      ],
    },
    {
      key: 'week_items',
      label: 'Weekly Breakdown',
      labelKey: 'from',
      listItems: [
        { key: 'from', label: 'From', format: 'date' },
        { key: 'to', label: 'To', format: 'date' },
        { key: 'total_completed', label: 'Total Completed', format: 'number' },
        {
          key: 'items',
          label: 'Completed By Project',
          labelKey: 'id',
          listItems: [
            { key: 'id', label: 'Project ID' },
            { key: 'completed', label: 'Completed', format: 'number' },
          ],
        },
      ],
    },
    {
      key: 'karma_graph_data',
      label: 'Karma Graph',
      labelKey: 'date',
      listItems: [
        { key: 'date', label: 'Date' },
        { key: 'karma_avg', label: 'Karma Average', format: 'number' },
      ],
    },
    { key: 'project_colors', label: 'Project Colors', dynamicKey: true },
    {
      key: 'karma_update_reasons',
      label: 'Karma Update Reasons',
      labelKey: 'time',
      listItems: [
        { key: 'time', label: 'Time', format: 'datetime' },
        { key: 'new_karma', label: 'New Karma', format: 'number' },
        { key: 'positive_karma', label: 'Positive Karma', format: 'number' },
        { key: 'negative_karma', label: 'Negative Karma', format: 'number' },
        { key: 'positive_karma_reasons', label: 'Positive Karma Reasons' },
        { key: 'negative_karma_reasons', label: 'Negative Karma Reasons' },
      ],
    },
  ],
};

export const taskCompletedTriggerOutputSchema: OutputSchema = { fields: taskFields };
