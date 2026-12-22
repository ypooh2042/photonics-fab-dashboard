import type { EquipmentSummary } from "./equipment";
import type { MachineCapabilities } from "./equipment-fit";
import { FACT_SEPARATOR } from "./fact-run";

/**
 * One machine as the flow editor's 장비 box and its readers hold it.
 *
 * Its own module with no database import, because the pane is a client
 * component and equipment.ts reaches better-sqlite3.
 */
export interface MachineView {
  readonly id: number;
  readonly name: string;
  readonly institution: string | null;
  /** The reason it was marked 사용 불가, or null while it is available. */
  readonly unavailableReason: string | null;
  /** What it says it can run, which equipment-fit.ts reads against the step's choices. */
  readonly capabilities: MachineCapabilities;
}

export function machineViewOf(machine: EquipmentSummary): MachineView {
  return {
    id: machine.id,
    name: machine.name,
    institution: machine.institution,
    unavailableReason: machine.status.kind === "unavailable" ? machine.status.reason : null,
    capabilities: machine.capabilities,
  };
}

/** `이름 · 보유 기관`, then `사용 불가` on a machine that is, then `맞지 않음` where the caller found a mismatch. */
export function machineOptionLabel(machine: MachineView, unavailable: string, mismatch: string | null = null): string {
  return [
    machine.name,
    ...(machine.institution === null ? [] : [machine.institution]),
    ...(machine.unavailableReason === null ? [] : [unavailable]),
    ...(mismatch === null ? [] : [mismatch]),
  ].join(FACT_SEPARATOR);
}
