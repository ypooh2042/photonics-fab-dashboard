/**
 * The bound on the tone conversion's isolation gap, in micrometres.
 *
 * 변환 갭은 상항 20마이크로미터로 하자, 2026-12-13. The lab's working value is
 * 5 µm for SiN 300 nm, which docs/layout-design-rules.md section 7 holds as a
 * generation rule, so the owner's ceiling is four times the number anybody here
 * types.
 *
 * WHY A CEILING EXISTS AT ALL, BECAUSE NEITHER GATE IN FRONT OF IT CATCHES THIS.
 * The sidecar computes `region.sized(gap) − region` per layer, and that cost
 * scales with the polygon's vertex count rather than with the gap. So a designer
 * who types 5000 instead of 5 does not run out of the queue's deadline and does
 * not run out of allowance either: the conversion succeeds, and what it charges
 * them for is a layout holding a moat the size of a continent. (Mechanism, not
 * measured; nobody has run a 5000 µm conversion.)
 *
 * ITS OWN MODULE BECAUSE TWO SIDES READ IT AND ONE OF THEM IS A BROWSER. The
 * conversion's schema sits in layouts.ts, which imports `node:fs`, so a value
 * import of it from ToneConvertDialog.tsx would put a Node builtin in a client
 * bundle. Nothing here imports anything, so both the schema and the dialog read
 * the same symbol.
 */
export const MAX_ISOLATION_GAP_UM = 20;
