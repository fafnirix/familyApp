import type { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

import { asUser, createDb, createUser } from './harness';

let db: PGlite;
let mama: string; // admin
let otec: string; // dospelý
let dieta: string; // dieťa
let cudzi: string; // nie je v rodine
let familyId: string;

beforeAll(async () => {
  db = await createDb();
  mama = await createUser(db, 'Mama');
  otec = await createUser(db, 'Otec');
  dieta = await createUser(db, 'Miško');
  cudzi = await createUser(db, 'Cudzí');

  familyId = await asUser(db, mama, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(`select public.create_family('Novákovci') as id`);
    return rows[0]!.id;
  });

  const codes = await asUser(db, mama, async (tx) => {
    const { rows } = await tx.query<{ role: string; code: string }>(
      `insert into public.invitations (family_id, role) values ($1, 'adult'), ($1, 'child') returning role, code`,
      [familyId],
    );
    return Object.fromEntries(rows.map((r) => [r.role, r.code]));
  });
  await asUser(db, otec, (tx) => tx.query(`select public.accept_invitation($1)`, [codes.adult]));
  await asUser(db, dieta, (tx) => tx.query(`select public.accept_invitation($1)`, [codes.child]));
  pendingSnapshot = await asUser(db, dieta, async (tx) => ({
    families: (await tx.query(`select name from public.families`)).rows,
    members: (await tx.query(`select status from public.family_members`)).rows,
    messages: (await tx.query(`select * from public.messages`)).rows.length,
    canPost: false,
  }));
  pendingSnapshot.canPost = await asUser(db, dieta, (tx) =>
    tx.query(`insert into public.messages (family_id, body) values ($1, 'test')`, [familyId]),
  ).then(() => true, () => false);
  otecApprovesDieta = await asUser(db, otec, (tx) =>
    tx.query(`update public.family_members set status = 'active' where profile_id = $1`, [dieta]),
  ).then((r) => r.affectedRows ?? 0, () => -1);
  await asUser(db, mama, (tx) =>
    tx.query(`update public.family_members set status = 'active' where family_id = $1 and status = 'pending'`, [familyId]),
  );
}, 60_000);

let pendingSnapshot: { families: unknown[]; members: unknown[]; messages: number; canPost: boolean };
let otecApprovesDieta: number;

describe('schvaľovanie nových členov', () => {
  it('čakajúci člen vidí len názov rodiny a svoje členstvo', () => {
    expect(pendingSnapshot.families).toEqual([{ name: 'Novákovci' }]);
    expect(pendingSnapshot.members).toEqual([{ status: 'pending' }]);
    expect(pendingSnapshot.messages).toBe(0);
    expect(pendingSnapshot.canPost).toBe(false);
  });

  it('čakajúceho člena nemôže schváliť nikto okrem admina', () => {
    // otec ešte sám čakal, takže jeho pokus nesmie nič zmeniť
    expect(otecApprovesDieta).toBe(0);
  });

  it('admin dostane notifikáciu o žiadosti a schválenie sa zapíše', async () => {
    const outbox = await db.query<{ kind: string; recipient_ids: string[] }>(
      `select kind, recipient_ids from public.notification_outbox where kind = 'member_pending'`,
    );
    expect(outbox.rows).toHaveLength(2);
    expect(outbox.rows.every((r) => r.recipient_ids.length === 1 && r.recipient_ids[0] === mama)).toBe(true);
    const { rows } = await db.query<{ approved_by: string }>(`select approved_by from public.family_members where profile_id = $1`, [dieta]);
    expect(rows[0]?.approved_by).toBe(mama);
  });

  it('dospelý nemôže schváliť ďalšieho čakajúceho', async () => {
    const novy = await createUser(db, 'Babka');
    const code = await asUser(db, mama, async (tx) => {
      const { rows } = await tx.query<{ code: string }>(
        `insert into public.invitations (family_id, role) values ($1, 'adult') returning code`,
        [familyId],
      );
      return rows[0]!.code;
    });
    await asUser(db, novy, (tx) => tx.query(`select public.accept_invitation($1)`, [code.toLowerCase()]));
    const res = await asUser(db, otec, (tx) =>
      tx.query(`update public.family_members set status = 'active' where profile_id = $1`, [novy]),
    );
    expect(res.affectedRows).toBe(0);
    const ok = await asUser(db, mama, (tx) => tx.query(`delete from public.family_members where profile_id = $1`, [novy]));
    expect(ok.affectedRows).toBe(1);
  });
});

