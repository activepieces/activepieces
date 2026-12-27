import { isNil, tryCatch } from '@activepieces/core-utils'
import { AgentBrowserApproval } from '@activepieces/shared'
import { Page } from 'playwright-core'

async function review({ approval, name, args, page }: { approval: AgentBrowserApproval, name: string, args: Record<string, unknown>, page: Page | undefined }): Promise<ActionReview> {
    if (approval === AgentBrowserApproval.NEVER || READ_ONLY_TOOLS.has(name)) {
        return { gated: false, description: '', trigger: null, displayedWrite: null }
    }
    const target = await targetOf({ name, args, page })
    const gated = approval === AgentBrowserApproval.EVERY_ACTION ? changesState({ name, args, page }) : submits({ name, args, target })
    return {
        gated,
        description: describeAction({ name, args, target }),
        trigger: target.kind === 'element' ? targetPhrase(target.facts) : null,
        displayedWrite: target.kind === 'element' && submits({ name, args, target }) ? formWrite(target.facts) : null,
    }
}

function isReadOnly(name: string): boolean {
    return READ_ONLY_TOOLS.has(name)
}

function watchesWrites(name: string): boolean {
    return !READ_ONLY_TOOLS.has(name) || POINTER_TOOLS.has(name)
}

function describeWrite({ method, url, bodySummary, trigger }: { method: string, url: string, bodySummary: string, trigger: string | null }): string {
    const sentBy = isNil(trigger) ? '' : `, sent after the agent used ${trigger}`
    return clip({ value: `Save changes on the page: ${method} ${fullAddress(url)}${sentBy}, with ${bodySummary}`, max: MAX_DESCRIPTION_LENGTH })
}

function formWrite(facts: ElementFacts): { method: string, url: string } | null {
    return isNil(facts.formMethod) || isNil(facts.formAction) ? null : { method: facts.formMethod, url: facts.formAction }
}

function changesState({ name, args, page }: { name: string, args: Record<string, unknown>, page: Page | undefined }): boolean {
    if (name === 'browser_handle_dialog') {
        return args['accept'] !== false
    }
    if (name === 'browser_navigate') {
        return isNil(page) || page.url() !== textOf(args['url'])
    }
    return true
}

function submits({ name, args, target }: { name: string, args: Record<string, unknown>, target: Target }): boolean {
    if (name === 'browser_click') {
        return target.kind !== 'element' || target.facts.submitControl
    }
    if (name === 'browser_type' && pressesEnter({ args })) {
        return target.kind !== 'element' || target.facts.submitsOnEnter
    }
    if (name === 'browser_press_key') {
        const key = textOf(args['key']) ?? ''
        if (!isEnter(key) && !SPACE_KEY.test(key)) {
            return false
        }
        if (target.kind !== 'element') {
            return target.kind === 'unresolved'
        }
        return isEnter(key) ? target.facts.submitsOnEnter : target.facts.submitControl
    }
    return false
}

async function targetOf({ name, args, page }: { name: string, args: Record<string, unknown>, page: Page | undefined }): Promise<Target> {
    if (name === 'browser_press_key') {
        return focusedElement({ page })
    }
    if (!TARGETED_TOOLS.has(name)) {
        return { kind: 'none' }
    }
    const target = args['target']
    if (isNil(page) || typeof target !== 'string' || !SNAPSHOT_REF.test(target)) {
        return { kind: 'unresolved' }
    }
    const { data } = await tryCatch(() => page.locator(`aria-ref=${target}`).evaluate(inspectElement, undefined, { timeout: RESOLVE_TIMEOUT_MS }))
    return isElementFacts(data) ? { kind: 'element', facts: data } : { kind: 'unresolved' }
}

async function focusedElement({ page }: { page: Page | undefined }): Promise<Target> {
    if (isNil(page)) {
        return { kind: 'unresolved' }
    }
    const { data } = await tryCatch(async () => {
        const handle = await page.evaluateHandle(FOCUSED_ELEMENT_EXPRESSION)
        const element = handle.asElement()
        const facts = isNil(element) ? null : await element.evaluate(inspectElement)
        await handle.dispose()
        return facts
    })
    if (data === null) {
        return { kind: 'none' }
    }
    return isElementFacts(data) ? { kind: 'element', facts: data } : { kind: 'unresolved' }
}

