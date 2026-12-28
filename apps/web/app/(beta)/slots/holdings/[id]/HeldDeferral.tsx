"use client";

import { useState } from "react";
import type { DeferDestinations, DeferPick } from "@/lib/beta/bookings";
import { pickKey } from "@/lib/beta/defer-pick";
import SlotDeferButton from "../../SlotDeferButton";

/**
 * THE ONE QUESTION THIS PAGE ASKS, AND WHO OWNS IT.
 *
 * D164 took the armed state out of `SlotDeferButton`, because a slot card holds
 * two questions and a card asks one thing at a time, so the exclusivity is the
 * card's fact rather than either control's. That left the deferral needing an
 * owner wherever it stands, and on this page it stands alone.
 *
 * SO THIS IS NOT A WRAPPER FOR ITS OWN SAKE. It is this page saying, in the one
 * place a page can say it, that there is one question here and nothing to be
 * exclusive with. The alternative was an optional prop pair on
 * SlotDeferButton, which is the same value held in two places with a rule about
 * which one wins, and the two drift the first time somebody adds a second
 * question to either surface.
 *
 * A client component for the `useState` alone, so the read-only flow above it
 * stays a server render: the page reads a booking, a chip's whole flow and a
 * layout, and none of that has any reason to cross the wire.
 */
export default function HeldDeferral({
  slotId,
  booking,
  reservedMinutes,
  subject,
  destinations,
}: {
  readonly slotId: number;
  /** The commitment this page is about, which is the one the press moves. */
  readonly booking: DeferPick;
  /** What it holds now, beside which the picked slot's figure is shown. */
  readonly reservedMinutes: number | null;
  /** The run this moves, which is the same pair of values the 공정 슬롯 row above states. */
  readonly subject: string;
  readonly destinations: DeferDestinations;
}) {
  /**
   * The commitment and the slot the open question is about, or null with none open.
   *
   * NOT A BOOLEAN, because a refresh can hand this same component another
   * commitment under the same number, and a question answered about the first must
   * not be pressed about the second. It is let go rather than hidden, so it does
   * not open again by itself. The slot is started over by the press that opens it.
   */
  const [armedFor, setArmedFor] = useState<string | null>(null);
  const asked = `${slotId}/${pickKey(booking)}`;
  if (armedFor !== null && armedFor !== asked) setArmedFor(null);
  return (
    <SlotDeferButton
      slotId={slotId}
      subject={subject}
      scope={{ kind: "one", booking, reservedMinutes }}
      destinations={destinations}
      armed={armedFor === asked}
      onArm={() => setArmedFor(asked)}
      onDisarm={() => setArmedFor(null)}
    />
  );
}
