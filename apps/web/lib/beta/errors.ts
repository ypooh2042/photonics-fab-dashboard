import type { DictKey } from "@/lib/i18n";

export type AccountErrorCode =
  | "bad_json"
  | "invalid_input"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "username_taken"
  | "stale_state"
  | "illegal_transition"
  | "invalid_credentials"
  | "account_blocked"
  | "password_policy"
  | "password_mismatch"
  | "no_admin_configured"
  | "admin_self_target"
  | "confirmation_mismatch"
  | "confirmation_name_mismatch"
  | "quota_exceeded"
  | "file_too_large"
  | "layout_unreadable"
  | "analyzer_unreachable"
  | "throttled"
  | "internal"
  // Unit 5, the step registry. Appended so a parallel unit's codes merge beside
  // these rather than through them.
  | "catalog_option_exists"
  // Its own code beside stale_state, because the remedy differs: the list on
  // screen is refreshed for them, and what they have to do is reopen the form.
  | "catalog_entry_changed"
  | "catalog_choice_unlisted"
  | "catalog_image_unreadable"
  | "catalog_image_too_large"
  // Unit 6, the booking. Appended as one block for the same reason.
  //
  // booking_refused carries no numbers on purpose. The wire keeps a code and
  // discards an error's detail, so a refusal with figures in it would arrive as
  // a bare sentence; the preflight answers 200 with the verdict instead, and
  // this code is what tells a page to go and read the verdict that now holds.
  | "booking_refused"
  // The rules still pass and the minutes are not the ones the page showed.
  | "booking_changed"
  | "step_booked"
  | "slot_edit_breaks_bookings"
  // Unit 10, the commission. Appended as one block for the same reason.
  //
  // Four codes and not one, because a designer acts on each of them
  // differently: one asks them to use the other control, one asks them to
  // cancel a booking, one asks them to change the chip's answer, and one asks
  // them to delete a commission first.
  | "commission_indivisible"
  | "commission_booked"
  | "chip_not_commissioned"
  | "chip_mode_locked"
  /** The text no longer reads as a flow file, which after a clean check means the lists moved under it. */
  | "flow_file_invalid"
  /** It reads, and as another flow than the one the dialog showed. */
  | "flow_file_changed"
  /** A body past what its route takes, turned away before it is parsed. */
  | "body_too_large"
  // Unit 45, the document a dicing request goes out with. Appended as one block
  // so a parallel unit's codes merge beside these rather than through them.
  //
  // Its own too-large code rather than the shared file_too_large, for the
  // reason catalog_image_too_large has one: that sentence names a figure of its
  // own and would tell a designer 32 MiB is allowed directly under a hint that
  // says 4 MiB.
  | "step_file_unreadable"
  | "step_file_too_large"
  | "step_file_wrong_step"
  // Unit 41, the recommended flow. Appended as one block for the same reason.
  //
  // Its own code rather than invalid_input, because what the designer has to do
  // about it is particular. The generator writes a whole flow and will not write
  // it over one that already has steps, so the remedy is to empty the flow or to
  // keep adding steps by hand.
  | "flow_not_empty"
  // Unit 24, the 담당자 per machine. Appended as one block for the same reason.
  //
  // Its own code rather than illegal_transition, because the admin's remedy is
  // particular and is on the screen in front of them: oxide deposition and
  // dicing hold one person, so naming a second means un-naming the first, and
  // the row that holds it is in the same list.
  | "equipment_owner_taken"
  // Unit 85, moving a broken run's commitments to the next one. Appended as one
  // block so a parallel unit's codes merge beside these rather than through them.
  //
  // One code each, because the person reading each has a different thing to do.
  // deferral_no_next_run means nothing of this process is open on a later day, and
  // the remedy is opening one. deferral_choose_slot means there are later slots
  // and it is not certain they run the machine this one does, so the operator picks.
  // deferral_next_run_full and deferral_target_full mean the slots ahead, or the
  // one picked, cannot hold every commitment. deferral_target_gone means the one
  // picked is no longer offered: it closed or passed, or somebody moved its day or
  // changed its process while the question was open.
  | "deferral_no_next_run"
  | "deferral_next_run_full"
  | "deferral_choose_slot"
  | "deferral_target_gone"
  | "deferral_target_full"
  // booking_changed for a move: the slot picked would hold other minutes than the
  // ones shown for it, so the operator picks it again and reads them.
  | "deferral_minutes_changed"
  // Unit 96, changing the layout a chip is drawn from. Appended as one block so
  // a parallel unit's codes merge beside these rather than through them.
  //
  // Its own code rather than step_booked, because the subject is different and
  // so is the remedy. step_booked names one step the designer can take back;
  // this names the whole chip's geometry, and what they have to cancel is
  // whichever booking priced itself off the layout.
  | "chip_layout_booked"
  // Unit 137, closing a finished flow. Appended as one block so a parallel
  // unit's codes merge beside these rather than through them.
  //
  // Its own code rather than invalid_input, because the remedy is particular and
  // is the thing the designer was already doing: 척추를 끝까지 채우면 is the
  // condition on the question, so a refusal here means some step still has no
  // mark on it and what they have to do is fill the spine. The browser only
  // offers the press on a full spine, so reaching this is an out-of-date page
  // rather than a mistake, and the sentence has to say which.
  | "flow_not_finished"
  // Unit 204, the layout tone conversion. Not layout_unreadable, because the
  // file parsed on the way in and is stored, so this is not about a bad GDS.
  //
  // conversion_refused is the geometry: the sidecar found a layer whose moat
  // comes out empty, which on this surface can only be an isolation gap too
  // small for it, or a gap past the owner's bound, which the dialog refuses
  // before the press. The conversion runs in the analysis queue, so the queue
  // stores it as the failure a converted layout's card prints.
  | "conversion_refused"
  // Unit 207, the e-beam Job builder. Appended as one block so a parallel
  // unit's codes merge beside these rather than through them.
  //
  // Three codes and no more, because the builder's own refusals divide three
  // ways and the rest of them already have a code here.
  //
  // window_not_on_cassette is the (cassette, letter) pair. A letter does not
  // name a window -- piece1's A is 8 mm and piece2's A is 28 mm -- and piece1
  // has no D at all, because that seat takes a 2" wafer. The old builder's
  // sentence for it is `현재 카세트 타입에서 사용할 수 없는 window입니다`.
  //
  // cassette_window_occupied is the same fact arriving from the other side: the
  // cassette is being changed to one that has no window something already sits
  // in, and the remedy is to move or delete that first.
  //
  // scan_step_below_floor is the machine's own limit and the one refusal here
  // the page cannot reach on its own, because the floor comes out of the admin's
  // dwell settings as well as the typed current and dose. The sentence carries
  // no figure, for the reason booking_refused gives: the wire keeps a code and
  // the client helper discards the detail, so the number travels as a Job's
  // `minScanStep` and through the `scan_step_floor` command, which answers 200
  // with the floor and writes nothing.
  //
  // The reorder's `패턴 목록이 최신 상태와 일치하지 않습니다. 새로고침 후 다시
  // 시도하세요.` gets no code of its own: stale_state already says that in those
  // words, and a second entry would be one fact with two sentences.
  | "window_not_on_cassette"
  | "cassette_window_occupied"
  | "scan_step_below_floor"
  // Unit 305, the machine registry. Appended as one block so a parallel unit's
  // codes merge beside these rather than through them.
  //
  // A spec row half filled gets its own code rather than invalid_input, because
  // the remedy is one row on the form in front of the editor.
  | "equipment_exists"
  | "equipment_spec_half_row"
  // Unit 306: a flow step names the machine, so it can neither go nor move to
  // another process, and each refusal says which of the two was asked.
  | "equipment_in_use"
  | "equipment_group_in_use"
  // Unit 328, a machine's 사용법 PDF. Its own too-large code rather than
  // step_file_too_large, because that sentence says 4 MiB.
  | "equipment_manual_unreadable"
  | "equipment_manual_too_large";

