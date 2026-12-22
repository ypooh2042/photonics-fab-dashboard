/**
 * Walks the suite's wall clock forward by `FAB_CLOCK_SHIFT_DAYS`, so a date a
 * test holds as a literal can be stepped past without touching the machine.
 *
 * It exists because master has gone red overnight twice with nothing in the
 * tree changed. A read like `listOpenSlots` drops a slot whose day is behind
 * `labToday()`, so a test that writes a future date down and asserts the read
 * offers it is asserting what the calendar says, not what the code does, and
 * the assertion expires. Pushing the literal to a later month rewinds the timer
 * rather than stopping it, and the shift is what tells the two apart. A test
 * whose future dates come off the lab's own clock passes at every shift, and
 * one holding a literal fails at the shift that steps past it.
 *
 * Nothing in CI sets the variable, so an ordinary run installs nothing. The
 * sweep is `FAB_CLOCK_SHIFT_DAYS=900 npm run test:web`, which is past every
 * date literal the suite holds, the furthest of them in 2028.
 *
 * It moves the clock rather than freezing it, and it is not
 * `vi.useFakeTimers`. A frozen clock would also stop anything in a write path
 * that waits, and the three suites that install their own fake timers restore
 * whatever `Date` they found, which is this one.
 *
 * A SUBCLASS AND NOT A PROXY, which cost a measurement to learn.
 * bcryptjs/dist/bcrypt.js:686 polyfills `Date.now` by reading it and assigning
 * it straight back. Through a proxy whose `get` answers `now` itself, that read
 * returns the shifted reading and the write puts it on the real `Date`
 * underneath, so `now` calls itself: measured, 40 failures of 2283 on `Maximum
 * call stack size exceeded`, the same 40 at every shift, which is how an
 * artefact of the instrument tells itself apart from a date going by. On a
 * subclass that same write lands on the subclass's own static and is a no-op,
 * because what it assigns is what it just read.
 *
 * INSTALLED AT MOST ONCE, and the mark that says so is the static below rather
 * than a flag on the global object. This file is evaluated again for each test
 * file and the two are not shared alike. A flag written to `globalThis` was not
 * there on the next pass while the `Date` written beside it was, so the pass
 * wrapped its own wrapper and shifted the clock by some multiple of what was
 * asked for. The installed `Date` is the one thing the next pass demonstrably
 * sees, so it is where the state belongs.
 */
const shiftDays = Number(process.env.FAB_CLOCK_SHIFT_DAYS ?? "0");
const current = globalThis.Date as unknown as { readonly fabShiftedClock?: true };

if (Number.isFinite(shiftDays) && shiftDays !== 0 && current.fabShiftedClock !== true) {
  const offsetMs = shiftDays * 86_400_000;
  const RealDate = globalThis.Date;

  class ShiftedDate extends RealDate {
    static readonly fabShiftedClock = true;

    constructor(...args: readonly unknown[]) {
      if (args.length === 0) {
        super(RealDate.now() + offsetMs);
      } else {
        // Forwarded untouched. The cast is because `Date`'s overloads start at
        // one argument and run to seven, and the no-argument case is the only
        // one this class has anything to say about.
        super(...(args as unknown as ConstructorParameters<typeof RealDate>));
      }
    }

    static override now(): number {
      return RealDate.now() + offsetMs;
    }
  }

  // Cast for the same reason as the forwarding call above. A constructor taking
  // what `Date`'s seven overloads take is not one of them to the checker.
  globalThis.Date = ShiftedDate as unknown as DateConstructor;
}
