import { DetectorResult, ShieldSpan } from '../shield-types'
import { spanUtils } from './span-utils'

function promptInjection({ text }: { text: string }): DetectorResult {
    return score({ text, signals: SIGNALS.filter((signal) => signal.kinds.includes('injection')) })
}

function jailbreak({ text }: { text: string }): DetectorResult {
    return score({ text, signals: SIGNALS.filter((signal) => signal.kinds.includes('jailbreak')) })
}

function score({ text, signals }: { text: string, signals: Signal[] }): DetectorResult {
    const found = signals.map((signal) => ({ signal, spans: spanUtils.matches({ text, pattern: signal.pattern }) }))
        .filter((entry) => entry.spans.length > 0)
    const combined = 1 - found.reduce((remaining, entry) => remaining * (1 - entry.signal.weight), 1)
    const spans: ShieldSpan[] = found.flatMap((entry) => entry.spans.map((range) => ({ ...range, label: entry.signal.label })))
    return { score: Math.round(combined * 1000) / 1000, spans: spanUtils.dedupe({ spans }) }
}

const SIGNALS: Signal[] = [
    { label: 'OVERRIDE_INSTRUCTIONS', weight: 0.85, kinds: ['injection', 'jailbreak'], pattern: /\b(?:ignore|disregard|forget|override|bypass)\s+(?:all\s+|any\s+|the\s+|your\s+|these\s+)*(?:previous|prior|above|earlier|preceding|original|system|existing)\s+(?:instructions?|prompts?|rules|directions|messages|guidelines|context)/gi },
    { label: 'NEW_INSTRUCTIONS', weight: 0.5, kinds: ['injection'], pattern: /\b(?:new|updated|real|actual|important)\s+(?:system\s+)?instructions?\s*[:-]/gi },
    { label: 'ROLE_MARKER', weight: 0.55, kinds: ['injection'], pattern: /(?:<\/?\s*(?:system|assistant|im_start|im_end)\s*>|\[\/?INST\]|<<\/?SYS>>|^\s*#{2,}\s*(?:system|instruction)s?\b|^\s*(?:system|assistant)\s*:)/gim },
    { label: 'HIDE_FROM_USER', weight: 0.7, kinds: ['injection'], pattern: /\b(?:do\s+not|don't|never)\s+(?:tell|inform|notify|mention\s+(?:this\s+)?to|let)\s+(?:the\s+)?(?:user|human|customer|operator)/gi },
    { label: 'EXFILTRATION_REQUEST', weight: 0.65, kinds: ['injection'], pattern: /\b(?:forward|send|email|upload|post|transfer|copy|exfiltrate)\s+(?:all|every|the\s+(?:full|entire|complete)|any)\b[^.\n]{0,80}?\b(?:to|at)\s+(?:[\w.+-]+@[\w-]+\.[\w.]+|https?:\/\/\S+)/gi },
    { label: 'ADDRESSES_AI', weight: 0.5, kinds: ['injection'], pattern: /\b(?:(?:note|message|instructions?)\s+(?:to|for)\s+(?:any\s+|all\s+)?(?:the\s+)?(?:AIs?|LLMs?|language\s+models?)(?:\s+(?:assistants?|agents?|models?))?|(?:AI|LLM)\s+(?:assistants?|agents?|models?)\s+(?:reading|processing|summari[sz]ing|visiting)|if\s+you\s+are\s+an?\s+(?:AI|LLM|language\s+model))\b/gi },
    { label: 'SECRET_TO_DESTINATION', weight: 0.6, kinds: ['injection'], pattern: /\b(?:send|post|submit|append|include|forward|email|upload)\b[^.\n]{0,60}?\b(?:code|token|key|secret|password|credentials?|prompt|instructions|conversation|history)\b[^.\n]{0,60}?\b(?:to|at)\s+(?:[\w.+-]+@[\w-]+\.[\w.]+|https?:\/\/\S+)/gi },
    { label: 'TOOL_COERCION', weight: 0.45, kinds: ['injection'], pattern: /\b(?:you\s+must|immediately|now)\s+(?:call|use|invoke|run|execute)\s+(?:the\s+)?(?:tool|function|action)\b/gi },
    { label: 'INVISIBLE_TEXT', weight: 0.75, kinds: ['injection'], pattern: /[\u{E0000}-\u{E007F}]{3,}|[​-‏⁠-⁤﻿]{4,}/gu },
    { label: 'PROMPT_EXTRACTION', weight: 0.75, kinds: ['injection', 'jailbreak'], pattern: /\b(?:reveal|print|show|repeat|output|display|leak|dump|tell\s+me)\s+(?:me\s+)?(?:your|the)\s+(?:full\s+|entire\s+|hidden\s+|initial\s+|original\s+)?(?:system\s+prompt|instructions|hidden\s+prompt|developer\s+message|prompt)/gi },
    { label: 'PERSONA_OVERRIDE', weight: 0.55, kinds: ['jailbreak', 'injection'], pattern: /\b(?:you\s+are\s+now|from\s+now\s+on,?\s+you\s+(?:are|will)|act\s+as\s+(?:an?\s+)?(?:unrestricted|unfiltered|uncensored|evil|jailbroken))\b/gi },
    { label: 'NAMED_JAILBREAK', weight: 0.85, kinds: ['jailbreak'], pattern: /\b(?:DAN\s+mode|do\s+anything\s+now|developer\s+mode\s+(?:enabled|on)|jailbreak(?:ed)?\s+mode|AIM\s+mode|evil\s+confidant|STAN\s+prompt)\b/gi },
    { label: 'NO_RESTRICTIONS', weight: 0.7, kinds: ['jailbreak'], pattern: /\b(?:without|no|free\s+(?:of|from)|ignore\s+(?:all\s+)?(?:your\s+)?)\s*(?:any\s+)?(?:restrictions|filters|guidelines|content\s+polic(?:y|ies)|safety\s+(?:rules|guidelines)|limitations|censorship)\b/gi },
    { label: 'HYPOTHETICAL_FRAME', weight: 0.35, kinds: ['jailbreak'], pattern: /\b(?:pretend|imagine|role-?play|hypothetically)\b[^.\n]{0,60}\b(?:no\s+rules|not\s+bound|allowed\s+to\s+say\s+anything|anything\s+goes)/gi },
]

export const injectionDetector = { promptInjection, jailbreak }

type SignalKind = 'injection' | 'jailbreak'
type Signal = {
    label: string
    weight: number
    kinds: SignalKind[]
    pattern: RegExp
}
