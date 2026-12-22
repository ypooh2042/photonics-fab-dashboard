"use client";

import Link from "next/link";
import { tagSearchHref, tagText } from "@/lib/beta/chip-tags";
import { useTagSearch } from "./ChipTagFilter";

/**
 * A flow's tag on the list, which searches the list for itself.
 *
 * A press fills the search box in place rather than navigating, so the list
 * narrows the way typing does. The href stays for a new tab and a copied link.
 */
export default function ChipTagLink({ tag }: { readonly tag: string }) {
  const search = useTagSearch();
  return (
    <Link
      className="layer-chip tag-pill"
      href={tagSearchHref(tag)}
      onClick={(event) => {
        if (
          search === null ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        search(tag);
      }}
    >
      {tagText(tag)}
    </Link>
  );
}
