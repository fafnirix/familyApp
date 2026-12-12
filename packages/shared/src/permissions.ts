import type { FamilyRole } from './types';

/**
 * Akcie, ktoré klienti potrebujú vedieť povoliť alebo skryť v UI.
 * Skutočné vynútenie robia RLS pravidlá v databáze (supabase/migrations);
 * táto tabuľka ich musí zrkadliť – overuje to test v packages/db.
 */
export const ACTIONS = [
  'message.create',
  'message.moderate', // upraviť / zmazať cudzí odkaz, pripnúť
  'shopping.item.write', // pridať, odškrtnúť položku
  'shopping.list.manage', // vytvoriť, premenovať, zmazať zoznam
  'task.create.any', // vytvoriť úlohu a priradiť ju komukoľvek
  'task.create.self',
  'task.complete.own',
  'task.approve',
  'calendar.connect',
  'family.manage', // pozvať, zmeniť rolu, odobrať člena
  'admin.view',
] as const;
export type Action = (typeof ACTIONS)[number];

const MATRIX: Record<FamilyRole, ReadonlySet<Action>> = {
  admin: new Set(ACTIONS),
  adult: new Set<Action>([
    'message.create',
    'message.moderate',
    'shopping.item.write',
    'shopping.list.manage',
    'task.create.any',
    'task.create.self',
    'task.complete.own',
    'task.approve',
    'calendar.connect',
    'admin.view',
  ]),
  child: new Set<Action>(['message.create', 'shopping.item.write', 'task.create.self', 'task.complete.own']),
};

export function can(role: FamilyRole | null | undefined, action: Action): boolean {
  if (!role) return false;
  return MATRIX[role].has(action);
}

export function isAdult(role: FamilyRole | null | undefined): boolean {
  return role === 'admin' || role === 'adult';
}