const fails = (p: Promise<unknown>) => expect(p).rejects.toThrow();

describe('rodina a členstvo', () => {
  it('registrácia vytvorí profil', async () => {
    const { rows } = await db.query<{ display_name: string }>(`select display_name from public.profiles where id = $1`, [dieta]);
    expect(rows[0]?.display_name).toBe('Miško');
  });

  it('pozvánky priradia správne roly', async () => {
    const { rows } = await asUser(db, dieta, (tx) =>
      tx.query<{ profile_id: string; role: string }>(`select profile_id, role from public.family_members`),
    );
    const roles = Object.fromEntries(rows.map((r) => [r.profile_id, r.role]));
    expect(roles).toEqual({ [mama]: 'admin', [otec]: 'adult', [dieta]: 'child' });
  });

  it('pozvánku nejde prijať s kódom, ktorý neexistuje', async () => {
    await fails(asUser(db, cudzi, (tx) => tx.query(`select public.accept_invitation('NEEXISTUJE')`)));
  });

  it('pozvánku nejde použiť dvakrát', async () => {
    const code = await asUser(db, mama, async (tx) => {
      const { rows } = await tx.query<{ code: string }>(
        `insert into public.invitations (family_id, role) values ($1, 'adult') returning code`,
        [familyId],
      );
      return rows[0]!.code;
    });
    await asUser(db, otec, (tx) => tx.query(`select public.accept_invitation($1)`, [code]));
    await fails(asUser(db, cudzi, (tx) => tx.query(`select public.accept_invitation($1)`, [code])));
  });

  it('cudzí nevidí rodinu ani jej členov', async () => {
    const res = await asUser(db, cudzi, async (tx) => ({
      families: (await tx.query(`select * from public.families`)).rows.length,
      members: (await tx.query(`select * from public.family_members`)).rows.length,
      profiles: (await tx.query(`select * from public.profiles where id <> $1`, [cudzi])).rows.length,
    }));
    expect(res).toEqual({ families: 0, members: 0, profiles: 0 });
  });

  it('dieťa ani dospelý nemôžu pozývať ani meniť roly', async () => {
    await fails(
      asUser(db, dieta, (tx) => tx.query(`insert into public.invitations (family_id, role) values ($1, 'admin')`, [familyId])),
    );
    await fails(
      asUser(db, otec, (tx) => tx.query(`insert into public.invitations (family_id, role) values ($1, 'adult')`, [familyId])),
    );
    const updated = await asUser(db, otec, (tx) =>
      tx.query(`update public.family_members set role = 'admin' where profile_id = $1`, [otec]),
    );
    expect(updated.affectedRows).toBe(0);
  });

  it('posledný admin sa nemôže degradovať', async () => {
    await fails(
      asUser(db, mama, (tx) =>
        tx.query(`update public.family_members set role = 'adult' where profile_id = $1 and family_id = $2`, [mama, familyId]),
      ),
    );
  });

  it('admin premenuje člena, iní nie a meno musí byť platné', async () => {
    const name = async () =>
      (await db.query<{ display_name: string }>(`select display_name from public.profiles where id = $1`, [dieta])).rows[0]!.display_name;
    await asUser(db, mama, (tx) => tx.query(`select public.rename_member($1, $2, '  Miško Malý ')`, [familyId, dieta]));
    expect(await name()).toBe('Miško Malý');
    await fails(asUser(db, otec, (tx) => tx.query(`select public.rename_member($1, $2, 'Iné')`, [familyId, dieta])));
    await fails(asUser(db, mama, (tx) => tx.query(`select public.rename_member($1, $2, '   ')`, [familyId, dieta])));
    await fails(asUser(db, mama, (tx) => tx.query(`select public.rename_member($1, $2, 'Cudzí 2')`, [familyId, cudzi])));
    expect(await name()).toBe('Miško Malý');
    await asUser(db, mama, (tx) => tx.query(`select public.rename_member($1, $2, 'Miško')`, [familyId, dieta]));
  });
});

