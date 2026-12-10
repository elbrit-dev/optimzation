/* 2 Dec 2026 · the approvals look's small helpers: a person's / group's colour (the app's category colours, the
   same one for the same name every time) and their initials. */
const AV = ['var(--brand-fill)', 'var(--elbrit-navy-mid)', 'var(--elbrit-cyan-deep)', 'var(--elbrit-plum)', 'var(--elbrit-magenta)', 'var(--elbrit-violet)', 'var(--elbrit-green-deep)', 'var(--elbrit-red-deep)'];
export function avStyle(key) {
  let h = 0;
  for (const ch of String(key ?? '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { backgroundColor: AV[h % AV.length] };
}
export function initialsOf(name) {
  return String(name ?? '?')
    .replace(/^Dr\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}
export const reducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
