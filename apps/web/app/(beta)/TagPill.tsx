import { tagText } from "@/lib/beta/chip-tags";

/**
 * One tag as `# tag` in a rounded rectangle: `#~~ #~~ 형식으로 모서리둥근사각형`.
 *
 * `.layer-chip` on the pearl fill, which `.tag-pill` turns into a smaller
 * capsule with a solid control-border outline (`더 둥글하게 ... solidline ...
 * 더 작게`) without touching an exposure layer's chip. The flow list's pills,
 * which search, are chips/ChipTagLink.tsx and wear the same two.
 */
export default function TagPill({ tag }: { readonly tag: string }) {
  return <span className="layer-chip tag-pill">{tagText(tag)}</span>;
}