describe('avatar', () => {
  it('každý si nastaví vlastný avatar, cudzí ani neplatnú farbu nie', async () => {
    await asUser(db, dieta, (tx) =>
      tx.query(`update public.profiles set avatar_emoji = '🦊', avatar_color = 'green' where id = $1`, [dieta]),
    );
    const seen = await asUser(db, mama, async (tx) => {
      const { rows } = await tx.query<{ avatar_emoji: string; avatar_color: string }>(
        `select avatar_emoji, avatar_color from public.profiles where id = $1`,
        [dieta],
      );
      return rows[0];
    });
    expect(seen).toEqual({ avatar_emoji: '🦊', avatar_color: 'green' });
    const changed = await asUser(db, otec, (tx) =>
      tx.query(`update public.profiles set avatar_emoji = '🐷' where id = $1`, [dieta]),
    );
    expect(changed.affectedRows).toBe(0);
    await fails(asUser(db, dieta, (tx) => tx.query(`update public.profiles set avatar_color = 'red' where id = $1`, [dieta])));
  });
});

describe('nástenka', () => {
  it('dieťa napíše odkaz, ale nepripne ho', async () => {
    await asUser(db, dieta, (tx) =>
      tx.query(`insert into public.messages (family_id, body) values ($1, 'Som u Petra')`, [familyId]),
    );
    await fails(
      asUser(db, dieta, (tx) =>
        tx.query(`insert into public.messages (family_id, body, pinned) values ($1, 'Dôležité!', true)`, [familyId]),
      ),
    );
  });

  it('dospelý pripne odkaz dieťaťa', async () => {
    const res = await asUser(db, otec, (tx) =>
      tx.query(`update public.messages set pinned = true where body = 'Som u Petra'`),
    );
    expect(res.affectedRows).toBe(1);
  });

  it('dieťa nezmaže cudzí odkaz', async () => {
    await asUser(db, mama, (tx) => tx.query(`insert into public.messages (family_id, body) values ($1, 'Večera o 18:00')`, [familyId]));
    const res = await asUser(db, dieta, (tx) => tx.query(`delete from public.messages where body = 'Večera o 18:00'`));
    expect(res.affectedRows).toBe(0);
  });

  it('cudzí nevidí ani nepíše odkazy', async () => {
    const { rows } = await asUser(db, cudzi, (tx) => tx.query(`select * from public.messages`));
    expect(rows).toHaveLength(0);
    await fails(
      asUser(db, cudzi, (tx) => tx.query(`insert into public.messages (family_id, body) values ($1, 'spam')`, [familyId])),
    );
  });
});

