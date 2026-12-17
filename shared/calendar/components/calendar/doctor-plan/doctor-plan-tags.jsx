"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Pencil, Plus, Settings, Tag, Trash2, X } from "lucide-react";
import { cn } from "@calendar/lib/utils";
import { HIDE_SCROLL } from "./doctor-plan-parts";
import {
  DEFAULT_TAG_COLOR,
  FIXED_TAGS,
  HUES,
  MAX_TAG_LENGTH,
  TAG_COLORS,
  TINTS,
  cleanLabel,
  colorName,
  customKey,
  hsl,
  hueName,
} from "./doctorTags";

/* Step 5 of the reference: the tag row in the selection bar, the inline
   "New" tag form, the colour picker (six swatches, or any hue in three
   shades), and the "Your tags" sheet that lists, renames, recolours and
   removes your own tags. The logic and storage are in doctorTags.js. */

const RAINBOW =
  "conic-gradient(hsl(0, 75%, 80%), hsl(60, 75%, 80%), hsl(120, 75%, 80%), hsl(180, 75%, 80%), hsl(240, 75%, 80%), hsl(300, 75%, 80%), hsl(360, 75%, 80%))";
const SLIDER =
  "linear-gradient(to right, hsl(0, 75%, 70%), hsl(60, 75%, 70%), hsl(120, 75%, 70%), hsl(180, 75%, 70%), hsl(240, 75%, 70%), hsl(300, 75%, 70%), hsl(359, 75%, 70%))";

const inputBox =
  "h-11 min-w-0 flex-1 rounded-[10px] border border-[#9aa3b5] bg-white px-3 text-[16px] leading-[22px] text-[#1b2559] outline-none focus:border-[#1a4fd6]";
const iconBtn = "flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#374151] hover:bg-[#edeff3]";
const primaryBtn =
  "h-11 shrink-0 rounded-[10px] bg-[#1a4fd6] px-3.5 text-[14px] font-semibold leading-5 text-white disabled:opacity-50";

/* ---------- colour ---------- */

const Ring = ({ on, size, children }) => (
  <span
    aria-hidden
    className="flex rounded-full border-2 p-0.5"
    style={{ width: size, height: size, borderColor: on ? "#1a4fd6" : "transparent" }}
  >
    {children}
  </span>
);