function inspectElement(element: PageNode): ElementFacts {
    const tag = element.tagName.toUpperCase()
    const subject = element.closest('button, input, select, textarea, a') ?? element
    const subjectTag = subject.tagName.toUpperCase()
    const type = (subject.type ?? '').toLowerCase()
    const hasForm = subject.form !== null && subject.form !== undefined
    const buttonInput = subjectTag === 'INPUT' && ['submit', 'image', 'button', 'reset'].includes(type)
    const isFrame = tag === 'IFRAME' || tag === 'FRAME'
    const submitControl = isFrame
        || (subjectTag === 'BUTTON' && type === 'submit' && (subject.getAttribute('type') !== null || hasForm))
        || (subjectTag === 'INPUT' && (type === 'submit' || type === 'image'))
    const fieldSubmits = subjectTag === 'INPUT' && !buttonInput && hasForm
    const form = subject.form ?? element.closest('form')
    const inputRole = buttonInput ? 'button' : ['checkbox', 'radio'].includes(type) ? type : 'textbox'
    const implicitRoles: Record<string, string> = { A: 'link', BUTTON: 'button', SELECT: 'combobox', TEXTAREA: 'textbox', INPUT: inputRole }
    const shownText = subjectTag === 'INPUT' ? (buttonInput ? subject.value ?? '' : '') : subject.innerText ?? subject.textContent ?? ''
    return {
        submitControl,
        submitsOnEnter: submitControl || fieldSubmits,
        role: subject.getAttribute('role') ?? implicitRoles[subjectTag] ?? subjectTag.toLowerCase(),
        label: subject.getAttribute('aria-label') ?? subject.getAttribute('title') ?? subject.getAttribute('placeholder') ?? subject.getAttribute('name') ?? '',
        text: shownText.replace(/\s+/g, ' ').trim(),
        formMethod: form === null || form === undefined ? null : (form.getAttribute('method') ?? 'get').toUpperCase(),
        formAction: form === null || form === undefined || typeof form.action !== 'string' ? null : form.action,
    }
}

function describeAction({ name, args, target }: { name: string, args: Record<string, unknown>, target: Target }): string {
    if (target.kind === 'unresolved') {
        const called = textOf(args['element'])
        const subject = isNil(called) ? 'an element the agent could not identify' : `an element the agent could not identify (it called it "${clip({ value: called, max: MAX_FIELD_LENGTH })}")`
        return clip({ value: `${actionPhrase({ name, args, subject })}. Check the screenshot before approving.`, max: MAX_DESCRIPTION_LENGTH })
    }
    const subject = target.kind === 'element' ? targetPhrase(target.facts) : textOf(args['element']) ?? 'the page'
    const submitNote = target.kind === 'element' && submits({ name, args, target }) ? formNote(target.facts) : ''
    return clip({ value: `${actionPhrase({ name, args, subject })}${submitNote}`, max: MAX_DESCRIPTION_LENGTH })
}

function actionPhrase({ name, args, subject }: { name: string, args: Record<string, unknown>, subject: string }): string {
    switch (name) {
        case 'browser_click':
            return `Click ${subject}`
        case 'browser_type':
            return `Type "${clip({ value: textOf(args['text']) ?? '', max: MAX_FIELD_LENGTH })}" into ${subject}${pressesEnter({ args }) ? ' and press Enter' : ''}`
        case 'browser_press_key':
            return `Press ${textOf(args['key']) ?? 'a key'} on ${subject}`
        case 'browser_navigate':
            return `Open ${fullAddress(textOf(args['url']) ?? '')}`
        case 'browser_navigate_back':
            return 'Go back to the previous page'
        case 'browser_fill_form':
            return `Fill in ${fieldNames(args['fields']) ?? 'a form'}`
        case 'browser_select_option':
            return `Choose ${Array.isArray(args['values']) ? args['values'].map(String).join(', ') : 'an option'} in ${subject}`
        case 'browser_drag':
            return `Drag ${textOf(args['startElement']) ?? 'an element'} to ${textOf(args['endElement']) ?? 'another element'}`
        case 'browser_handle_dialog':
            return 'Accept the dialog on the page'
        default:
            return `Run ${name} on ${subject}`
    }
}