describe('nákupný zoznam', () => {
  let listId: string;

  it('dieťa nezaloží zoznam, dospelý áno', async () => {
    await fails(
      asUser(db, dieta, (tx) => tx.query(`insert into public.shopping_lists (family_id, name) values ($1, 'Hračky')`, [familyId])),
    );
    listId = await asUser(db, otec, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.shopping_lists (family_id, name) values ($1, 'Potraviny') returning id`,
        [familyId],
      );
      return rows[0]!.id;
    });
  });

  it('dieťa pridá a odškrtne položku, family_id sa doplní zo zoznamu', async () => {
    const item = await asUser(db, dieta, async (tx) => {
      const { rows } = await tx.query<{ id: string; family_id: string }>(
        `insert into public.shopping_items (list_id, name) values ($1, 'Mlieko') returning id, family_id`,
        [listId],
      );
      await tx.query(`update public.shopping_items set checked = true where id = $1`, [rows[0]!.id]);
      return rows[0]!;
    });
    expect(item.family_id).toBe(familyId);
    const { rows } = await db.query<{ checked_by: string }>(`select checked_by from public.shopping_items where id = $1`, [item.id]);
    expect(rows[0]?.checked_by).toBe(dieta);
  });

  it('cudzí nepridá položku ani s podvrhnutým family_id', async () => {
    await fails(
      asUser(db, cudzi, (tx) =>
        tx.query(`insert into public.shopping_items (list_id, family_id, name) values ($1, $2, 'Pivo')`, [listId, familyId]),
      ),
    );
  });
});

describe('adresát odkazu a farba úlohy', () => {
  it('odkaz pre konkrétneho člena vidí celá rodina', async () => {
    await asUser(db, mama, (tx) =>
      tx.query(`insert into public.messages (family_id, body, recipient_id) values ($1, 'Miško, nezabudni na desiatu', $2)`, [familyId, dieta]),
    );
    const seen = await asUser(db, otec, async (tx) =>
      (await tx.query<{ recipient_id: string }>(`select recipient_id from public.messages where body like 'Miško%'`)).rows,
    );
    expect(seen).toEqual([{ recipient_id: dieta }]);
  });

  it('adresát mimo rodiny neprejde, predvolene je odkaz pre všetkých', async () => {
    await fails(
      asUser(db, mama, (tx) =>
        tx.query(`insert into public.messages (family_id, body, recipient_id) values ($1, 'x', $2)`, [familyId, cudzi]),
      ),
    );
    const { rows } = await asUser(db, otec, (tx) =>
      tx.query<{ recipient_id: string | null }>(`insert into public.messages (family_id, body) values ($1, 'Pre všetkých') returning recipient_id`, [familyId]),
    );
    expect(rows[0]?.recipient_id).toBeNull();
  });

  it('úloha si pamätá farbu, neznáma farba neprejde', async () => {
    const { rows } = await asUser(db, mama, (tx) =>
      tx.query<{ color: string }>(`insert into public.tasks (family_id, title, color) values ($1, 'Vysávať', 'green') returning color`, [familyId]),
    );
    expect(rows[0]?.color).toBe('green');
    await fails(asUser(db, mama, (tx) => tx.query(`insert into public.tasks (family_id, title, color) values ($1, 'x', 'gold')`, [familyId])));
  });
});

describe('reakcie, farby a kúpené', () => {
  let messageId: string;
  let itemId: string;

  beforeAll(async () => {
    messageId = await asUser(db, otec, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.messages (family_id, body, color) values ($1, 'Kto ide do obchodu?', 'pink') returning id`,
        [familyId],
      );
      return rows[0]!.id;
    });
    itemId = await asUser(db, mama, async (tx) => {
      const { rows: l } = await tx.query<{ id: string }>(
        `insert into public.shopping_lists (family_id, name, color) values ($1, 'Drogéria', 'green') returning id`,
        [familyId],
      );
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.shopping_items (list_id, name) values ($1, 'Mydlo') returning id`,
        [l[0]!.id],
      );
      return rows[0]!.id;
    });
  });

  it('odkaz a zoznam si pamätajú farbu, neznáma farba neprejde', async () => {
    const { rows } = await db.query<{ color: string }>(`select color from public.messages where id = $1`, [messageId]);
    expect(rows[0]?.color).toBe('pink');
    await fails(
      asUser(db, otec, (tx) => tx.query(`insert into public.messages (family_id, body, color) values ($1, 'x', 'black')`, [familyId])),
    );
  });

  it('dieťa reaguje emoji aj textom, family_id sa doplní samo', async () => {
    const rows = await asUser(db, dieta, async (tx) => {
      await tx.query(`insert into public.reactions (message_id, emoji) values ($1, '👍')`, [messageId]);
      await tx.query(`insert into public.reactions (item_id, body) values ($1, 'Aké mydlo?')`, [itemId]);
      return (await tx.query<{ family_id: string }>(`select family_id from public.reactions`)).rows;
    });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.family_id === familyId)).toBe(true);
  });

  it('to isté emoji nejde pridať dvakrát a reakcia musí mať práve jeden cieľ', async () => {
    await fails(asUser(db, dieta, (tx) => tx.query(`insert into public.reactions (message_id, emoji) values ($1, '👍')`, [messageId])));
    await fails(
      asUser(db, dieta, (tx) =>
        tx.query(`insert into public.reactions (message_id, item_id, emoji) values ($1, $2, '🎉')`, [messageId, itemId]),
      ),
    );
  });

  it('cudzí reakcie nevidí ani nepridá', async () => {
    const seen = await asUser(db, cudzi, async (tx) => (await tx.query(`select * from public.reactions`)).rows.length);
    expect(seen).toBe(0);
    await fails(asUser(db, cudzi, (tx) => tx.query(`insert into public.reactions (message_id, emoji) values ($1, '😈')`, [messageId])));
  });

  it('dieťa nezmaže cudziu reakciu, dospelý áno', async () => {
    await asUser(db, mama, (tx) => tx.query(`insert into public.reactions (message_id, emoji) values ($1, '❤️')`, [messageId]));
    const deleted = await asUser(db, dieta, (tx) =>
      tx.query(`delete from public.reactions where author_id <> $1`, [dieta]),
    );
    expect(deleted.affectedRows ?? 0).toBe(0);
    const byAdult = await asUser(db, otec, (tx) => tx.query(`delete from public.reactions where body is not null`));
    expect(byAdult.affectedRows).toBe(1);
  });

  it('kúpené zapíše kto a kedy, podvrhnúť to nejde a odškrtnutie to zmaže', async () => {
    await asUser(db, otec, (tx) =>
      tx.query(`update public.shopping_items set checked = true, checked_by = $2 where id = $1`, [itemId, mama]),
    );
    type Bought = { checked_by: string | null; checked_at: string | null };
    let { rows } = await db.query<Bought>(`select checked_by, checked_at from public.shopping_items where id = $1`, [itemId]);
    expect(rows[0]?.checked_by).toBe(otec);
    expect(rows[0]?.checked_at).not.toBeNull();
    await asUser(db, dieta, (tx) => tx.query(`update public.shopping_items set checked_by = $2 where id = $1`, [itemId, dieta]));
    ({ rows } = await db.query<Bought>(`select checked_by, checked_at from public.shopping_items where id = $1`, [itemId]));
    expect(rows[0]?.checked_by).toBe(otec);
    await asUser(db, mama, (tx) => tx.query(`update public.shopping_items set checked = false where id = $1`, [itemId]));
    ({ rows } = await db.query<Bought>(`select checked_by, checked_at from public.shopping_items where id = $1`, [itemId]));
    expect(rows[0]).toEqual({ checked_by: null, checked_at: null });
  });

  it('zmazaním odkazu zmiznú aj jeho reakcie', async () => {
    await asUser(db, otec, (tx) => tx.query(`delete from public.messages where id = $1`, [messageId]));
    const { rows } = await db.query(`select * from public.reactions where message_id = $1`, [messageId]);
    expect(rows).toHaveLength(0);
  });
});

describe('úlohy', () => {
  it('dieťa vytvorí úlohu len sebe', async () => {
    await asUser(db, dieta, (tx) =>
      tx.query(`insert into public.tasks (family_id, title, assignee_id) values ($1, 'Úlohy do školy', $2)`, [familyId, dieta]),
    );
    await fails(
      asUser(db, dieta, (tx) =>
        tx.query(`insert into public.tasks (family_id, title, assignee_id) values ($1, 'Umy riad', $2)`, [familyId, otec]),
      ),
    );
  });

  it('dieťa označí pridelenú úlohu za hotovú, ale neschváli ju ani nezmení názov', async () => {
    const taskId = await asUser(db, mama, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.tasks (family_id, title, assignee_id, needs_approval) values ($1, 'Upratať izbu', $2, true) returning id`,
        [familyId, dieta],
      );
      return rows[0]!.id;
    });
    const done = await asUser(db, dieta, (tx) => tx.query(`update public.tasks set status = 'done' where id = $1`, [taskId]));
    expect(done.affectedRows).toBe(1);
    await fails(asUser(db, dieta, (tx) => tx.query(`update public.tasks set status = 'approved' where id = $1`, [taskId])));
    await fails(asUser(db, dieta, (tx) => tx.query(`update public.tasks set title = 'Nič' where id = $1`, [taskId])));
    const approved = await asUser(db, otec, (tx) => tx.query(`update public.tasks set status = 'approved' where id = $1`, [taskId]));
    expect(approved.affectedRows).toBe(1);
  });

  it('dieťa nemení úlohy pridelené iným', async () => {
    const taskId = await asUser(db, mama, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.tasks (family_id, title, assignee_id) values ($1, 'Zaplatiť elektrinu', $2) returning id`,
        [familyId, otec],
      );
      return rows[0]!.id;
    });
    const res = await asUser(db, dieta, (tx) => tx.query(`update public.tasks set status = 'done' where id = $1`, [taskId]));
    expect(res.affectedRows).toBe(0);
  });

  it('dospelý upraví názov, poznámku, termín aj priradenie', async () => {
    const taskId = await asUser(db, mama, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.tasks (family_id, title, assignee_id) values ($1, 'Kúpiť darček', $2) returning id`,
        [familyId, mama],
      );
      return rows[0]!.id;
    });
    const res = await asUser(db, otec, (tx) =>
      tx.query(
        `update public.tasks set title = 'Kúpiť darček babke', notes = 'do 50 €', due_at = now(), assignee_id = $2 where id = $1`,
        [taskId, otec],
      ),
    );
    expect(res.affectedRows).toBe(1);
    const { rows } = await db.query<{ title: string; assignee_id: string }>(`select title, assignee_id from public.tasks where id = $1`, [taskId]);
    expect(rows[0]).toEqual({ title: 'Kúpiť darček babke', assignee_id: otec });
  });

  it('dieťa upraví vlastnú úlohu, ale nepriradí ju inému a nepridá schvaľovanie', async () => {
    const taskId = await asUser(db, dieta, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(
        `insert into public.tasks (family_id, title, assignee_id) values ($1, 'Nacvičiť básničku', $2) returning id`,
        [familyId, dieta],
      );
      return rows[0]!.id;
    });
    const ok = await asUser(db, dieta, (tx) =>
      tx.query(`update public.tasks set title = 'Nacvičiť básničku na besiedku', notes = 'strana 12', due_at = now() where id = $1`, [taskId]),
    );
    expect(ok.affectedRows).toBe(1);
    await fails(asUser(db, dieta, (tx) => tx.query(`update public.tasks set assignee_id = $2 where id = $1`, [taskId, otec])));
    await fails(asUser(db, dieta, (tx) => tx.query(`update public.tasks set needs_approval = true where id = $1`, [taskId])));
  });
});

