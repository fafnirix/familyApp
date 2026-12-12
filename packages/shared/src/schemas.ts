import { z } from 'zod';

import { FAMILY_ROLES, NOTE_COLORS } from './types';

const trimmed = (max: number) => z.string().trim().min(1, 'Nesmie byť prázdne').max(max);

export const familyRoleSchema = z.enum(FAMILY_ROLES);

export const createFamilySchema = z.object({
  name: trimmed(80),
  timezone: z.string().default('Europe/Bratislava'),
});

export const messageInputSchema = z.object({
  body: trimmed(2000),
  pinned: z.boolean().default(false),
  color: z.enum(NOTE_COLORS).default('yellow'),
  recipient_id: z.uuid().nullable().default(null),
  expires_at: z.iso.datetime({ offset: true }).nullable().default(null),
});

export const shoppingItemInputSchema = z.object({
  name: trimmed(120),
  quantity: z.string().trim().max(40).nullable().default(null),
  category: z.string().trim().max(40).nullable().default(null),
});

export const taskInputSchema = z.object({
  title: trimmed(200),
  notes: z.string().trim().max(2000).nullable().default(null),
  assignee_id: z.uuid().nullable().default(null),
  due_at: z.iso.datetime({ offset: true }).nullable().default(null),
  needs_approval: z.boolean().default(false),
  color: z.enum(NOTE_COLORS).default('yellow'),
});

/** Detský účet: prezývka a 4 až 6-miestny PIN, bez e-mailu. */
export const childAccountSchema = z.object({
  nickname: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[\p{L}\p{N} _-]+$/u, 'Len písmená, číslice, medzera, - a _'),
  pin: z.string().regex(/^\d{4,6}$/, 'PIN má 4 až 6 číslic'),
  birth_year: z.number().int().min(2000).max(new Date().getFullYear()),
});

export type CreateFamilyInput = z.infer<typeof createFamilySchema>;
export type MessageInput = z.infer<typeof messageInputSchema>;
export type ShoppingItemInput = z.infer<typeof shoppingItemInputSchema>;
export type TaskInput = z.infer<typeof taskInputSchema>;
export type ChildAccountInput = z.infer<typeof childAccountSchema>;

export const reactionInputSchema = z.union([
  z.object({ emoji: z.string().min(1).max(16) }),
  z.object({ body: trimmed(500) }),
]);
export type ReactionInput = z.infer<typeof reactionInputSchema>;
