"use client";

import { createContext, useCallback, useContext, useState } from "react";

/**
 * Which one row of the chip listing has its delete armed, held by the list
 * rather than by each row.
 *
 * D32. Every row rendered its own copy of `ChipRowControls` and that component
 * held the armed state, so arming A and then pressing B left both open: two
 * identical red warnings on one page and two `삭제 확인` buttons whose visible
 * text is the same four characters, distinguishable only by which row they sit
 * in. Nothing was destroyed by the second press, which the ledger measured and
 * said, but two open questions whose confirm buttons read the same four
 * characters is a page that asks the reader to tell them apart by position
 * alone. That nobody has yet pressed the wrong one is not a measurement, and
 * the shape is the one worth removing. The admin catalog has kept one
 * armed id per section from the start; this is the same grammar, and the
 * listing was the only one of the two lists that deviated.
 *
 * A PROVIDER AND NOT A CLIENT LIST, which is the measurement that changes the
 * ledger's own verdict. That row priced the fix as wrapping the whole listing
 * in a client component, and on that price declined it. A client component
 * accepting `children` is not that: `node_modules/next/dist/docs/01-app/
 * 01-getting-started/05-server-and-client-components.md` is explicit that
 * "Server Components are rendered on the server ahead of time, even when passed
 * as props to Client Components", so `page.tsx` stays a server component, every
 * row's name and facts are still server-rendered HTML, and what crosses the
 * boundary is one number.
 *
 * ONE VALUE AND NOT AN ID BESIDE A FLAG. The phase travels with the id, so a
 * row's own state is a total function of this one value and there is no fourth
 * combination to represent: `deleting` without `armed` cannot be spelled. That
 * is the rule `ChipRowControls` already stated for its local union, kept while
 * the union moves up to the list that actually owns it.
 */
export interface Arming {
  readonly chipId: number;
  /** `armed` is waiting for the second press; `deleting` is the request in flight. */
  readonly phase: "armed" | "deleting";
}

interface ArmedChipValue {
  readonly arming: Arming | null;
  readonly setArming: (next: Arming | null) => void;
}

/**
 * Nothing armed, for a row rendered outside the provider.
 *
 * `setArming` does nothing rather than throwing, because the fallback's whole
 * job is to keep such a row readable: it draws its can, the press does not open
 * a question, and no page on this surface is in that state today.
 */
const ArmedChipContext = createContext<ArmedChipValue>({ arming: null, setArming: () => {} });

export function useArmedChip(): ArmedChipValue {
  return useContext(ArmedChipContext);
}

export default function ArmedChip({ children }: { readonly children: React.ReactNode }) {
  const [arming, setArming] = useState<Arming | null>(null);

  /**
   * A DELETE IN FLIGHT CANNOT BE INTERRUPTED BY ANOTHER ROW, which is the one
   * rule moving this state up the tree made necessary. Holding it per row, the
   * rows were independent and the question could not arise. Holding one value,
   * pressing B's can while A's request is in the air used to write `{B, armed}`
   * over `{A, deleting}`, which did two wrong things at once: A's row went back
   * to idle with its can live while its own delete was still running, and A's
   * eventual refusal wrote `{A, armed}` back over B, closing a question B's
   * reader had opened and never answered.
   *
   * So while a row is deleting, only that row may write. `null` is its own
   * clear on success, and nothing else reaches this: `disarm` runs on the armed
   * row alone. The refusal is silent rather than a throw, because the press it
   * drops is an ordinary press on a page that is briefly busy, and the row it
   * was aimed at is still there to press again a moment later.
   */
  const request = useCallback((next: Arming | null) => {
    // The functional form and not a read of `arming`, so the decision is made
    // against the state React actually holds rather than against whatever this
    // closure was built with.
    setArming((held) => {
      if (held?.phase !== "deleting") return next;
      return next === null || next.chipId === held.chipId ? next : held;
    });
  }, []);

  // NO `useMemo` ON THE VALUE, and that is a reading rather than an omission.
  // This provider holds one piece of state, so it re-renders only when `arming`
  // changes, and every row below it consumes that value and has to re-render
  // when it does. A memo keyed on `arming` would recompute on exactly the
  // renders that happen, so it would spare nothing and would read as though it
  // did.
  return (
    <ArmedChipContext.Provider value={{ arming, setArming: request }}>{children}</ArmedChipContext.Provider>
  );
}
