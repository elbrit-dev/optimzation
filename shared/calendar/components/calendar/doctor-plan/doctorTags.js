"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LOGGED_IN_USER } from "@calendar/components/auth/calendar-users";
import { erpInsert, erpList, erpNow, erpUpdate } from "@calendar/lib/erp/erpRest";

/* Doctor tags on the Doctor visits sheet (Planner, step 5 of the reference).

   Three kinds, all shown as the same coloured pill:
   - FIXED: Urgent (doctors not planned yet) and Collect POB (any doctor).
     Company tags: everyone has them, nobody renames or removes them.
   - CUSTOM: tags the manager makes, with a colour (a swatch or any hue and
     shade). Kept as "c:<label>" so they never clash with a fixed key.
   - MARKS: what the sheet already knows -- Asked to plan, You join, Added by
     you. Shown and filtered like tags, never stored.

   STORAGE. ERP's "Doctor Tag" doctype is the only copy (17 Dec 2026): one
   record per doctor, BE seat and tag, the same records the Doctor page shows,
   so the whole team sees them on any device. Nothing is kept in the browser.
   A card is seat:doctor, so a doctor on two seats is tagged for each BE apart.
   A custom tag made but not yet put on any doctor lives only while the sheet
   is open: a tag is its records. */

export const FIXED_TAGS = [
  { key: "urgent", label: "Urgent", bg: "#fee2e2", needOnly: true, note: "For doctors not yet planned" },
  { key: "pob", label: "Collect POB", bg: "#dcfce7", needOnly: false, note: "For any doctor" },
];
export const MARK_TAGS = [
  { key: "asked", label: "Asked to plan", bg: "#fde68a" },
  { key: "join", label: "You join", bg: "#eaf0ff" },
  { key: "added", label: "Added by you", bg: "#dcfce7" },
];

export const TAG_COLORS = [
  { bg: "#eaf0ff", name: "Blue" },
  { bg: "#dcfce7", name: "Green" },
  { bg: "#fde68a", name: "Amber" },
  { bg: "#fee2e2", name: "Red" },
  { bg: "#d7f0f0", name: "Teal" },
  { bg: "#edeff3", name: "Grey" },
];
export const DEFAULT_TAG_COLOR = TAG_COLORS[0].bg;
export const TINTS = [
  { name: "Light", l: 92 },
  { name: "Medium", l: 84 },
  { name: "Strong", l: 76 },
];
export const HUES = [
  ["Red", 0], ["Orange", 25], ["Yellow", 50], ["Lime", 90], ["Green", 135],
  ["Teal", 170], ["Sky", 195], ["Blue", 220], ["Indigo", 245], ["Pink", 330],
].map(([name, h]) => ({ name, h }));
export const hsl = (h, tint) => `hsl(${h}, 75%, ${TINTS[tint].l}%)`;
const hueDist = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
export const hueName = (h) => HUES.reduce((best, x) => (hueDist(x.h, h) < hueDist(best.h, h) ? x : best)).name;
export const colorName = (bg) =>
  TAG_COLORS.find((c) => c.bg === bg)?.name ?? (String(bg).startsWith("hsl(") ? "Custom" : "Grey");

export const MAX_TAG_LENGTH = 24;
export const cleanLabel = (text) => String(text ?? "").replace(/\s+/g, " ").slice(0, MAX_TAG_LENGTH).trim();
export const customKey = (label) => `c:${label}`;
export const isCustomKey = (key) => key.startsWith("c:");

/* ---------- ERP ---------- */

const DOCTYPE = "Doctor Tag";
const LIVE = ["Open", "To confirm"];
const FIELDS = ["name", "doctor", "be_seat", "tag", "tag_label", "tag_color", "status"];
const FIXED_KEYS = new Set(FIXED_TAGS.map((t) => t.key));
// the Doctor page's own kinds, shown there; this sheet works them out itself
const PAGE_ONLY = new Set(["asked", "join"]);

const cardOf = (r) => `${r.be_seat}:${r.doctor}`;
const keyOf = (r) => (FIXED_KEYS.has(r.tag) ? r.tag : customKey(r.tag_label || r.tag));
const me = () => LOGGED_IN_USER.email || "";