function targetPhrase(facts: ElementFacts): string {
    const label = clip({ value: facts.label, max: MAX_FIELD_LENGTH })
    const text = clip({ value: facts.text, max: MAX_FIELD_LENGTH })
    const named = label.length > 0 ? label : text
    if (named.length === 0) {
        return `the ${facts.role}`
    }
    const showing = label.length > 0 && text.length > 0 && text !== label ? ` showing "${text}"` : ''
    return `${facts.role} "${named}"${showing}`
}

function formNote(facts: ElementFacts): string {
    if (isNil(facts.formAction) || isNil(facts.formMethod)) {
        return ''
    }
    return `, which submits the form (${facts.formMethod} ${fullAddress(facts.formAction)})`
}

function fullAddress(url: string): string {
    const { data } = tryCatchUrl(url)
    return isNil(data) ? clip({ value: url, max: MAX_ADDRESS_LENGTH }) : clip({ value: `${data.host}${data.pathname}${data.search}`, max: MAX_ADDRESS_LENGTH })
}

function tryCatchUrl(url: string): { data: URL | null } {
    try {
        return { data: new URL(url) }
    }
    catch {
        return { data: null }
    }
}

function pressesEnter({ args }: { args: Record<string, unknown> }): boolean {
    return args['submit'] === true || /[\r\n]/.test(textOf(args['text']) ?? '')
}

function clip({ value, max }: { value: string, max: number }): string {
    return value.length > max ? `${value.slice(0, max - 1)}…` : value
}

function isElementFacts(value: unknown): value is ElementFacts {
    return typeof value === 'object' && value !== null
        && 'submitControl' in value && typeof value.submitControl === 'boolean'
        && 'submitsOnEnter' in value && typeof value.submitsOnEnter === 'boolean'
        && 'role' in value && typeof value.role === 'string'
        && 'label' in value && typeof value.label === 'string'
        && 'text' in value && typeof value.text === 'string'
}

function isEnter(key: string): boolean {
    return key === '\n' || key === '\r' || ENTER_KEY.test(key)
}

function textOf(value: unknown): string | null {
    return typeof value === 'string' && value.length > 0 ? value : null
}

function fieldNames(fields: unknown): string | null {
    if (!Array.isArray(fields)) {
        return null
    }
    const names = fields.map((field) => typeof field === 'object' && field !== null && 'name' in field ? String(field.name) : '').filter((fieldName) => fieldName.length > 0)
    return names.length === 0 ? null : names.join(', ')
}

const READ_ONLY_TOOLS: ReadonlySet<string> = new Set([
    'browser_console_messages',
    'browser_emulate_media',
    'browser_find',
    'browser_hover',
    'browser_resize',
    'browser_snapshot',
    'browser_take_screenshot',
    'browser_wait_for',
])
const POINTER_TOOLS: ReadonlySet<string> = new Set(['browser_hover'])
const TARGETED_TOOLS: ReadonlySet<string> = new Set(['browser_click', 'browser_type', 'browser_select_option'])
const SNAPSHOT_REF = /^(f\d+)?e\d+$/
const ENTER_KEY = /(^|\+)(numpad)?enter$/i
const SPACE_KEY = /(^|\+)(space| )$/i
const RESOLVE_TIMEOUT_MS = 2_000
const MAX_FIELD_LENGTH = 60
const MAX_DESCRIPTION_LENGTH = 400
const MAX_ADDRESS_LENGTH = 160
const FOCUSED_ELEMENT_EXPRESSION = 'document.activeElement'

type PageNode = {
    tagName: string
    type?: string
    form?: PageNode | null
    action?: string
    value?: string
    innerText?: string
    textContent?: string | null
    getAttribute: (name: string) => string | null
    closest: (selector: string) => PageNode | null
}

type ElementFacts = {
    submitControl: boolean
    submitsOnEnter: boolean
    role: string
    label: string
    text: string
    formMethod: string | null
    formAction: string | null
}

type Target =
    | { kind: 'none' }
    | { kind: 'unresolved' }
    | { kind: 'element', facts: ElementFacts }

type ActionReview = {
    gated: boolean
    description: string
    trigger: string | null
    displayedWrite: { method: string, url: string } | null
}

export const browserActionGate = {
    review,
    isReadOnly,
    describeWrite,
    watchesWrites,
}