/** The colour row: six swatches and "More", which opens any hue in three shades. */
function ColorPicker({ value, onChange, preview }) {
  const [more, setMore] = useState(false);
  const [hue, setHue] = useState(210);
  const [tint, setTint] = useState(1);
  const custom = String(value).startsWith("hsl(");
  const pickColor = hsl(hue, tint);

  return (
    <>
      <div role="radiogroup" aria-label="Tag colour" className="flex items-center gap-0.5">
        <span aria-hidden className="mr-1 shrink-0 text-[12px] font-semibold leading-4 text-[#6b7280]">
          Colour
        </span>
        {TAG_COLORS.map((c) => (
          <button
            key={c.bg}
            type="button"
            role="radio"
            aria-checked={c.bg === value}
            aria-label={`${c.name} tag colour`}
            onClick={() => {
              onChange(c.bg);
              setMore(false);
            }}
            className="flex h-11 w-10 shrink-0 items-center justify-center"
          >
            <Ring on={c.bg === value} size={28}>
              <span className="flex-1 rounded-full border border-[#9aa3b5]" style={{ background: c.bg }} />
            </Ring>
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={custom || more}
          aria-label="More colours"
          onClick={() => setMore((now) => !now)}
          className="flex h-11 w-10 shrink-0 items-center justify-center"
        >
          <Ring on={custom || more} size={28}>
            <span className="flex-1 rounded-full border border-[#9aa3b5]" style={{ background: custom ? value : RAINBOW }} />
          </Ring>
        </button>
      </div>

      {more && (
        <div role="group" aria-label="More colours" className="my-0.5 flex flex-col gap-2 rounded-xl border border-[#e4e7ec] bg-white p-2.5">
          <div className="flex items-center gap-2">
            <span
              aria-live="polite"
              className="max-w-[60%] truncate rounded-full px-3 py-[3px] text-[13px] font-semibold leading-[18px] text-[#1b2559]"
              style={{ background: pickColor }}
            >
              {preview || "Your tag"}
            </span>
            <span className="min-w-0 flex-1 text-right text-[12px] leading-4 text-[#6b7280]">
              {hueName(hue)} · {TINTS[tint].name}
            </span>
          </div>
          <div role="radiogroup" aria-label="Quick colours" className={cn(HIDE_SCROLL, "flex gap-0.5 overflow-x-auto")}>
            {HUES.map((x) => {
              const on = hueName(hue) === x.name;
              return (
                <button
                  key={x.name}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={x.name}
                  onClick={() => setHue(x.h)}
                  className="flex h-11 w-8 shrink-0 items-center justify-center"
                >
                  <span
                    aria-hidden
                    className="flex size-[26px] rounded-full border-2 p-0.5"
                    style={{ borderColor: on ? "#1b2559" : "transparent" }}
                  >
                    <span className="flex-1 rounded-full" style={{ background: hsl(x.h, 1) }} />
                  </span>
                </button>
              );
            })}
          </div>
          <div className="relative flex h-11 items-center">
            <span aria-hidden className="absolute inset-x-0 h-3.5 rounded-full" style={{ background: SLIDER }} />
            <input
              type="range"
              min="0"
              max="359"
              step="1"
              value={hue}
              onChange={(event) => setHue(Number(event.target.value))}
              aria-label={`Colour: ${hueName(hue)}`}
              className="relative m-0 h-11 w-full cursor-pointer appearance-none bg-transparent [&::-moz-range-thumb]:size-6 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-[#1b2559] [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:size-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[#1b2559] [&::-webkit-slider-thumb]:bg-white"
            />
          </div>
          <div role="radiogroup" aria-label="Shade" className="flex gap-1.5">
            {TINTS.map((t, n) => (
              <button
                key={t.name}
                type="button"
                role="radio"
                aria-checked={n === tint}
                aria-label={`${t.name} shade`}
                onClick={() => setTint(n)}
                className={cn(
                  "h-11 min-w-0 flex-1 rounded-[10px] border-2 px-1.5 text-[13px] leading-[18px] text-[#1b2559]",
                  n === tint ? "font-bold" : "font-medium"
                )}
                style={{ background: hsl(hue, n), borderColor: n === tint ? "#1a4fd6" : "#e4e7ec" }}
              >
                {t.name}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMore(false)}
              className="h-11 flex-1 rounded-[10px] border border-[#9aa3b5] bg-white text-[14px] font-semibold leading-5 text-[#1b2559]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(pickColor);
                setMore(false);
              }}
              className="h-11 flex-[1.4] rounded-[10px] bg-[#1a4fd6] text-[14px] font-semibold leading-5 text-white"
            >
              Use this colour
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- the tag row in the selection bar ---------- */

/**
 * options: [{ key, label, bg, all }] -- `all` when every picked doctor has it.
 * chosen: Set of keys picked to add. onCreate(label, bg) -> key (made and chosen).
 * removing: every chosen tag is already on all picked doctors, so it comes off.
 */
export function TagBar({ options, chosen, onChoose, onApply, applyAria, removing, onCreate, onManage }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [color, setColor] = useState(DEFAULT_TAG_COLOR);
  const inputRef = useRef(null);
  useEffect(() => {
    if (adding) inputRef.current?.focus();
  }, [adding]);

  const label = cleanLabel(text);
  const close = () => {
    setAdding(false);
    setText("");
  };
  const make = () => {
    if (!label) return;
    onCreate(label, color);
    close();
  };
  const n = chosen.size;

  return (
    <>
      <div className="flex items-center gap-1.5">
        <div
          role="group"
          aria-label="Choose tags, then press Add tag"
          className={cn(HIDE_SCROLL, "flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto")}
        >
          <span aria-hidden className="shrink-0 text-[12px] font-semibold leading-4 text-[#6b7280]">
            Tag
          </span>
          {options.map((t) => {
            const on = chosen.has(t.key);
            return (
              <button
                key={t.key}
                type="button"
                aria-pressed={on}
                aria-label={`${t.label}${on ? ", chosen" : ""}${t.all ? ", already on all selected doctors" : ""}`}
                onClick={() => onChoose(t.key)}
                className="flex h-11 shrink-0 items-center"
              >
                <span
                  className="flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-semibold leading-[18px]"
                  style={{
                    background: on ? "#1b2559" : t.all ? "#eaf0ff" : "#ffffff",
                    color: on ? "#ffffff" : "#1b2559",
                    borderColor: on ? "#1b2559" : t.all ? "#1a4fd6" : "#9aa3b5",
                  }}
                >
                  {on ? (
                    <Check aria-hidden className="size-3.5" strokeWidth={2.6} />
                  ) : (
                    <span aria-hidden className="size-2.5 rounded-full border border-[#9aa3b5]" style={{ background: t.bg }} />
                  )}
                  {t.label}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setAdding(true)}
            aria-label="Make a new tag"
            aria-expanded={adding}
            className="flex h-11 shrink-0 items-center"
          >
            <span className="flex h-8 items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-[#9aa3b5] bg-white px-2.5 text-[13px] font-semibold leading-[18px] text-[#1a4fd6]">
              <Plus aria-hidden className="size-3.5" strokeWidth={2.4} />
              New
            </span>
          </button>
        </div>
        <button
          type="button"
          onClick={onApply}
          disabled={!n}
          aria-label={applyAria}
          className={cn(
            "flex h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-[10px] border px-3 text-[13px] font-bold leading-[18px] disabled:opacity-50",
            removing ? "border-[#dc2626] bg-[#fee2e2] text-[#b91c1c]" : "border-[#1a4fd6] bg-[#eaf0ff] text-[#1a4fd6]"
          )}
        >
          <Tag aria-hidden className="size-3.5" strokeWidth={2.2} />
          {removing ? (n > 1 ? `Remove ${n} tags` : "Remove tag") : n > 1 ? `Add ${n} tags` : "Add tag"}
        </button>
        <button type="button" onClick={onManage} aria-label="Manage tags" aria-haspopup="dialog" className={iconBtn}>
          <Settings aria-hidden className="size-5" strokeWidth={1.8} />
        </button>
      </div>

      {adding && (
        <div className="flex flex-col gap-0.5">
          <div className="flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              value={text}
              maxLength={MAX_TAG_LENGTH}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  make();
                }
                if (event.key === "Escape") {
                  event.stopPropagation();
                  close();
                }
              }}
              aria-label={`Your own tag, up to ${MAX_TAG_LENGTH} letters`}
              placeholder="Your tag, e.g. Bring samples"
              className={inputBox}
            />
            <button type="button" onClick={close} aria-label="Cancel" className={iconBtn}>
              <X aria-hidden className="size-5" strokeWidth={1.8} />
            </button>
            <button type="button" onClick={make} disabled={!label} className={primaryBtn}>
              Create
            </button>
          </div>
          <ColorPicker value={color} onChange={setColor} preview={label} />
        </div>
      )}
    </>
  );
}

/* ---------- "Your tags" ---------- */

/** The tag sheet: the two company tags (fixed), your own tags with how many
    doctors carry each, and the box that creates a tag or renames one. */
export function TagManager({ tags, onClose }) {
  const [editing, setEditing] = useState("");
  const [text, setText] = useState("");
  const [color, setColor] = useState(DEFAULT_TAG_COLOR);
  const closeRef = useRef(null);
  const inputRef = useRef(null);
  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const label = cleanLabel(text);
  const reset = () => {
    setEditing("");
    setText("");
    setColor(DEFAULT_TAG_COLOR);
  };
  const save = () => {
    if (!label) return;
    if (editing) tags.edit(editing, label, color);
    else tags.create(label, color);
    reset();
  };
  const startEdit = (c) => {
    setEditing(c.label);
    setText(c.label);
    setColor(c.bg);
    inputRef.current?.focus();
  };

  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close tag settings"
        onClick={onClose}
        className="absolute inset-0 z-[4] bg-[#1b255966]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Your tags"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            onClose();
          }
        }}
        className="absolute inset-x-0 bottom-0 z-[5] flex max-h-[82%] flex-col rounded-t-[20px] bg-white shadow-[0_-8px_24px_#1b255933]"
      >
        <span aria-hidden className="mt-2 h-1 w-9 self-center rounded-full bg-[#9aa3b5]" />
        <div className="flex shrink-0 items-center py-0.5 pl-4 pr-1">
          <h3 className="m-0 flex-1 text-[16px] font-bold leading-[22px] text-[#1b2559]">Your tags</h3>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className={iconBtn}>
            <X aria-hidden className="size-5" strokeWidth={1.8} />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pb-4">
          <h4 className="m-0 mt-1 text-[12px] font-bold leading-4 text-[#6b7280]">In your tag bar</h4>
          {FIXED_TAGS.map((t) => (
            <div key={t.key} className="flex min-h-[52px] items-center gap-2.5 border-b border-[#edeff3] py-1">
              <span
                className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-semibold leading-[18px] text-[#1b2559]"
                style={{ background: t.bg }}
              >
                {t.label}
              </span>
              <span className="min-w-0 flex-1 text-[12px] leading-4 text-[#6b7280]">Company tag · {t.note}</span>
              <span aria-hidden className="shrink-0 text-[11px] leading-[14px] text-[#6b7280]">
                Fixed
              </span>
            </div>
          ))}
          {tags.custom.map((c) => {
            const n = tags.used(customKey(c.label));
            return (
              <div key={c.label} className="flex min-h-[52px] items-center gap-2.5 border-b border-[#edeff3] py-1">
                <span
                  className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-semibold leading-[18px] text-[#1b2559]"
                  style={{ background: c.bg }}
                >
                  {c.label}
                </span>
                <button
                  type="button"
                  onClick={() => startEdit(c)}
                  aria-label={`Edit ${c.label}`}
                  className="-mx-2 flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#1a4fd6]"
                >
                  <Pencil aria-hidden className="size-4" strokeWidth={2} />
                </button>
                <span className="min-w-0 flex-1 text-[12px] leading-4 text-[#6b7280]">
                  {editing === c.label
                    ? "Editing below"
                    : `${n === 0 ? "Not used yet" : `${n} ${n === 1 ? "doctor" : "doctors"} tagged`} · ${colorName(c.bg)}`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (editing === c.label) reset();
                    tags.drop(c.label);
                  }}
                  aria-label={`Remove tag ${c.label}`}
                  className="flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[#dc2626] hover:bg-[#fee2e2]"
                >
                  <Trash2 aria-hidden className="size-[18px]" strokeWidth={1.8} />
                </button>
              </div>
            );
          })}

          <div className="mt-2.5 flex items-center gap-1.5">
            <input
              ref={inputRef}
              type="text"
              value={text}
              maxLength={MAX_TAG_LENGTH}
              onChange={(event) => setText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  save();
                }
              }}
              aria-label={editing ? `Edit the name of ${editing}, up to ${MAX_TAG_LENGTH} letters` : `Create a tag, up to ${MAX_TAG_LENGTH} letters`}
              placeholder={editing ? "Tag name" : "Create a tag"}
              className={inputBox}
            />
            {editing && (
              <button type="button" onClick={reset} aria-label="Cancel editing" className={iconBtn}>
                <X aria-hidden className="size-5" strokeWidth={1.8} />
              </button>
            )}
            <button type="button" onClick={save} disabled={!label} className={primaryBtn}>
              {editing ? "Save" : "Create"}
            </button>
          </div>
          <div className="mt-0.5">
            <ColorPicker value={color} onChange={setColor} preview={label} />
          </div>
          <p className="m-0 mt-3 text-[11px] leading-[14px] text-[#6b7280]">
            Tags are kept on this device for now.
          </p>
        </div>
      </div>
    </>
  );
}
