// The scene the three PDF downloads are read off (features/pdf-downloads.md).
//
// On top of commission-scene.sh, all through the real routes:
//   chip A  a self-run flow of 15 steps, most of them written, with a doneness,
//           measured values, tags, a long unbroken name, a hanja in a memo and
//           three Batches made from its own exposure
//   slot S  an e-beam window the operator runs, holding three commissioned
//           chips: one with two doses, one aligned, one plain. Two of them are
//           placed in a hand-made Batch and one dose is left out on purpose
//   slot E  a window with a chip in it and no Batch
//
// Usage, on a fresh `control-fab start --build` with the analyzer reachable:
//   node .claude/skills/verify-fab-dashboard/fixtures/flow-pdf-scene.mjs
// It prints the ids as one JSON line, last.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CF = path.join(HERE, "..", "control-fab");
const PORT = process.env.FAB_VERIFY_PORT ?? "8099";
const DIR = process.env.FAB_VERIFY_DIR ?? `/tmp/fab-verify${process.env.FAB_VERIFY_PORT ? `-${PORT}` : ""}`;
const run = (file, args) => execFileSync(file, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] }).trim();
const sql = (query) => run(CF, ["sql", query]);
const send = (route, body) => run(CF, ["api", "POST", `/api/beta/${route}`, JSON.stringify(body)]);
const as = (name, password) => {
  run(CF, ["login"]);
  run(CF, ["account-login", name, password]);
};
const designer = () => as("designer_u10", "DesignPass_123");
const operator = () => as("admin_u10", "AdminPass_123");
const newest = (table) => Number(sql(`SELECT MAX(id) FROM ${table};`));
const typed = (text) => ({ kind: "typed", text });
const at = (xUm, yUm) => ({ xUm, yUm });

const common = run("git", ["-C", HERE, "rev-parse", "--path-format=absolute", "--git-common-dir"]);
run(path.join(common, "..", "services/gds-analyzer/venv/bin/python"), [path.join(HERE, "make-booking-gds.py"), path.join(DIR, "gds")]);
run(path.join(HERE, "commission-scene.sh"), []);
const admin = Number(sql("SELECT id FROM users WHERE username = 'admin_u10';"));

/** Fill one step through set_step, which replaces everything the step says. */
const fill = (stepId, plannedParams, more = {}) =>
  send("flows", { type: "set_step", stepId, plannedParams, plannedMaterials: {}, note: null, ...more });
const stepsOf = (chipId) => sql(`SELECT id FROM flow_steps WHERE chip_id = ${chipId} ORDER BY position;`).split("\n").map(Number);

const PREP = { chipWidthMm: 20, chipHeightMm: 22, substrateThicknessUm: 525 };
const COAT = {
  stages: [
    { resist: typed("HMDS"), rpm: 3000 },
    { resist: typed("ZEP520A"), rpm: 5000, softBakeC: 180, softBakeS: 180 },
  ],
  dehydrationBake: "yes",
  dehydrationBakeC: 180,
  dehydrationBakeS: 300,
};
/* 99/0 is large, so its dose is small: at a real one this chip alone would outlast the window. */
const TWO_DOSES = {
  exposures: [
    { doseUcCm2: 240, layers: [{ layer: 1, datatype: 0 }] },
    { doseUcCm2: 12.5, layers: [{ layer: 99, datatype: 0 }] },
  ],
  beamCurrentNa: 5,
  developS: 60,
};
const ALIGNED = {
  exposures: [{ doseUcCm2: 240, layers: [{ layer: 1, datatype: 0 }] }],
  beamCurrentNa: 5,
  alignment: "aligned",
  alignMarks: { P: at(-9000, 6000), Q: at(9000, 6000.5) },
};

