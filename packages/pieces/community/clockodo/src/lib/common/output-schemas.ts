import { OutputSchema, OutputSchemaField } from '@activepieces/pieces-framework';

const pagingField: OutputSchemaField = {
  key: 'pagination',
  label: 'Pagination',
  children: [
    { key: 'items_per_page', label: 'Items Per Page', format: 'number' },
    { key: 'current_page', label: 'Current Page', format: 'number' },
    { key: 'count_pages', label: 'Page Count', format: 'number' },
    { key: 'count_items', label: 'Item Count', format: 'number' },
  ],
};

const customerFields: OutputSchemaField[] = [
  { key: 'id', label: 'Customer ID', format: 'number' },
  { key: 'name', label: 'Name' },
  { key: 'number', label: 'Number' },
  { key: 'active', label: 'Active', format: 'boolean' },
  { key: 'billable_default', label: 'Billable by Default', format: 'boolean' },
  { key: 'note', label: 'Note' },
  { key: 'color', label: 'Color (1-9)', format: 'number' },
  { key: 'bill_service_id', label: 'Bill Service ID', description: 'ID of the customer in the connected billing service, if any.' },
  { key: 'service_assignments', label: 'Service Assignments', description: 'Services assigned to the customer and their settings.' },
  { key: 'test_data', label: 'Test Data', format: 'boolean', description: 'Whether the record is Clockodo sample data.' },
];

const projectFields: OutputSchemaField[] = [
  { key: 'id', label: 'Project ID', format: 'number' },
  { key: 'customers_id', label: 'Customer ID', format: 'number' },
  { key: 'name', label: 'Name' },
  { key: 'number', label: 'Number' },
  { key: 'active', label: 'Active', format: 'boolean' },
  { key: 'billable_default', label: 'Billable by Default', format: 'boolean' },
  { key: 'note', label: 'Note' },
  {
    key: 'budget',
    label: 'Budget',
    children: [
      { key: 'amount', label: 'Amount', format: 'number' },
      { key: 'monetary', label: 'Monetary (false = hours)', format: 'boolean' },
      { key: 'hard', label: 'Hard Budget', format: 'boolean' },
      { key: 'from_subprojects', label: 'From Subprojects', format: 'boolean' },
      { key: 'interval', label: 'Interval', description: 'Period the budget applies to, if it repeats.' },
      { key: 'notification_thresholds', label: 'Notification Thresholds', description: 'Budget usage levels (percent) that send a notification.' },
    ],
  },
  { key: 'completed', label: 'Completed', format: 'boolean' },
  { key: 'billed_completely', label: 'Billed Completely', format: 'boolean', description: 'Usually empty; Clockodo returns it only for some accounts.' },
  { key: 'completed_at', label: 'Completed At', format: 'datetime' },
  { key: 'start_date', label: 'Start Date', format: 'date' },
  { key: 'deadline', label: 'Deadline', format: 'date' },
  { key: 'count_subprojects', label: 'Subproject Count', format: 'number' },
  { key: 'revenue_factor', label: 'Revenue Factor', format: 'number' },
  { key: 'automatic_completion', label: 'Automatic Completion', format: 'boolean', description: 'Whether Clockodo completes the project automatically.' },
  { key: 'bill_service_id', label: 'Bill Service ID', description: 'ID of the project in the connected billing service, if any.' },
  { key: 'billed_money', label: 'Billed Money', format: 'number', description: 'Amount already billed, if Clockodo returns it.' },
  { key: 'service_assignments', label: 'Service Assignments', description: 'Services assigned to the project and their settings.' },
  { key: 'test_data', label: 'Test Data', format: 'boolean', description: 'Whether the record is Clockodo sample data.' },
];

const serviceFields: OutputSchemaField[] = [
  { key: 'id', label: 'Service ID', format: 'number' },
  { key: 'name', label: 'Name' },
  { key: 'number', label: 'Number' },
  { key: 'active', label: 'Active', format: 'boolean' },
  { key: 'note', label: 'Note' },
  { key: 'bill_service_id', label: 'Bill Service ID', description: 'ID of the service in the connected billing service, if any.' },
];

