import {
  createTrigger,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { weblingAuth } from '../auth';
import { weblingCommon } from '../common';
import {
  carryLegacyEventChanges,
  getNewestEventsInCalendar,
  pollEventChanges,
  storeCurrentRevision,
} from '../common/helpers';

const STORE_KEY = 'webling_event_changed_revision';
const PENDING_KEY = 'webling_event_changed_pending_ids';
const DRAIN_KEY = 'webling_event_changed_drain';
const TEST_SAMPLE_LIMIT = 5;

export const onEventChanged = createTrigger({
  auth: weblingAuth,
  name: 'onEventChanged',
  displayName: 'New or Updated Event',
  description: 'Triggers when an event is added or updated.',
  aiMetadata: {
    description:
      'Fires when a calendar event in the selected Webling calendar is created or updated since the last check, using Webling change revisions. Deleted events are not returned. If Webling resets its change history (for example after API key permission changes), changes from that gap are skipped. Represents a new or modified event you may want to act on.',
  },
  props: {
    calendarId: weblingCommon.calendarDropdown(),
  },
  sampleData: {
    type: 'calendarevent',
    meta: {
      created: '2026-01-14 16:11:22',
      createuser: { label: 'Jane Doe', type: 'user', id: 501 },
      lastmodified: '2026-01-14 16:13:31',
      lastmodifieduser: { label: 'Jane Doe', type: 'user', id: 501 },
    },
    readonly: false,
    properties: {
      title: 'Annual General Meeting',
      description: 'Yearly meeting of all club members.',
      place: 'Club House',
      begin: '2026-03-20 19:00:00',
      end: '2026-03-20 21:00:00',
      duration: null,
      isAllDay: false,
      isRecurring: false,
      status: 'confirmed',
      recurrencePattern: null,
      enableParticipantSignup: false,
      enableParticipantMaybeState: false,
      isSignupBinding: false,
      maxParticipants: null,
      signedupParticipants: 0,
      signupAllowedUntil: null,
      doAutoAcceptParticipants: false,
      questionSchema: null,
      showParticipationsInPortal: false,
      showAllAnswersInPortal: false,
    },
    parents: [9013],
    children: {},
    links: {},
    id: 12070,
  },
  type: TriggerStrategy.POLLING,
  async test(context) {
    return await getNewestEventsInCalendar({
      auth: context.auth,
      calendarId: context.propsValue.calendarId,
      limit: TEST_SAMPLE_LIMIT,
    });
  },
  async onEnable(context) {
    const carried = await carryLegacyEventChanges({
      auth: context.auth,
      store: context.store,
      storeKey: STORE_KEY,
      pendingKey: PENDING_KEY,
      drainKey: DRAIN_KEY,
      isRepublish: context.isRepublish,
    });
    if (carried) {
      return;
    }
    await storeCurrentRevision({
      auth: context.auth,
      store: context.store,
      storeKey: STORE_KEY,
      isRepublish: context.isRepublish,
      pendingKey: PENDING_KEY,
      drainKey: DRAIN_KEY,
    });
  },
  async onDisable() {
    return;
  },
  async run(context) {
    return await pollEventChanges({
      auth: context.auth,
      calendarId: context.propsValue.calendarId,
      store: context.store,
      storeKey: STORE_KEY,
      pendingKey: PENDING_KEY,
      drainKey: DRAIN_KEY,
    });
  },
});
