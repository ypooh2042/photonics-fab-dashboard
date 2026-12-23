// As in guide-seen, verify a changed value before starting anything unsolicited.
// Signup probes storage without recording a viewing against a future account.
function introKey(readerId?: number) {
  return `fab-intro-seen:${readerId ?? "signup"}`;
}

export function claimIntro(readerId: number | undefined, reducedMotion: boolean): boolean {
  if (reducedMotion) return false;
  const key = introKey(readerId);
  try {
    const storage = window.localStorage;
    const before = storage.getItem(key);
    if (before === "seen") return false;
    const probe = before === "open" ? "show" : "open";
    storage.setItem(key, probe);
    return storage.getItem(key) === probe;
  } catch {
    return false;
  }
}

export function markIntroSeen(readerId?: number) {
  if (readerId === undefined) return;
  try {
    window.localStorage.setItem(introKey(readerId), "seen");
  } catch {
    // Manual playback is still available when the browser blocks storage.
  }
}