const lumpSumServiceFields: OutputSchemaField[] = [
  { key: 'id', label: 'Lump-Sum Service ID', format: 'number' },
  { key: 'name', label: 'Name' },
  { key: 'number', label: 'Number' },
  { key: 'active', label: 'Active', format: 'boolean' },
  { key: 'price', label: 'Price', format: 'number' },
  { key: 'unit', label: 'Unit' },
  { key: 'note', label: 'Note' },
];

const subprojectFields: OutputSchemaField[] = [
  { key: 'id', label: 'Subproject ID', format: 'number' },
  { key: 'projects_id', label: 'Project ID', format: 'number' },
  { key: 'name', label: 'Name' },
  { key: 'number', label: 'Number' },
  { key: 'active', label: 'Active', format: 'boolean' },
  { key: 'completed', label: 'Completed', format: 'boolean' },
  { key: 'automatic_completion', label: 'Automatic Completion', format: 'boolean', description: 'Whether Clockodo completes the subproject automatically.' },
  { key: 'bill_service_id', label: 'Bill Service ID', description: 'ID of the subproject in the connected billing service, if any.' },
  { key: 'billable_default', label: 'Billable by Default', format: 'boolean' },
  { key: 'billed', label: 'Billed', format: 'boolean', description: 'Whether the subproject is marked billed.' },
  { key: 'billed_completely', label: 'Billed Completely', format: 'boolean' },
  { key: 'billed_money', label: 'Billed Money', format: 'number', description: 'Amount already billed, if Clockodo returns it.' },
  { key: 'budget', label: 'Budget', description: 'Budget of the subproject (amount, monetary, hard).' },
  { key: 'completed_at', label: 'Completed At', format: 'datetime' },
  { key: 'deadline', label: 'Deadline', format: 'date' },
  { key: 'note', label: 'Note' },
  { key: 'revenue_factor', label: 'Revenue Factor', format: 'number' },
  { key: 'service_assignments', label: 'Service Assignments', description: 'Services assigned to the subproject and their settings.' },
  { key: 'start_date', label: 'Start Date', format: 'date' },
];

const userFields: OutputSchemaField[] = [
  { key: 'id', label: 'User ID', format: 'number' },
  { key: 'name', label: 'Name' },
  { key: 'number', label: 'Number' },
  { key: 'initials', label: 'Initials' },
  { key: 'email', label: 'E-Mail', format: 'email' },
  { key: 'start_date', label: 'Start Date', format: 'date' },
  { key: 'role', label: 'Role' },
  { key: 'active', label: 'Active', format: 'boolean' },
  { key: 'language', label: 'Language' },
  { key: 'timezone', label: 'Timezone' },
  { key: 'wage_type', label: 'Wage Type', format: 'number' },
  { key: 'teams_id', label: 'Team ID', format: 'number' },
  { key: 'can_generally_see_absences', label: 'Can See Absences', format: 'boolean' },
  { key: 'can_generally_manage_absences', label: 'Can Manage Absences', format: 'boolean' },
  { key: 'can_add_customers', label: 'Can Add Customers', format: 'boolean' },
  { key: 'absence_managers_id', label: 'Absence Manager IDs', description: 'User IDs that manage this user\'s absences.' },
  { key: 'access_groups_ids', label: 'Access Group IDs', description: 'IDs of the access groups the user belongs to.' },
  { key: 'bill_service_id', label: 'Bill Service ID', description: 'ID of the user in the connected billing service, if any.' },
  { key: 'boss', label: 'Boss User ID', format: 'number', description: 'User ID of the user\'s supervisor, if set.' },
  { key: 'budget_notifications', label: 'Budget Notifications', description: 'Budget notification settings of the user.' },
  { key: 'created_at', label: 'Created At', format: 'datetime' },
  { key: 'creator', label: 'Creator User ID', format: 'number', description: 'User ID of the user who created this user.' },
  { key: 'default_holidays_count', label: 'Default Holidays Count', description: 'Whether the default number of holidays applies.' },
  { key: 'default_target_hours', label: 'Default Target Hours', description: 'Whether the default target hours apply.' },
  { key: 'default_work_time_regulation', label: 'Default Work Time Regulation', description: 'Whether the default work time regulation applies.' },
  { key: 'edit_lock', label: 'Edit Lock', description: 'Date or time up to which the user\'s entries are locked.' },
  { key: 'edit_lock_dyn', label: 'Dynamic Edit Lock', description: 'Number of days after which the user\'s entries lock automatically, if set.' },
  { key: 'edit_lock_period', label: 'Edit Lock Period', description: 'Period setting of the user\'s automatic edit lock, if set.' },
  { key: 'edit_lock_sync', label: 'Edit Lock Synced', format: 'boolean', description: 'Whether the user\'s edit lock follows the company setting.' },
  { key: 'work_time_edit_lock_days', label: 'Work Time Edit Lock Days', description: 'Days after which the user\'s work times can no longer be edited, if set.' },
  { key: 'exempt_from_flextime', label: 'Exempt From Flextime', format: 'boolean' },
  { key: 'exit_date', label: 'Exit Date', format: 'date', description: 'Last working day, if set.' },
  { key: 'future_coworker', label: 'Future Coworker', format: 'boolean', description: 'Whether the user starts in the future.' },
  { key: 'nonbusiness_groups_id', label: 'Non-Business Group ID', format: 'number', description: 'ID of the user\'s group of non-business days.' },
  { key: 'nonbusinessgroups_id', label: 'Non-Business Group ID (legacy)', format: 'number', description: 'Older name of Non-Business Group ID.' },
  { key: 'support_pin', label: 'Support PIN', description: 'PIN for Clockodo support.' },
  { key: 'timeformat_12h', label: '12-Hour Time Format', format: 'boolean' },
  { key: 'weekend_friday', label: 'Weekend Starts Friday', format: 'boolean' },
  { key: 'weekstart_monday', label: 'Week Starts Monday', format: 'boolean' },
  { key: 'work_time_regulations_id', label: 'Work Time Regulation ID', format: 'number' },
  { key: 'worktime_regulation_id', label: 'Work Time Regulation ID (legacy)', format: 'number', description: 'Older name of Work Time Regulation ID.' },
];

