import { trelloAuth } from '../..';
import { TriggerStrategy, createTrigger, Property, AppConnectionValueForAuthProperty } from '@activepieces/pieces-framework';
import { trelloCommon, getCardsInBoard, getCardsInList } from '../common';
import { deadlineTriggerOutputSchema } from '../output-schemas';

const STATE_KEY = 'trello_deadline_state_v1';
const LEGACY_KEY = 'lastPoll';
const MAX_SEEN = 5000;
const MAX_DUE_MS = 8_640_000_000_000_000;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

function isCard(value: unknown): value is TrelloCard {
    return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string';
}

function dueMsOf(card: TrelloCard): number | null {
    if (typeof card.due !== 'string' || card.due.length === 0) {
        return null;
    }
    const ms = Date.parse(card.due);
    return Number.isNaN(ms) ? null : ms;
}

function isOpen(card: TrelloCard): boolean {
    return card.dueComplete !== true && card.closed !== true;
}

function buildPropsKey(props: DeadlineProps): string {
    return JSON.stringify([props.board_id, props.list_id_opt || null, props.time_before_due, props.time_unit]);
}

function leadMs(props: DeadlineProps): number {
    return props.time_before_due * (props.time_unit === 'minutes' ? MINUTE_MS : HOUR_MS);
}

async function fetchCards({ auth, props }: { auth: TrelloAuthValue; props: DeadlineProps }): Promise<TrelloCard[]> {
    const getCards = props.list_id_opt ? getCardsInList : getCardsInBoard;
    const body: unknown = await getCards(auth.username, auth.password, props.list_id_opt || props.board_id);
    if (!Array.isArray(body)) {
        throw new Error('Trello returned an unexpected response while listing cards.');
    }
    return body.filter(isCard);
}

function byDue({ cards, direction }: { cards: TrelloCard[]; direction: 1 | -1 }): TrelloCard[] {
    return [...cards].sort((a, b) => {
        const diff = ((dueMsOf(a) ?? 0) - (dueMsOf(b) ?? 0)) * direction;
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
    });
}

function cardsInWindow({ cards, now, props }: { cards: TrelloCard[]; now: number; props: DeadlineProps }): TrelloCard[] {
    const windowEnd = now + leadMs(props);
    return cards.filter((card) => {
        const dueMs = dueMsOf(card);
        return dueMs !== null && isOpen(card) && dueMs > now && dueMs <= windowEnd;
    });
}

function pruneSeen({ seen, cards, now }: { seen: Record<string, string>; cards: TrelloCard[]; now: number }): Record<string, string> {
    const current = new Map(cards.map((card) => [card.id, card]));
    const kept = Object.entries(seen).filter(([id, due]) => {
        const dueMs = Date.parse(due);
        if (Number.isNaN(dueMs) || dueMs <= now) {
            return false;
        }
        const card = current.get(id);
        return !card || card.due === due;
    });
    const rank = ([id, due]: [string, string]): number => (current.has(id) ? 0 : 1) * MAX_DUE_MS + Date.parse(due);
    kept.sort((a, b) => rank(a) - rank(b));
    return Object.fromEntries(kept.slice(0, MAX_SEEN));
}

async function readLegacyCutoff({ store }: { store: StoreLike }): Promise<number | undefined> {
    const legacy = await store.get<unknown>(LEGACY_KEY);
    return typeof legacy === 'number' && Number.isFinite(legacy) ? legacy : undefined;
}

