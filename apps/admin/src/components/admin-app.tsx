"use client";

import {
  avatarLook,
  FAMILY_ROLES,
  LOCALES,
  NOTE_PALETTE,
  isAdult,
  type Family,
  type FamilyRole,
  type Invitation,
  type Locale,
} from "@family/shared";
import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import { setLocale, useI18n } from "@/lib/i18n";
import { configError, getSupabase } from "@/lib/supabase";

type Membership = { role: FamilyRole; family: Family };
type MemberRow = {
  profile_id: string;
  role: FamilyRole;
  status: "pending" | "active";
  joined_at: string;
  profile: { display_name: string; is_child_account: boolean; avatar_emoji: string | null; avatar_color: string | null } | null;
};
type ActivityRow = { id: number; action: string; entity: string; at: string; actor: { display_name: string } | null };

const button = "rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50";
const primary = `${button} bg-[#208AEF] text-white`;
const quiet = `${button} bg-black/5 dark:bg-white/10`;
const input = "rounded-lg border border-black/10 bg-transparent px-3 py-2 dark:border-white/20";

export function AdminApp() {
  const supabase = getSupabase();
  const { t, locale } = useI18n();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [supabase]);

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t("admin.title")}</h1>
        <div className="flex items-center gap-2">
          <select className={input} value={locale} onChange={(e) => setLocale(e.target.value as Locale)}>
            {(Object.keys(LOCALES) as Locale[]).map((code) => (
              <option key={code} value={code}>
                {LOCALES[code].name}
              </option>
            ))}
          </select>
          {session && (
            <button className={quiet} onClick={() => supabase.auth.signOut()}>
              {t("common.signOut")}
            </button>
          )}
        </div>
      </header>
      {configError && <p className="rounded-lg border border-red-500 p-3 text-sm text-red-600">{configError}</p>}
      {session === undefined ? null : session ? <Dashboard userId={session.user.id} /> : <SignIn />}
    </main>
  );
}

function SignIn() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { error } = await getSupabase().auth.signInWithPassword({ email, password });
    setError(error?.message ?? null);
  }

  return (
    <form onSubmit={submit} className="flex max-w-sm flex-col gap-3">
      <p className="text-sm opacity-70">{t("admin.signInHint")}</p>
      <input className={input} type="email" placeholder={t("signIn.email")} value={email} onChange={(e) => setEmail(e.target.value)} />
      <input
        className={input}
        type="password"
        placeholder={t("signIn.password")}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className={primary} disabled={!email || !password}>
        {t("signIn.submit")}
      </button>
    </form>
  );
}

function Dashboard({ userId }: { userId: string }) {
  const { t } = useI18n();
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    getSupabase()
      .from("family_members")
      .select("role, status, family:families(*)")
      .eq("profile_id", userId)
      .then(({ data }) => {
        const rows = ((data ?? []) as unknown as (Membership & { status: string })[]).filter(
          (m) => m.family && m.status === "active" && isAdult(m.role),
        );
        setMemberships(rows);
      });
  }, [userId]);

  if (!memberships) return null;
  if (memberships.length === 0) return <p>{t("admin.noFamilies")}</p>;

  const current = memberships.find((m) => m.family.id === selected) ?? memberships[0]!;

  return (
    <div className="flex flex-col gap-6">
      {memberships.length > 1 && (
        <select className={input} value={current.family.id} onChange={(e) => setSelected(e.target.value)}>
          {memberships.map((m) => (
            <option key={m.family.id} value={m.family.id}>
              {m.family.name}
            </option>
          ))}
        </select>
      )}
      <h2 className="text-xl font-semibold">{current.family.name}</h2>
      {current.role !== "admin" && <p className="text-sm opacity-70">{t("admin.readOnly")}</p>}
      <FamilyPanel key={current.family.id} family={current.family} isAdmin={current.role === "admin"} userId={userId} />
    </div>
  );
}

type FamilyData = { members: MemberRow[]; invitations: Invitation[]; activity: ActivityRow[]; error: string | null };