describe('notifikácie pre rodinu', () => {
  type Row = { kind: string; recipient_ids: string[]; payload: Record<string, string | null> };
  const last = async (kind: string) =>
    (await db.query<Row>(`select kind, recipient_ids, payload from public.notification_outbox where kind = $1 order by id desc limit 1`, [kind]))
      .rows[0];

  it('nová položka na nákup upozorní všetkých okrem toho, kto ju pridal', async () => {
    await asUser(db, dieta, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(`select id from public.shopping_lists where family_id = $1 limit 1`, [familyId]);
      await tx.query(`insert into public.shopping_items (list_id, name) values ($1, 'Čokoláda')`, [rows[0]!.id]);
    });
    const n = await last('shopping_item');
    expect(n?.payload.name).toBe('Čokoláda');
    expect(n?.payload.by).toBe('Miško');
    expect([...n!.recipient_ids].sort()).toEqual([mama, otec].sort());
  });

  it('nepridelená úloha upozorní ostatných, pridelená len adresáta', async () => {
    await asUser(db, otec, (tx) => tx.query(`insert into public.tasks (family_id, title) values ($1, 'Vyniesť smeti')`, [familyId]));
    const n = await last('task_new');
    expect(n?.payload.title).toBe('Vyniesť smeti');
    expect([...n!.recipient_ids].sort()).toEqual([mama, dieta].sort());
    await asUser(db, otec, (tx) =>
      tx.query(`insert into public.tasks (family_id, title, assignee_id) values ($1, 'Vyvenčiť psa', $2)`, [familyId, dieta]),
    );
    const a = await last('task_assigned');
    expect(a?.recipient_ids).toEqual([dieta]);
    expect((await last('task_new'))?.payload.title).toBe('Vyniesť smeti');
  });

  it('odkaz pre adresáta nesie jeho meno v notifikácii', async () => {
    await asUser(db, otec, (tx) =>
      tx.query(`insert into public.messages (family_id, body, recipient_id) values ($1, 'Volala babka', $2)`, [familyId, mama]),
    );
    const n = await last('message');
    expect(n?.payload.recipient_id).toBe(mama);
    expect(n?.payload.recipient).toBe('Mama');
    expect([...n!.recipient_ids].sort()).toEqual([mama, dieta].sort());
  });
});

