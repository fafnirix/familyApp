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
  avatar_emoji: string | null;
  avatar_color: NoteColor | null;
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
  color: NoteColor;
  /** Adresát odkazu (zvýraznený); null = pre všetkých. */
  recipient_id: UUID | null;
  /** Cesta k obrázku v buckete attachments (<family_id>/<súbor>). */
  image_path: string | null;
  expires_at: string | null;
  created_at: string;
}

export interface ShoppingList {
  id: UUID;
  family_id: UUID;
  name: string;
  archived: boolean;
  color: NoteColor;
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
  checked_at: string | null;
  image_path: string | null;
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
  color: NoteColor;
  image_path: string | null;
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
  /** null = vlastná udalosť zadaná v appke */
  source_id: UUID | null;
  family_id: UUID;
  external_event_id: string | null;
  owner_id: UUID | null;
  title: string;
  /** Vidí ho rodina v Kalendári? */
  shared: boolean;
  /** Názov pre rodinu; null = pôvodný názov */
  shared_title: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
}

/** Farby lístočkov na nástenke a nákupných zoznamov (rovnaké kľúče ako CHECK v databáze). */
export const NOTE_COLORS = ['yellow', 'pink', 'green', 'blue', 'orange', 'purple'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

/** Pozadie lístočka a výraznejší odtieň (okraj, vybraný zoznam). Text na lístočku je vždy tmavý. */
export const NOTE_PALETTE: Record<NoteColor, { bg: string; accent: string }> = {
  yellow: { bg: '#FFF4A3', accent: '#E0B800' },
  pink: { bg: '#FFD1E3', accent: '#E0457B' },
  green: { bg: '#C9F2C7', accent: '#2E9E44' },
  blue: { bg: '#CDE7FF', accent: '#208AEF' },
  orange: { bg: '#FFDDB8', accent: '#E8770E' },
  purple: { bg: '#E3D5FF', accent: '#7C4DDB' },
};
export const NOTE_TEXT = '#1B1B1F';

export function randomNoteColor(): NoteColor {
  return NOTE_COLORS[Math.floor(Math.random() * NOTE_COLORS.length)]!;
}

/** Reakcia na odkaz alebo položku nákupu: buď emoji, alebo krátky text. */
export interface Reaction {
  id: UUID;
  family_id: UUID;
  message_id: UUID | null;
  item_id: UUID | null;
  author_id: UUID;
  emoji: string | null;
  body: string | null;
  created_at: string;
}

export const QUICK_EMOJI = ['👍', '❤️', '😂', '😮', '🙏', '✅', '❓'] as const;

/** Avatary na výber: zvieratká a pár ďalších, ktoré poznajú aj deti. */
export const AVATAR_EMOJI = [
  '🐻', '🦊', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🐶', '🐱', '🐰', '🐭',
  '🐷', '🐮', '🐔', '🐧', '🦉', '🦄', '🐢', '🐙', '🐳', '🦋', '🐞', '🌻',
  '⚽', '🎸', '🚀', '🌈', '⭐', '🍕', '🎨', '📚',
] as const;

/** Ako zobraziť avatar: zvolené emoji, inak prvé písmeno mena; farba zvolená, inak odvodená z mena. */
export function avatarLook(p: { display_name?: string | null; avatar_emoji?: string | null; avatar_color?: string | null } | null | undefined): {
  text: string;
  isEmoji: boolean;
  color: NoteColor;
} {
  const name = (p?.display_name ?? '?').trim() || '?';
  const color = (NOTE_COLORS as readonly string[]).includes(p?.avatar_color ?? '')
    ? (p!.avatar_color as NoteColor)
    : NOTE_COLORS[[...name].reduce((a, c) => a + c.codePointAt(0)!, 0) % NOTE_COLORS.length]!;
  if (p?.avatar_emoji) return { text: p.avatar_emoji, isEmoji: true, color };
  return { text: [...name][0]!.toUpperCase(), isEmoji: false, color };
}