async function fetchFamilyData(familyId: string, isAdmin: boolean): Promise<FamilyData> {
  const supabase = getSupabase();
  const [m, i, a] = await Promise.all([
    supabase
      .from("family_members")
      .select("profile_id, role, status, joined_at, profile:profiles!family_members_profile_id_fkey(display_name, is_child_account, avatar_emoji, avatar_color)")
      .eq("family_id", familyId)
      .order("joined_at"),
    isAdmin
      ? supabase
          .from("invitations")
          .select("*")
          .eq("family_id", familyId)
          .is("used_by", null)
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] as Invitation[], error: null }),
    supabase
      .from("activity_log")
      .select("id, action, entity, at, actor:profiles(display_name)")
      .eq("family_id", familyId)
      .order("at", { ascending: false })
      .limit(20),
  ]);
  return {
    members: (m.data ?? []) as unknown as MemberRow[],
    invitations: (i.data ?? []) as Invitation[],
    activity: (a.data ?? []) as unknown as ActivityRow[],
    error: m.error?.message ?? i.error?.message ?? a.error?.message ?? null,
  };
}

/** Okrúhly avatar člena: zvolené emoji na farebnom pozadí, inak iniciála. */
function AvatarBadge({ profile }: { profile: MemberRow["profile"] }) {
  const look = avatarLook(profile);
  const palette = NOTE_PALETTE[look.color];
  return (
    <span
      aria-hidden
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
      style={{ backgroundColor: look.isEmoji ? palette.bg : palette.accent }}>
      {look.text}
    </span>
  );
}