describe('obrázky', () => {
  const path = (name: string) => `${familyId}/${name}`;

  it('člen rodiny nahrá a vidí obrázok svojej rodiny, cudzí nie', async () => {
    await asUser(db, dieta, (tx) =>
      tx.query(`insert into storage.objects (bucket_id, name) values ('attachments', $1)`, [path('miško.jpg')]),
    );
    const seen = await asUser(db, otec, async (tx) => (await tx.query(`select name from storage.objects`)).rows);
    expect(seen).toEqual([{ name: path('miško.jpg') }]);
    const stranger = await asUser(db, cudzi, async (tx) => (await tx.query(`select name from storage.objects`)).rows);
    expect(stranger).toHaveLength(0);
    await fails(
      asUser(db, cudzi, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('attachments', $1)`, [path('x.jpg')])),
    );
    await fails(
      asUser(db, dieta, (tx) => tx.query(`insert into storage.objects (bucket_id, name) values ('attachments', 'nie-uuid/x.jpg')`)),
    );
  });

  it('dieťa nezmaže cudzí obrázok, svoj áno; dospelý zmaže hocijaký', async () => {
    await asUser(db, mama, (tx) =>
      tx.query(`insert into storage.objects (bucket_id, name) values ('attachments', $1)`, [path('mama.jpg')]),
    );
    const childOther = await asUser(db, dieta, (tx) => tx.query(`delete from storage.objects where name = $1`, [path('mama.jpg')]));
    expect(childOther.affectedRows ?? 0).toBe(0);
    const childOwn = await asUser(db, dieta, (tx) => tx.query(`delete from storage.objects where name = $1`, [path('miško.jpg')]));
    expect(childOwn.affectedRows).toBe(1);
    const adult = await asUser(db, otec, (tx) => tx.query(`delete from storage.objects where name = $1`, [path('mama.jpg')]));
    expect(adult.affectedRows).toBe(1);
  });

  it('odkaz, úloha aj položka majú obrázok len z priečinka vlastnej rodiny', async () => {
    await asUser(db, mama, (tx) =>
      tx.query(`insert into public.messages (family_id, body, image_path) values ($1, 'Foto', $2)`, [familyId, path('a.jpg')]),
    );
    await asUser(db, mama, (tx) =>
      tx.query(`insert into public.tasks (family_id, title, image_path) values ($1, 'Opraviť toto', $2)`, [familyId, path('b.jpg')]),
    );
    await fails(
      asUser(db, mama, (tx) =>
        tx.query(`insert into public.messages (family_id, body, image_path) values ($1, 'Cudzie', $2)`, [familyId, `${crypto.randomUUID()}/c.jpg`]),
      ),
    );
    await asUser(db, mama, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(`select id from public.shopping_items where family_id = $1 limit 1`, [familyId]);
      await tx.query(`update public.shopping_items set image_path = $2 where id = $1`, [rows[0]!.id, path('d.jpg')]);
    });
  });
});

describe('prepojenie kalendára', () => {
  it('tajomstvo (token, ICS odkaz) nie je čitateľné z klienta', async () => {
    await db.query(
      `insert into public.calendar_connections (profile_id, provider, account_label, secret_encrypted)
       values ($1, 'google', 'mama@gmail.test', 'secret'), ($1, 'ics', 'iCloud Rodina', 'webcal-secret')`,
      [mama],
    );
    const own = await asUser(db, mama, (tx) => tx.query(`select provider, account_label from public.calendar_connections`));
    expect(own.rows).toHaveLength(2);
    await fails(asUser(db, mama, (tx) => tx.query(`select secret_encrypted from public.calendar_connections`)));
    const other = await asUser(db, otec, (tx) => tx.query(`select account_label from public.calendar_connections`));
    expect(other.rows).toHaveLength(0);
  });
});

describe('vlastné udalosti v kalendári', () => {
  const ev = (title: string) =>
    [familyId, title, '2026-12-24T17:00:00Z', '2026-12-24T19:00:00Z'] as const;
  const insert = `insert into public.calendar_events (family_id, title, starts_at, ends_at) values ($1, $2, $3, $4)`;

  it('dospelý pridá, upraví a zmaže vlastnú udalosť; vlastník sa doplní sám', async () => {
    await asUser(db, mama, (tx) => tx.query(insert, [...ev('Štedrá večera')]));
    const seen = await asUser(db, mama, (tx) =>
      tx.query<{ owner_id: string }>(`select owner_id from public.calendar_events where title = 'Štedrá večera'`),
    );
    expect(seen.rows).toEqual([{ owner_id: mama }]);
    const raw = await asUser(db, otec, (tx) => tx.query(`select id from public.calendar_events where title = 'Štedrá večera'`));
    expect(raw.rows).toHaveLength(0);
    const moved = await asUser(db, mama, (tx) =>
      tx.query(`update public.calendar_events set ends_at = '2026-12-24T20:00:00Z', owner_id = $1 where title = 'Štedrá večera'`, [otec]),
    );
    expect(moved.affectedRows).toBe(1);
    const owner = await db.query<{ owner_id: string }>(`select owner_id from public.calendar_events where title = 'Štedrá večera'`);
    expect(owner.rows[0]?.owner_id).toBe(mama);
  });

  it('cudziu udalosť nikto iný neupraví ani nezmaže, dieťa nepridá', async () => {
    const upd = await asUser(db, otec, (tx) => tx.query(`update public.calendar_events set title = 'X' where title = 'Štedrá večera'`));
    expect(upd.affectedRows).toBe(0);
    const del = await asUser(db, otec, (tx) => tx.query(`delete from public.calendar_events where title = 'Štedrá večera'`));
    expect(del.affectedRows).toBe(0);
    await fails(asUser(db, dieta, (tx) => tx.query(insert, [...ev('Párty')])));
    await fails(asUser(db, cudzi, (tx) => tx.query(insert, [...ev('Cudzia')])));
    await fails(asUser(db, otec, (tx) => tx.query(insert, [familyId, 'Zlá', '2026-12-24T19:00:00Z', '2026-12-24T17:00:00Z'])));
    const gone = await asUser(db, mama, (tx) => tx.query(`delete from public.calendar_events where title = 'Štedrá večera'`));
    expect(gone.affectedRows).toBe(1);
  });

  it('udalosť zo synchronizácie dostane vlastníka prepojenia a klient ju nemení', async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.calendar_sources (connection_id, family_id, external_calendar_id, name)
       select id, $1, 'cal-1', 'Mama' from public.calendar_connections where profile_id = $2 and provider = 'ics'
       returning id`,
      [familyId, mama],
    );
    await db.query(
      `insert into public.calendar_events (source_id, family_id, external_event_id, title, starts_at, ends_at)
       values ($1, $2, 'e1', 'Porada', '2026-12-22T08:00:00Z', '2026-12-22T09:00:00Z')`,
      [rows[0]!.id, familyId],
    );
    const ev1 = await db.query<{ owner_id: string }>(`select owner_id from public.calendar_events where title = 'Porada'`);
    expect(ev1.rows[0]?.owner_id).toBe(mama);
    await fails(asUser(db, mama, (tx) => tx.query(`update public.calendar_events set title = 'Y' where title = 'Porada'`)));
  });

  it('rodina vidí len zverejnené termíny a pod zverejneným názvom', async () => {
    const cal = (who: string) =>
      asUser(db, who, (tx) =>
        tx.query<{ title: string; owner_id: string }>(
          `select title, owner_id from public.family_calendar($1, '2026-12-01', '2027-01-01')`,
          [familyId],
        ),
      );
    expect((await cal(otec)).rows).toEqual([]);
    const shared = await asUser(db, mama, (tx) =>
      tx.query(`update public.calendar_events set shared = true, shared_title = 'Mama v práci' where title = 'Porada'`),
    );
    expect(shared.affectedRows).toBe(1);
    expect((await cal(otec)).rows).toEqual([{ title: 'Mama v práci', owner_id: mama }]);
    expect((await cal(dieta)).rows).toHaveLength(1);
    await fails(asUser(db, otec, (tx) => tx.query(`update public.calendar_events set shared = false where title = 'Porada'`)).then((r) => {
      if (r.affectedRows === 0) throw new Error('nezmenené');
    }));
    expect((await cal(cudzi)).rows).toEqual([]);
  });
});

describe('admin', () => {
  it('admin zmaže rodinu a s ňou všetky dáta', async () => {
    const res = await asUser(db, mama, (tx) => tx.query(`delete from public.families where id = $1`, [familyId]));
    expect(res.affectedRows).toBe(1);
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.messages`);
    expect(rows[0]?.n).toBe(0);
  });
});

describe('notifikácie', () => {
  it('nový odkaz a pridelená úloha sa zaradia do fronty, tajné tabuľky klient nečíta', async () => {
    const f = await asUser(db, mama, async (tx) => {
      const { rows } = await tx.query<{ id: string }>(`select public.create_family('Druhá rodina') as id`);
      return rows[0]!.id;
    });
    const before = (await db.query<{ n: number }>(`select count(*)::int n from public.notification_outbox`)).rows[0]!.n;
    await asUser(db, mama, (tx) => tx.query(`insert into public.messages (family_id, body) values ($1, 'Sama')`, [f]));
    const after = (await db.query<{ n: number }>(`select count(*)::int n from public.notification_outbox`)).rows[0]!.n;
    expect(after).toBe(before); // nikto iný v rodine nie je
    await fails(asUser(db, mama, (tx) => tx.query(`select * from public.notification_outbox`)));
    await fails(asUser(db, mama, (tx) => tx.query(`select * from public.child_login_codes`)));
  });
});
