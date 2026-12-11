/**
 * Project card colors — Lusion `data-color-*` mechanism, own palette.
 *
 * Mirrors Lusion's per-project triple (`data-color-bg` / `data-color-text` /
 * `data-color-shadow`, e.g. oryzo_ai `#1a1411 / #ffedd7 / 0.9` — handoff §4.3).
 * Values live in `src/assets/data/project-card-colors.json`, never in a .vue
 * file (project-rules §2.1).
 *
 * Palette note: these are NOT the projects' real brand colors. They are a
 * restrained stand-in palette built from the site's own replica blue (#1a2ffb
 * family) plus one muted accent per project, because the projects have no
 * published brand-color spec. See `~/workspace/personal-site-batch1/m4/LOG.md`.
 */

/** One project's color triple, mirroring Lusion's `data-color-*` attributes. */
export interface ProjectCardColors {
  /** Card cover / accent background color (hex). */
  bg: string
  /** Text color used on top of `bg` (hex). */
  text: string
  /** Shadow strength, 0–1 (Lusion stores this as a plain number, e.g. 0.9). */
  shadow: number
}

/** Color triples keyed by project id (`projects.json` `id`). */
export type ProjectCardColorMap = Record<string, ProjectCardColors>

/** Fallback triple (brand blue) when a project has no entry in the JSON. */
export const FALLBACK_CARD_COLORS: ProjectCardColors = {
  bg: '#1a2ffb',
  text: '#ffffff',
  shadow: 0.8
}
