import { InputPropertyMap } from '@activepieces/pieces-framework';
import { clickupCommon } from '../common';
import { ClickupEventType } from '../common/models';
import { CLICKUP_CONNECTION_NOTE, ClickupPlace } from './clickup-webhook';

function forEvent(eventType: ClickupEventType): ClickupPlace[] {
  return PLACES_BY_EVENT[eventType] ?? ALL_PLACES;
}

function props(places: ClickupPlace[]): InputPropertyMap {
  const all = {
    space_id: clickupCommon.space_id(false),
    folder_id: clickupCommon.folder_id(false),
    list_id: clickupCommon.list_id(false),
    task_id: clickupCommon.task_id(false),
  };
  return Object.fromEntries(places.map((place) => [place, all[place]]));
}

function scope({ places, propsValue }: {
  places: ClickupPlace[];
  propsValue: Record<string, unknown>;
}): Partial<Record<ClickupPlace, unknown>> {
  return Object.fromEntries(places.map((place) => [place, propsValue[place]]));
}

function info(places: ClickupPlace[]): string {
  return `${SCOPE_TEXT[places.length]} ${CLICKUP_CONNECTION_NOTE}`;
}

const ALL_PLACES: ClickupPlace[] = ['space_id', 'folder_id', 'list_id', 'task_id'];

const PLACES_BY_EVENT: Partial<Record<ClickupEventType, ClickupPlace[]>> = {
  [ClickupEventType.LIST_CREATED]: ['space_id', 'folder_id'],
  [ClickupEventType.LIST_UPDATED]: ['space_id', 'folder_id', 'list_id'],
  [ClickupEventType.LIST_DELETED]: ['space_id', 'folder_id', 'list_id'],
  [ClickupEventType.FOLDER_CREATED]: ['space_id'],
  [ClickupEventType.FOLDER_UPDATED]: ['space_id', 'folder_id'],
  [ClickupEventType.FOLDER_DELETED]: ['space_id', 'folder_id'],
  [ClickupEventType.SPACE_CREATED]: [],
  [ClickupEventType.SPACE_UPDATED]: ['space_id'],
  [ClickupEventType.SPACE_DELETED]: ['space_id'],
  [ClickupEventType.GOAL_CREATED]: [],
  [ClickupEventType.GOAL_UPDATED]: [],
  [ClickupEventType.GOAL_DELETED]: [],
  [ClickupEventType.KEY_RESULT_CREATED]: [],
  [ClickupEventType.KEY_RESULT_UPDATED]: [],
  [ClickupEventType.KEY_RESULT_DELETED]: [],
};

const SCOPE_TEXT = [
  'Listens to the whole workspace.',
  'Leave space empty to listen to the whole workspace.',
  'Leave space and folder empty to listen to the whole workspace. The most specific one you pick is used.',
  'Leave space, folder and list empty to listen to the whole workspace. The most specific one you pick is used.',
  'Leave space, folder, list and task empty to listen to the whole workspace. The most specific one you pick is used.',
];

export const triggerPlaces = { forEvent, props, scope, info };