export const deadlineTrigger = createTrigger({
    auth: trelloAuth,
    name: 'deadline',
    classification: 'READ',
    displayName: 'Card Deadline',
    description: "Fires a set time before each card's due date.",
    outputSchema: deadlineTriggerOutputSchema,
    aiMetadata: {
        description: 'Fires for each card whose due date falls within a configured lead time (e.g. 24 hours) ahead of now, scoped to a board or an optional list. Represents an approaching, not-yet-completed card deadline; polls periodically and skips cards already marked due-complete or archived. Fires once per card and due date; fires again if the due date changes.',
    },
    type: TriggerStrategy.POLLING,
    propertyGroups: [
        { key: 'watch', display: 'section', label: 'Where to Watch', icon: 'inbox', props: ['board_id', 'list_id_opt'] },
        { key: 'timing', display: 'section', label: 'Timing', icon: 'calendar', props: ['time_before_due', 'time_unit'] },
    ],
    props: {
        board_id: trelloCommon.board_id,
        list_id_opt: trelloCommon.list_id_opt,
        time_before_due: Property.Number({
            displayName: 'Time Before Due',
            description: 'How long before the due date to fire.',
            required: true,
            display: 'stepper',
            min: 1,
            max: 999,
            step: 1,
            defaultValue: 24,
        }),
        time_unit: Property.StaticDropdown({
            displayName: 'Time Unit',
            required: true,
            display: 'cards',
            options: {
            options: [
                { label: 'Minutes', value: 'minutes', icon: 'calendar' },
                { label: 'Hours', value: 'hours', icon: 'calendar' },
            ],
            },
            defaultValue: 'hours',
        }),
    },
    async onEnable(context) {
        const propsKey = buildPropsKey(context.propsValue);
        const existing = await context.store.get<DeadlineState>(STATE_KEY);
        if (context.isRepublish === true) {
            return;
        }
        if (context.isRepublish === undefined && existing) {
            if (existing.propsKey !== propsKey) {
                await context.store.put<DeadlineState>(STATE_KEY, { ...existing, propsKey });
            }
            return;
        }
        const legacyCutoff = existing ? existing.legacyCutoff : await readLegacyCutoff({ store: context.store });
        const fresh: DeadlineState = legacyCutoff === undefined ? { propsKey, seen: {} } : { propsKey, seen: {}, legacyCutoff };
        await context.store.put(STATE_KEY, fresh);
        await context.store.delete(LEGACY_KEY);
    },
    async onDisable(context) {
        if (context.isRepublish === false) {
            await context.store.delete(STATE_KEY);
        }
    },
    async run(context) {
        const props = context.propsValue;
        const propsKey = buildPropsKey(props);
        const stored = await context.store.get<DeadlineState>(STATE_KEY);
        const legacyCutoff = stored ? stored.legacyCutoff : await readLegacyCutoff({ store: context.store });
        const seen = stored ? stored.seen : {};
        const cards = await fetchCards({ auth: context.auth, props });
        const now = Date.now();
        const nextSeen: Record<string, string> = { ...seen };
        const fired: TrelloCard[] = [];
        for (const card of byDue({ cards: cardsInWindow({ cards, now, props }), direction: 1 })) {
            if (typeof card.due !== 'string' || seen[card.id] === card.due) {
                continue;
            }
            nextSeen[card.id] = card.due;
            const dueMs = dueMsOf(card);
            if (legacyCutoff !== undefined && dueMs !== null && dueMs <= legacyCutoff) {
                continue;
            }
            fired.push(card);
        }
        const keepCutoff = legacyCutoff !== undefined && legacyCutoff > now;
        const nextState: DeadlineState = keepCutoff ? { propsKey, seen: pruneSeen({ seen: nextSeen, cards, now }), legacyCutoff } : { propsKey, seen: pruneSeen({ seen: nextSeen, cards, now }) };
        await context.store.put<DeadlineState>(STATE_KEY, nextState);
        if (!stored && legacyCutoff !== undefined) {
            await context.store.delete(LEGACY_KEY);
        }
        return fired;
    },
    async test(context) {
        const props = context.propsValue;
        const cards = await fetchCards({ auth: context.auth, props });
        const now = Date.now();
        const inWindow = cardsInWindow({ cards, now, props });
        if (inWindow.length > 0) {
            return byDue({ cards: inWindow, direction: 1 });
        }
        return cards
            .filter((card) => isOpen(card) && dueMsOf(card) !== null)
            .sort((a, b) => Math.abs((dueMsOf(a) ?? 0) - now) - Math.abs((dueMsOf(b) ?? 0) - now))
            .slice(0, 5);
    },
    sampleData: undefined,
});

type DeadlineProps = {
    board_id: string;
    list_id_opt?: string;
    time_before_due: number;
    time_unit: string;
};

type TrelloAuthValue = AppConnectionValueForAuthProperty<typeof trelloAuth>;

type TrelloCard = {
    id: string;
    due?: unknown;
    dueComplete?: unknown;
    closed?: unknown;
};

type DeadlineState = {
    propsKey: string;
    seen: Record<string, string>;
    legacyCutoff?: number;
};

type StoreLike = {
    get<T>(key: string): Promise<T | null>;
};