/** Non-secret detail that travels to the client beside the code. A password or a session token must never reach this object. */
export type AccountErrorDetail = Record<string, string | number | boolean | readonly number[]>;

/**
 * The only failure type the beta modules raise. A handler throws meaning and
 * never constructs a Response; defineRoute is the one place a code becomes a
 * status.
 */
export class AccountError extends Error {
  readonly code: AccountErrorCode;
  readonly detail: AccountErrorDetail;
  readonly retryAfterSeconds?: number;

  constructor(code: AccountErrorCode, detail: AccountErrorDetail = {}, retryAfterSeconds?: number) {
    super(code);
    this.name = "AccountError";
    this.code = code;
    this.detail = detail;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export const STATUS_FOR: Readonly<Record<AccountErrorCode, number>> = {
  bad_json: 400,
  invalid_input: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  username_taken: 409,
  stale_state: 409,
  illegal_transition: 409,
  invalid_credentials: 401,
  account_blocked: 403,
  password_policy: 400,
  password_mismatch: 400,
  no_admin_configured: 409,
  admin_self_target: 409,
  confirmation_mismatch: 400,
  confirmation_name_mismatch: 400,
  quota_exceeded: 413,
  file_too_large: 413,
  layout_unreadable: 400,
  analyzer_unreachable: 503,
  throttled: 429,
  internal: 500,
  catalog_option_exists: 409,
  catalog_entry_changed: 409,
  catalog_choice_unlisted: 409,
  catalog_image_unreadable: 400,
  catalog_image_too_large: 413,
  booking_refused: 409,
  booking_changed: 409,
  step_booked: 409,
  slot_edit_breaks_bookings: 409,
  commission_indivisible: 409,
  commission_booked: 409,
  chip_not_commissioned: 409,
  chip_mode_locked: 409,
  flow_file_invalid: 400,
  flow_file_changed: 409,
  body_too_large: 413,
  step_file_unreadable: 400,
  step_file_too_large: 413,
  step_file_wrong_step: 409,
  flow_not_empty: 409,
  equipment_owner_taken: 409,
  deferral_no_next_run: 409,
  deferral_next_run_full: 409,
  deferral_choose_slot: 409,
  deferral_target_gone: 409,
  deferral_target_full: 409,
  deferral_minutes_changed: 409,
  chip_layout_booked: 409,
  flow_not_finished: 409,
  conversion_refused: 400,
  // 409 for both of the cassette's two, because each names a conflict between
  // what was asked for and what is already stored, and the page that asked is
  // out of date rather than malformed.
  window_not_on_cassette: 409,
  cassette_window_occupied: 409,
  // 400, like conversion_refused: the request is well formed and the number in
  // it is the thing the equipment will not do.
  scan_step_below_floor: 400,
  equipment_exists: 409,
  equipment_spec_half_row: 400,
  equipment_in_use: 409,
  equipment_group_in_use: 409,
  equipment_manual_unreadable: 400,
  equipment_manual_too_large: 413,
};

/**
 * The one list of user-visible account failure strings. Keyed on the code
 * union, so adding a code without adding its Korean and English dictionary
 * entry fails tsc. The site is bilingual and this is the only place a failure
 * code becomes text, so the two languages cannot go half done.
 */
export const ACCOUNT_ERROR_KEYS: Readonly<Record<AccountErrorCode, DictKey>> = {
  bad_json: "betaErrBadRequest",
  invalid_input: "betaErrInvalidInput",
  unauthorized: "betaErrUnauthorized",
  forbidden: "betaErrForbidden",
  not_found: "betaErrNotFound",
  username_taken: "betaErrUsernameTaken",
  stale_state: "betaErrStaleState",
  illegal_transition: "betaErrIllegalTransition",
  invalid_credentials: "betaErrInvalidCredentials",
  account_blocked: "betaErrAccountBlocked",
  password_policy: "betaErrPasswordPolicy",
  password_mismatch: "betaErrPasswordMismatch",
  no_admin_configured: "betaErrNoAdminConfigured",
  admin_self_target: "betaErrAdminSelfTarget",
  confirmation_mismatch: "betaErrConfirmationMismatch",
  confirmation_name_mismatch: "betaErrConfirmationNameMismatch",
  quota_exceeded: "betaErrQuotaExceeded",
  file_too_large: "betaErrFileTooLarge",
  layout_unreadable: "betaErrLayoutUnreadable",
  analyzer_unreachable: "betaErrAnalyzerUnreachable",
  throttled: "betaErrThrottled",
  internal: "betaErrInternal",
  catalog_option_exists: "betaErrCatalogOptionExists",
  catalog_entry_changed: "betaErrCatalogEntryChanged",
  catalog_choice_unlisted: "betaErrCatalogChoiceUnlisted",
  catalog_image_unreadable: "betaErrCatalogImageUnreadable",
  catalog_image_too_large: "betaErrCatalogImageTooLarge",
  booking_refused: "betaErrBookingRefused",
  booking_changed: "betaErrBookingChanged",
  step_booked: "betaErrStepBooked",
  slot_edit_breaks_bookings: "betaErrSlotEditBreaksBookings",
  commission_indivisible: "betaErrCommissionIndivisible",
  commission_booked: "betaErrCommissionBooked",
  chip_not_commissioned: "betaErrChipNotCommissioned",
  chip_mode_locked: "betaErrChipModeLocked",
  flow_file_invalid: "betaErrFlowFileInvalid",
  flow_file_changed: "betaErrFlowFileChanged",
  body_too_large: "betaErrBodyTooLarge",
  step_file_unreadable: "betaErrStepFileUnreadable",
  step_file_too_large: "betaErrStepFileTooLarge",
  step_file_wrong_step: "betaErrStepFileWrongStep",
  flow_not_empty: "betaErrFlowNotEmpty",
  equipment_owner_taken: "betaErrEquipmentOwnerTaken",
  deferral_no_next_run: "betaErrDeferralNoNextRun",
  deferral_next_run_full: "betaErrDeferralNextRunFull",
  deferral_choose_slot: "betaErrDeferralChooseSlot",
  deferral_target_gone: "betaErrDeferralTargetGone",
  deferral_target_full: "betaErrDeferralTargetFull",
  deferral_minutes_changed: "betaErrDeferralMinutesChanged",
  chip_layout_booked: "betaErrChipLayoutBooked",
  flow_not_finished: "betaErrFlowNotFinished",
  conversion_refused: "betaErrConversionRefused",
  window_not_on_cassette: "betaErrWindowNotOnCassette",
  cassette_window_occupied: "betaErrCassetteWindowOccupied",
  scan_step_below_floor: "betaErrScanStepBelowFloor",
  equipment_exists: "betaErrEquipmentExists",
  equipment_spec_half_row: "betaErrEquipmentSpecHalfRow",
  equipment_in_use: "betaErrEquipmentInUse",
  equipment_group_in_use: "betaErrEquipmentGroupInUse",
  equipment_manual_unreadable: "betaErrEquipmentManualUnreadable",
  equipment_manual_too_large: "betaErrEquipmentManualTooLarge",
};

export function isAccountErrorCode(raw: unknown): raw is AccountErrorCode {
  return typeof raw === "string" && raw in ACCOUNT_ERROR_KEYS;
}
