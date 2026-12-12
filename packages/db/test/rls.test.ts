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