/** records -> { custom, map: { card: [key] }, recs: { "card|key": record name } } */
function fromRecords(records, extraCustom = []) {
  const map = {};
  const recs = {};
  const custom = new Map(extraCustom.map((c) => [c.label, c]));
  records.forEach((r) => {
    if (!r.doctor || !r.be_seat || PAGE_ONLY.has(r.tag)) return;
    const key = keyOf(r);
    const card = cardOf(r);
    map[card] = [...new Set([...(map[card] ?? []), key])];
    recs[`${card}|${key}`] = r.name;
    if (!FIXED_KEYS.has(r.tag)) {
      const label = r.tag_label || r.tag;
      if (!custom.has(label)) custom.set(label, { label, bg: r.tag_color || DEFAULT_TAG_COLOR });
    }
  });
  return { custom: [...custom.values()], map, recs };
}

const EMPTY = Object.freeze({ custom: [], map: {}, recs: {} });

const close = (name) =>
  erpUpdate(DOCTYPE, name, { status: "Removed", closed_by: me() || undefined, closed_on: erpNow(), close_reason: "Removed" });

/* ---------- the hook ---------- */

/**
 * The tags on the sheet's doctors, read from and written to ERP.
 * -> { custom, info(key), stored(cardKey), add(cardKeys, keys) -> added,
 *      remove(added), create(label, bg), edit(oldLabel, label, bg),
 *      drop(label), used(key), loading, problem }
 * Every change shows at once and is written to ERP; a write ERP refuses is
 * taken back and `problem` says why. `added` is the [cardKey, key] pairs
 * add() really put on, so its undo takes off only those.
 */