const teamFields: OutputSchemaField[] = [
  { key: 'id', label: 'Team ID', format: 'number' },
  { key: 'name', label: 'Name' },
  { key: 'leader', label: 'Leader User ID', format: 'number' },
  { key: 'user_ids', label: 'Member User IDs' },
];

const entryFields: OutputSchemaField[] = [
  { key: 'id', label: 'Entry ID', format: 'number' },
  { key: 'type', label: 'Type', format: 'number' },
  { key: 'customers_id', label: 'Customer ID', format: 'number' },
  { key: 'projects_id', label: 'Project ID', format: 'number' },
  { key: 'subprojects_id', label: 'Subproject ID', format: 'number' },
  { key: 'services_id', label: 'Service ID', format: 'number' },
  { key: 'users_id', label: 'User ID', format: 'number' },
  { key: 'clocked', label: 'Clocked (stopwatch)', format: 'boolean' },
  { key: 'clocked_offline', label: 'Clocked Offline', format: 'boolean', description: 'Whether the entry was clocked while the app was offline.' },
  { key: 'time_clocked_since', label: 'Clocked Since', format: 'datetime' },
  { key: 'texts_id', label: 'Text ID', format: 'number' },
  { key: 'billable', label: 'Billable (0 no, 1 yes, 2 billed)', format: 'number' },
  { key: 'text', label: 'Description' },
  { key: 'time_since', label: 'Start Time', format: 'datetime' },
  { key: 'time_until', label: 'End Time', format: 'datetime' },
  { key: 'duration', label: 'Duration (seconds)', format: 'number' },
  { key: 'hourly_rate', label: 'Hourly Rate', format: 'number' },
  { key: 'time_insert', label: 'Created At', format: 'datetime' },
  { key: 'time_last_change', label: 'Last Changed At', format: 'datetime' },
  { key: 'time_last_change_work_time', label: 'Work Time Last Changed At', format: 'datetime', description: 'When the entry\'s start or end time was last changed.' },
  { key: 'lumpsum', label: 'Lump Sum', format: 'number', description: 'Lump-sum amount for lump-sum entries.' },
  { key: 'revenue', label: 'Revenue', format: 'number', description: 'Revenue of the entry, if the connection user may see it.' },
  { key: 'test_data', label: 'Test Data', format: 'boolean', description: 'Whether the record is Clockodo sample data.' },
];

