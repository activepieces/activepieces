// Les neuf déclencheurs de la pièce (015, T045), dans l'ordre de `shared/operations.json`.
import { TRIGGERS } from '../common/event';
import { lcrsTrigger } from './lcrs-trigger';

export const lcrsTriggers = TRIGGERS.map(lcrsTrigger);