export function useDoctorTags(open) {
  const [state, setState] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState("");
  const latest = useRef(EMPTY);
  const set = useCallback((value) => {
    latest.current = value;
    setState(value);
  }, []);

  // Read on every open: ERP is the only copy, so another device's or a
  // colleague's tags come in each time.
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const rows = (await erpList(DOCTYPE, FIELDS, [["status", "in", LIVE]])) ?? [];
      set(fromRecords(rows, latest.current.custom.filter((c) => !Object.values(latest.current.map).some((k) => k.includes(customKey(c.label))))));
      setProblem("");
    } catch (e) {
      setProblem(e.missing ? "Tags can't be used: this ERP has no Doctor Tag table." : e.message);
    } finally {
      setLoading(false);
    }
  }, [set]);
  useEffect(() => {
    if (open) reload();
  }, [open, reload]);

  /* Show `next` now, run `write`, and on failure go back and reload from ERP. */
  const change = useCallback(
    async (next, write) => {
      const before = latest.current;
      set(next);
      try {
        const saved = await write();
        if (saved) set({ ...latest.current, recs: { ...latest.current.recs, ...saved } });
        setProblem("");
      } catch (e) {
        set(before);
        setProblem(`Tags not saved: ${e.message}`);
        reload();
      }
    },
    [set, reload]
  );

  const colorOf = useMemo(() => new Map(state.custom.map((c) => [c.label, c.bg])), [state.custom]);
  const info = useCallback(
    (key) => {
      if (isCustomKey(key)) {
        const label = key.slice(2);
        return { key, label, bg: colorOf.get(label) ?? "#edeff3", custom: true };
      }
      return FIXED_TAGS.find((t) => t.key === key) ?? MARK_TAGS.find((t) => t.key === key) ?? null;
    },
    [colorOf]
  );

  const stored = useCallback((cardKey) => state.map[cardKey] ?? [], [state.map]);

  const add = useCallback(
    (cardKeys, keys) => {
      const now = latest.current;
      const added = [];
      cardKeys.forEach((card) =>
        keys.forEach((key) => {
          if (!(now.map[card] ?? []).includes(key)) added.push([card, key]);
        })
      );
      if (!added.length) return added;
      const map = { ...now.map };
      added.forEach(([card, key]) => {
        map[card] = [...new Set([...(map[card] ?? []), key])];
      });
      const tagOf = (key) => {
        const t = isCustomKey(key) ? { key, label: key.slice(2), bg: colorOf.get(key.slice(2)) ?? DEFAULT_TAG_COLOR } : FIXED_TAGS.find((x) => x.key === key);
        return { tag: key, tag_label: t?.label ?? key, tag_color: t?.bg ?? DEFAULT_TAG_COLOR };
      };
      change({ ...now, map }, async () => {
        const saved = {};
        for (const [card, key] of added) {
          const at = card.indexOf(":");
          const doc = await erpInsert(DOCTYPE, {
            doctor: card.slice(at + 1),
            be_seat: card.slice(0, at),
            ...tagOf(key),
            status: "Open",
            tagged_by: me() || undefined,
            tagged_by_name: LOGGED_IN_USER.name || undefined,
            tagged_by_employee: LOGGED_IN_USER.id ? String(LOGGED_IN_USER.id) : undefined,
            tagged_on: erpNow(),
          });
          saved[`${card}|${key}`] = doc?.name;
        }
        return saved;
      });
      return added;
    },
    [change, colorOf]
  );

  const remove = useCallback(
    (pairs) => {
      const now = latest.current;
      const map = { ...now.map };
      const names = [];
      pairs.forEach(([card, key]) => {
        const kept = (map[card] ?? []).filter((k) => k !== key);
        if (kept.length) map[card] = kept;
        else delete map[card];
        const name = now.recs[`${card}|${key}`];
        if (name) names.push(name);
      });
      change({ ...now, map }, async () => {
        for (const name of names) await close(name);
      });
    },
    [change]
  );

  // A new tag: kept while the sheet is open, saved with its first doctor.
  const create = useCallback(
    (rawLabel, bg) => {
      const label = cleanLabel(rawLabel);
      if (!label) return null;
      const now = latest.current;
      if (!now.custom.some((c) => c.label === label)) set({ ...now, custom: [...now.custom, { label, bg: bg || DEFAULT_TAG_COLOR }] });
      return customKey(label);
    },
    [set]
  );

  // Renaming or recolouring moves every record that carries the tag.
  const edit = useCallback(
    (old, rawLabel, bg) => {
      const label = cleanLabel(rawLabel);
      if (!label) return;
      const now = latest.current;
      const color = bg || now.custom.find((c) => c.label === old)?.bg || DEFAULT_TAG_COLOR;
      const custom = now.custom
        .map((c) => (c.label === old ? { label, bg: color } : c))
        .filter((c, n, all) => all.findIndex((x) => x.label === c.label) === n);
      const from = customKey(old);
      const to = customKey(label);
      const map = {};
      const recs = {};
      Object.entries(now.map).forEach(([card, keys]) => {
        map[card] = [...new Set(keys.map((k) => (k === from ? to : k)))];
      });
      const names = [];
      Object.entries(now.recs).forEach(([ck, name]) => {
        const [card, key] = [ck.slice(0, ck.lastIndexOf("|")), ck.slice(ck.lastIndexOf("|") + 1)];
        if (key === from) {
          recs[`${card}|${to}`] = name;
          names.push(name);
        } else recs[ck] = name;
      });
      change({ custom, map, recs }, async () => {
        for (const name of names) await erpUpdate(DOCTYPE, name, { tag: to, tag_label: label, tag_color: color });
      });
    },
    [change]
  );

  const drop = useCallback(
    (label) => {
      const now = latest.current;
      const key = customKey(label);
      const map = {};
      Object.entries(now.map).forEach(([card, keys]) => {
        const kept = keys.filter((k) => k !== key);
        if (kept.length) map[card] = kept;
      });
      const names = Object.entries(now.recs)
        .filter(([ck]) => ck.endsWith(`|${key}`))
        .map(([, name]) => name);
      const recs = Object.fromEntries(Object.entries(now.recs).filter(([ck]) => !ck.endsWith(`|${key}`)));
      change({ custom: now.custom.filter((c) => c.label !== label), map, recs }, async () => {
        for (const name of names) await close(name);
      });
    },
    [change]
  );

  const used = useCallback(
    (key) => Object.values(state.map).reduce((n, keys) => n + (keys.includes(key) ? 1 : 0), 0),
    [state.map]
  );

  return { custom: state.custom, info, stored, add, remove, create, edit, drop, used, loading, problem };
}