const enhancedEntryNameFields: OutputSchemaField[] = [
  { key: 'customers_name', label: 'Customer Name (Enhanced List only)', description: 'Returned only when Enhanced List is ticked.' },
  { key: 'projects_name', label: 'Project Name (Enhanced List only)', description: 'Returned only when Enhanced List is ticked.' },
  { key: 'subprojects_name', label: 'Subproject Name (Enhanced List only)', description: 'Returned only when Enhanced List is ticked.' },
  { key: 'services_name', label: 'Service Name (Enhanced List only)', description: 'Returned only when Enhanced List is ticked.' },
  { key: 'users_name', label: 'User Name (Enhanced List only)', description: 'Returned only when Enhanced List is ticked.' },
];

const absenceFields: OutputSchemaField[] = [
  { key: 'id', label: 'Absence ID', format: 'number' },
  { key: 'users_id', label: 'User ID', format: 'number' },
  { key: 'date_since', label: 'Start Date', format: 'date' },
  { key: 'date_until', label: 'End Date', format: 'date' },
  { key: 'status', label: 'Status (0 requested, 1 approved, 2 declined, 3/4 cancelled)', format: 'number' },
  {
    key: 'type',
    label: 'Type',
    format: 'number',
    description: 'Absence type: 1 regular holiday, 2 special leave, 3 reduction of overtime, 4 sick day, 5 sick day of a child, 6 school / further education, 7 maternity protection, 8 home office, 9 work out of office, 10 unpaid special leave, 11 unpaid sick day, 12 unpaid sick day of a child, 13 quarantine, 14 military / alternative service, 15 sick day (sickness benefit).',
  },
  { key: 'note', label: 'Note' },
  { key: 'public_note', label: 'Public Note' },
  { key: 'half_day', label: 'Half Day', format: 'boolean' },
  { key: 'count_days', label: 'Days', format: 'number' },
  { key: 'count_hours', label: 'Hours', format: 'number' },
  { key: 'sick_note', label: 'Sick Note', format: 'boolean' },
  { key: 'date_enquired', label: 'Requested On', format: 'date' },
  { key: 'date_approved', label: 'Approved On', format: 'date' },
  { key: 'approved_by', label: 'Approved By User ID', format: 'number' },
];

function listOf({
  key,
  label,
  fields,
  labelKey,
  paged,
}: {
  key: string;
  label: string;
  fields: OutputSchemaField[];
  labelKey?: string;
  paged?: boolean;
}): OutputSchema {
  const list: OutputSchemaField = { key, label, listItems: fields, labelKey };
  return { fields: paged ? [list, pagingField] : [list] };
}

export const clockodoOutputSchemas: Record<string, OutputSchema> = {
  customer: { fields: customerFields },
  project: { fields: projectFields },
  service: { fields: serviceFields },
  user: { fields: userFields },
  team: { fields: teamFields },
  entry: { fields: entryFields },
  absence: { fields: absenceFields },
  deleted: {
    fields: [
      { key: 'success', label: 'Success', format: 'boolean' },
      { key: 'id', label: 'Deleted ID', format: 'number' },
    ],
  },
  customers: listOf({ key: 'customers', label: 'Customers', fields: customerFields, labelKey: 'name', paged: true }),
  projects: listOf({ key: 'projects', label: 'Projects', fields: projectFields, labelKey: 'name', paged: true }),
  services: listOf({ key: 'services', label: 'Services', fields: serviceFields, labelKey: 'name' }),
  users: listOf({ key: 'users', label: 'Users', fields: userFields, labelKey: 'name' }),
  teams: listOf({ key: 'teams', label: 'Teams', fields: teamFields, labelKey: 'name' }),
  entries: listOf({ key: 'entries', label: 'Entries', fields: [...entryFields, ...enhancedEntryNameFields], labelKey: 'text', paged: true }),
  absences: listOf({ key: 'absences', label: 'Absences', fields: absenceFields, labelKey: 'date_since' }),
  lumpSumServices: listOf({
    key: 'lump_sum_services',
    label: 'Lump-Sum Services',
    fields: lumpSumServiceFields,
    labelKey: 'name',
  }),
  subprojects: listOf({ key: 'subprojects', label: 'Subprojects', fields: subprojectFields, labelKey: 'name' }),
  runningClock: {
    fields: [{ key: 'running', label: 'Running Entry', children: entryFields }],
  },
  customApiCall: {
    fields: [
      { key: 'status', label: 'Status Code', format: 'number' },
      { key: 'body', label: 'Body' },
    ],
  },
};