designer();
send("flows", {
  type: "create_chip",
  name: "시험용 긴 이름의 칩_ring-resonator-gap-sweep-0123456789",
  layoutId: 1,
  ebeamMode: "self_run",
  substrate: typed("SiN 300 nm / SiO2 3 µm"),
});
const flow = newest("chips");
const TYPES = [
  "chip_prep", "cleaning", "resist_coating", "ebeam_litho", "etch", "cleaning", "cvd", "resist_coating",
  "ebeam_litho", "etch", "cleaning", "metal_deposition", "photolitho", "cmp", "dicing",
];
TYPES.forEach((stepType, index) => send("flows", { type: "add_step", chipId: flow, stepType, atPosition: index + 1 }));
send("flows", { type: "set_chip_tags", chipId: flow, tags: ["ring", "선폭 시험"] });
const step = stepsOf(flow);
fill(step[0], PREP);
fill(step[1], {
  stages: [
    { cleaning_chemistry: typed("황산 + 과산화수소"), ratioText: "3:1", temperatureC: 120, durationMin: 10 },
    { cleaning_chemistry: typed("DI water"), durationMin: 5, ultrasonic: true },
  ],
});
fill(step[2], COAT, {
  note: "도포 전에 HMDS를 먼저 올린다.\n둘째 줄에 漢字 한 자를 적어 둔다.",
  actualParams: { resistThicknesses: [{ resist: typed("ZEP520A"), rpm: 5000, thicknessNm: 402 }] },
});
fill(step[3], TWO_DOSES, { note: "마커를 먼저 찾고 초점을 네 귀퉁이에서 맞춘 다음에 노광한다. ".repeat(6).trim() });
fill(step[6], { thicknessNm: 300 });
fill(step[4], { maskType: "resist", resistThicknessNm: 402, hardBake: "no", durationS: 170 });
fill(step[7], COAT);
fill(step[8], ALIGNED);
send("flows", { type: "set_flow_progress", chipId: flow, doneThrough: 5 });
for (const each of [3, 8, 3]) {
  send("ebeam-jobs/recommendation", { type: "create", from: { kind: "step", stepId: step[each] }, sizes: [] });
}

const openWindow = (days) => {
  const onDate = new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  send("slots", {
    type: "open",
    stepType: "ebeam_litho",
    schedule: { kind: "rationed", onDate, durationMinutes: 360 },
    beamCurrentNa: 5,
    operatorMemo: "선폭을 재고 나서 현상한다",
    requirementSet: "kanc_ebeam_v1",
    inChargeUserId: admin,
    ebeamLoadingCount: 2,
  });
  return newest("slots");
};
operator();
/* A slot names its 담당자 from the people who look after a machine, so the operator is given the e-beam tool first. */
send(`admin/accounts/${admin}/command`, { type: "set_equipment_owner", stepType: "ebeam_litho", named: true });
const slot = openWindow(20);
const emptySlot = openWindow(22);

const commissioned = (name, exposure, into) => {
  send("flows", { type: "create_chip", name, layoutId: 1, ebeamMode: "commissioned", substrate: typed("SiN 300") });
  const chip = newest("chips");
  send("flows", { type: "add_step", chipId: chip, stepType: "chip_prep", atPosition: 1 });
  send("flows", { type: "add_commission", chipId: chip, atPosition: 2 });
  fill(stepsOf(chip)[0], PREP);
  const exposing = Number(sql(`SELECT id FROM flow_steps WHERE chip_id = ${chip} AND step_type = 'ebeam_litho';`));
  fill(exposing, exposure);
  const commissionId = Number(sql(`SELECT id FROM commissions WHERE chip_id = ${chip};`));
  send("bookings", { type: "book", subject: { kind: "commission", commissionId }, slotId: into });
  return exposing;
};
designer();
const twoDoses = commissioned("의뢰 칩 가", TWO_DOSES, slot);
const aligned = commissioned("의뢰 칩 나", ALIGNED, slot);
commissioned("의뢰 칩 다", { exposures: [{ doseUcCm2: 260 }], beamCurrentNa: 5 }, slot);
commissioned("의뢰 칩 라", { exposures: [{ doseUcCm2: 260 }], beamCurrentNa: 5 }, emptySlot);

operator();
const batches = (name, placing) => {
  send("ebeam-jobs", { type: "create_loading", slotId: slot, name });
  const batch = newest("ebeam_batches");
  for (const { windowKey, stepId, layers, doseUcCm2, markers, centre } of placing) {
    send("ebeam-jobs", { type: "add_chip", batchId: batch, windowKey, widthUm: 22_000, name: `${name} ${windowKey}` });
    send("ebeam-jobs", { type: "add_pattern", batchId: batch, pattern: { kind: "step", stepId }, layers });
    send("ebeam-jobs", { type: "add_job", batchId: batch, windowKey, currentNa: 5, scanStep: 10, doseUcCm2, ...(markers ? { markers } : {}) });
    send("ebeam-jobs", { type: "place_pattern", jobId: newest("ebeam_jobs"), pattern: { kind: "step", stepId }, ...centre });
  }
  return batch;
};
const MARKERS = { armUm: 1500, widthUm: 5, p: at(-9000, 6000), q: at(9000, 6000.5), r: null, s: null };
const first = batches("첫째 로딩", [
  { windowKey: "B", stepId: aligned, layers: null, doseUcCm2: 240, markers: MARKERS, centre: { centerXUm: 0, centerYUm: 0 } },
  { windowKey: "D", stepId: twoDoses, layers: [{ layer: 1, datatype: 0 }], doseUcCm2: 240, centre: { centerXUm: 1250.5, centerYUm: -300 } },
]);

process.stdout.write(`${JSON.stringify({ flow, slot, emptySlot, batch: first, commissionedFlow: 1 })}\n`);
