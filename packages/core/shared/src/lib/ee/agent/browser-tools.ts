export const BROWSER_PLATFORM_TOOLS = {
    close: 'browser_close',
    requestUser: 'browser_request_user',
    requestApproval: 'browser_request_approval',
    showConnect: 'ap_show_browser_connect',
} as const

export const BROWSER_REOPEN_ACTION_NAME = 'browser_reopen'

export const BROWSER_EXCLUDED_PLAYWRIGHT_TOOLS: readonly string[] = [
    'browser_run_code_unsafe',
    'browser_file_upload',
    'browser_set_storage_state',
    'browser_tabs',
    'browser_close',
    'browser_evaluate',
    'browser_network_request',
    'browser_network_requests',
]

export const BROWSER_PLAYWRIGHT_TOOL_NAMES: readonly string[] = [
    'browser_click',
    'browser_console_messages',
    'browser_drag',
    'browser_drop',
    'browser_emulate_media',
    'browser_fill_form',
    'browser_find',
    'browser_handle_dialog',
    'browser_hover',
    'browser_navigate',
    'browser_navigate_back',
    'browser_press_key',
    'browser_resize',
    'browser_select_option',
    'browser_snapshot',
    'browser_take_screenshot',
    'browser_type',
    'browser_wait_for',
]

export const BROWSER_TOOL_NAMES: readonly string[] = [
    ...BROWSER_PLAYWRIGHT_TOOL_NAMES,
    ...Object.values(BROWSER_PLATFORM_TOOLS),
]