function FamilyPanel({ family, isAdmin, userId }: { family: Family; isAdmin: boolean; userId: string }) {
  const { t, intl } = useI18n();
  const supabase = getSupabase();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [inviteRole, setInviteRole] = useState<FamilyRole>("adult");
  const [error, setError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  const load = useCallback(() => fetchFamilyData(family.id, isAdmin), [family.id, isAdmin]);
  const apply = useCallback((d: FamilyData) => {
    setMembers(d.members);
    setInvitations(d.invitations);
    setActivity(d.activity);
    setError(d.error);
  }, []);

  useEffect(() => {
    let active = true;
    load().then((d) => active && apply(d));
    return () => {
      active = false;
    };
  }, [load, apply]);

  async function run(p: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await p;
    const d = await load();
    apply(d);
    if (error) setError(error.message);
    return !error;
  }

  async function saveName() {
    if (!renaming || !renaming.name.trim()) return;
    const ok = await run(
      supabase.rpc("rename_member", { fid: family.id, member: renaming.id, new_name: renaming.name.trim() }),
    );
    if (ok) setRenaming(null);
  }

  return (
    <div className="flex flex-col gap-8">
      {error && <p className="text-sm text-red-600">{error}</p>}

      {isAdmin && members.some((m) => m.status === "pending") && (
        <section className="flex flex-col gap-3 rounded-xl border border-amber-400/60 p-4">
          <h3 className="text-lg font-semibold">{t("admin.pendingTitle")}</h3>
          {members
            .filter((m) => m.status === "pending")
            .map((m) => (
              <div key={m.profile_id} className="flex items-center justify-between gap-2">
                <span>
                  {m.profile?.display_name ?? "?"} · {t(`role.${m.role}`)}
                </span>
                <span className="flex gap-2">
                  <button
                    className={primary}
                    onClick={() =>
                      run(
                        supabase
                          .from("family_members")
                          .update({ status: "active" })
                          .eq("family_id", family.id)
                          .eq("profile_id", m.profile_id),
                      )
                    }>
                    {t("family.approve")}
                  </button>
                  <button
                    className={quiet}
                    onClick={() =>
                      run(supabase.from("family_members").delete().eq("family_id", family.id).eq("profile_id", m.profile_id))
                    }>
                    {t("family.reject")}
                  </button>
                </span>
              </div>
            ))}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h3 className="text-lg font-semibold">{t("admin.members")}</h3>
        <table className="w-full text-left text-sm">
          <thead className="opacity-60">
            <tr>
              <th className="py-2">{t("admin.name")}</th>
              <th>{t("admin.role")}</th>
              <th>{t("admin.joined")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {members
              .filter((m) => m.status === "active")
              .map((m) => (
              <tr key={m.profile_id} className="border-t border-black/10 dark:border-white/10">
                <td className="py-2">
                  {renaming?.id === m.profile_id ? (
                    <form
                      className="flex gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveName();
                      }}>
                      <input
                        className={input}
                        autoFocus
                        maxLength={60}
                        value={renaming.name}
                        onChange={(e) => setRenaming({ id: m.profile_id, name: e.target.value })}
                        onKeyDown={(e) => e.key === "Escape" && setRenaming(null)}
                      />
                      <button type="submit" className={primary} disabled={!renaming.name.trim()}>
                        {t("admin.save")}
                      </button>
                      <button type="button" className={quiet} onClick={() => setRenaming(null)}>
                        {t("admin.cancel")}
                      </button>
                    </form>
                  ) : (
                    <span className="flex items-center gap-2">
                      <AvatarBadge profile={m.profile} />
                      {m.profile?.display_name ?? "?"}
                      {isAdmin && (
                        <button
                          className={quiet}
                          title={t("admin.rename")}
                          aria-label={t("admin.rename")}
                          onClick={() => setRenaming({ id: m.profile_id, name: m.profile?.display_name ?? "" })}>
                          ✏️
                        </button>
                      )}
                    </span>
                  )}
                </td>
                <td>
                  {isAdmin ? (
                    <select
                      className={input}
                      value={m.role}
                      onChange={(e) =>
                        run(
                          supabase
                            .from("family_members")
                            .update({ role: e.target.value })
                            .eq("family_id", family.id)
                            .eq("profile_id", m.profile_id),
                        )
                      }>
                      {FAMILY_ROLES.filter((r) => r !== "child").map((r) => (
                        <option key={r} value={r}>
                          {t(`role.${r}`)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    t(`role.${m.role}`)
                  )}
                </td>
                <td>{new Date(m.joined_at).toLocaleDateString(intl)}</td>
                <td className="text-right">
                  {isAdmin && m.profile_id !== userId && (
                    <button
                      className={quiet}
                      onClick={() =>
                        run(supabase.from("family_members").delete().eq("family_id", family.id).eq("profile_id", m.profile_id))
                      }>
                      {t("admin.remove")}
                    </button>
                  )}
                </td>
              </tr>
              ))}
          </tbody>
        </table>
      </section>

      {isAdmin && (
        <section className="flex flex-col gap-3">
          <h3 className="text-lg font-semibold">{t("admin.invitations")}</h3>
          <div className="flex gap-2">
            <select className={input} value={inviteRole} onChange={(e) => setInviteRole(e.target.value as FamilyRole)}>
              {FAMILY_ROLES.filter((r) => r !== "child").map((r) => (
                <option key={r} value={r}>
                  {t(`role.${r}`)}
                </option>
              ))}
            </select>
            <button
              className={primary}
              onClick={() => run(supabase.from("invitations").insert({ family_id: family.id, role: inviteRole }))}>
              {t("admin.invite")}
            </button>
          </div>
          {invitations.length === 0 ? (
            <p className="text-sm opacity-60">{t("admin.noInvitations")}</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="opacity-60">
                <tr>
                  <th className="py-2">{t("admin.code")}</th>
                  <th>{t("admin.role")}</th>
                  <th>{t("admin.expires")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {invitations.map((i) => (
                  <tr key={i.id} className="border-t border-black/10 dark:border-white/10">
                    <td className="py-2 font-mono">{i.code}</td>
                    <td>{t(`role.${i.role}`)}</td>
                    <td>{new Date(i.expires_at).toLocaleString(intl)}</td>
                    <td className="text-right">
                      <button className={quiet} onClick={() => run(supabase.from("invitations").delete().eq("id", i.id))}>
                        {t("common.delete")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h3 className="text-lg font-semibold">{t("admin.activity")}</h3>
        {activity.length === 0 ? (
          <p className="text-sm opacity-60">{t("admin.noActivity")}</p>
        ) : (
          <ul className="text-sm">
            {activity.map((a) => (
              <li key={a.id} className="border-t border-black/10 py-2 dark:border-white/10">
                {new Date(a.at).toLocaleString(intl)} · {a.actor?.display_name ?? "?"} · {a.action} {a.entity}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
