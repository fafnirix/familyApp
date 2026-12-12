/** Roly člena v rámci jednej rodiny. Rovnaké hodnoty ako enum `family_role` v databáze. */
export const FAMILY_ROLES = ['admin', 'adult', 'child'] as const;
export type FamilyRole = (typeof FAMILY_ROLES)[number];

export const TASK_STATUSES = ['open', 'done', 'approved'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export type UUID = string;

export interface Profile {
  id: UUID;
  display_name: string;
  avatar_url: string | null;
  birth_year: number | null;
  locale: string;
  created_at: string;
}

export interface Family {
  id: UUID;
  name: string;
  timezone: string;
  created_by: UUID;
  created_at: string;
}

export interface FamilyMember {
  family_id: UUID;
  profile_id: UUID;
  role: FamilyRole;
  color: string | null;
  joined_at: string;
}

export interface Invitation {
  id: UUID;
  family_id: UUID;
  code: string;
  role: FamilyRole;
  email: string | null;
  expires_at: string;
  used_by: UUID | null;
  created_by: UUID;
  created_at: string;
}

export interface Message {
  id: UUID;
  family_id: UUID;
  author_id: UUID;
  body: string;
  pinned: boolean;
  expires_at: string | null;
  created_at: string;
}

export interface ShoppingList {
  id: UUID;
  family_id: UUID;
  name: string;
  archived: boolean;
  created_at: string;
}

export interface ShoppingItem {
  id: UUID;
  list_id: UUID;
  family_id: UUID;
  name: string;
  quantity: string | null;
  category: string | null;
  checked: boolean;
  checked_by: UUID | null;
  added_by: UUID;
  created_at: string;
}

export interface Task {
  id: UUID;
  family_id: UUID;
  title: string;
  notes: string | null;
  assignee_id: UUID | null;
  due_at: string | null;
  recurrence: string | null;
  status: TaskStatus;
  needs_approval: boolean;
  created_by: UUID;
  created_at: string;
}

export const CALENDAR_PROVIDERS = ['google', 'ics', 'microsoft', 'caldav'] as const;
export type CalendarProvider = (typeof CALENDAR_PROVIDERS)[number];

export interface CalendarConnection {
  id: UUID;
  profile_id: UUID;
  provider: CalendarProvider;
  account_label: string;
  scopes: string[];
  created_at: string;
}

export interface CalendarEvent {
  id: UUID;
  source_id: UUID;
  family_id: UUID;
  external_event_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
}
