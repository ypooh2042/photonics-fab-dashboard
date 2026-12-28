import { existsSync, writeFileSync } from "node:fs";
import { runBookingCommand, bookingCommandSchema } from "../bookings";
import { runSlotCommand, slotCommandSchema } from "../slots";
import type { ActiveCaller } from "../session";

/**
 * One command from a second process, for a test that holds the write lock in the
 * first. better-sqlite3 blocks its whole thread while it waits, so a wait can
 * only be watched from outside it.
 *
 * It loads everything, says `ready`, and presses on `go`, saying `started` in the
 * line before. Its last line is what the command answered and how long it took.
 */
export interface OverlappingCommand {
  readonly on: "slots" | "bookings";
  readonly caller: ActiveCaller;
  readonly command: unknown;
  /** A path prefix the three marks are files under. */
  readonly marks: string;
}

export interface OverlappingAnswer {
  readonly answer: string;
  readonly waitedMs: number;
}

export function pauseMs(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Blocks this thread until the other process leaves this mark. */
export function awaitMark(file: string, limitMs = 20_000): void {
  const until = Date.now() + limitMs;
  while (!existsSync(file)) {
    if (Date.now() > until) throw new Error(`no mark at ${file}`);
    pauseMs(5);
  }
}

function press({ on, caller, command, marks }: OverlappingCommand): OverlappingAnswer {
  const run =
    on === "slots"
      ? ((parsed) => () => runSlotCommand(caller, parsed))(slotCommandSchema.parse(command))
      : ((parsed) => () => runBookingCommand(caller, parsed))(bookingCommandSchema.parse(command));
  writeFileSync(`${marks}.ready`, "");
  awaitMark(`${marks}.go`);
  const from = Date.now();
  writeFileSync(`${marks}.started`, "");
  try {
    run();
    return { answer: "accepted", waitedMs: Date.now() - from };
  } catch (error) {
    return { answer: (error as { code?: string }).code ?? String(error), waitedMs: Date.now() - from };
  }
}

const sent = process.env.OVERLAPPING_COMMAND;
if (sent !== undefined) process.stdout.write(JSON.stringify(press(JSON.parse(sent) as OverlappingCommand)));
