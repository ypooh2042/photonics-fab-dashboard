export type Lang = "ko" | "en";

/**
 * Static UI chrome only (nav, buttons, labels) — free-text content (recipe
 * descriptions, lab notes) is a separate, on-demand translation concern.
 */
export const dictionary = {
  // common actions
  save: { ko: "저장", en: "Save" },
  saved: { ko: "저장됨", en: "Saved" },
  cancel: { ko: "취소", en: "Cancel" },
  delete: { ko: "삭제", en: "Delete" },
  add: { ko: "추가", en: "Add" },
  edit: { ko: "수정", en: "Edit" },
  close: { ko: "닫기", en: "Close" },
  confirm: { ko: "확인", en: "Confirm" },
  betaDeleteConfirm: { ko: "삭제 확인", en: "Confirm delete" },
  saving: { ko: "저장 중...", en: "Saving..." },

  // language toggle
  languageToggleLabel: { ko: "EN", en: "한국어" },

  missingPageHeading: { ko: "찾는 페이지가 없습니다", en: "Page not found" },
  missingPageReason: {
    ko: "페이지가 지워졌거나 주소가 바뀌었을 수 있습니다.",
    en: "The page may have been removed or its address may have changed.",
  },
  missingPageHome: { ko: "홈으로", en: "Back home" },

  // login page
  loginSharedPassword: { ko: "연구실 공용 비밀번호", en: "Shared lab password" },
  loginError: { ko: "비밀번호가 올바르지 않습니다.", en: "Incorrect password." },
  loginUnreachable: {
    ko: "서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.",
    en: "Could not reach the server. Try again shortly.",
  },
  loginChecking: { ko: "확인 중...", en: "Checking..." },
  loginContinue: { ko: "계속", en: "Continue" },

  submitting: { ko: "제출 중...", en: "Submitting..." },
  loadingEllipsis: { ko: "불러오는 중...", en: "Loading..." },
  converting: { ko: "변환 중...", en: "Converting..." },
  noneLabelShort: { ko: "없음", en: "None" },

  // drawing previews
  previewUnavailable: { ko: "미리보기를 표시할 수 없습니다.", en: "Preview unavailable." },
  fieldGridHint: {
    ko: "옅은 격자 한 칸이 e-beam이 한 번에 그릴 수 있는 노광 필드(1000×1000µm)입니다. 패턴이 격자 한 칸에 걸쳐 있으면 stitching error(미세 틀어짐, 최대 5~10nm)가 발생할 수 있습니다. 이를 참고하여 중요한 패턴은 한 격자 안에 들어오도록 레이아웃을 수정하는 것이 좋습니다.",
    en: "Each faint grid cell is one exposure field (1000×1000µm) the e-beam can write in a single pass. A pattern spanning a grid boundary may get a stitching error (a slight misalignment, up to 5-10nm). Keep important patterns within a single grid cell where possible.",
  },
  resetPositionLabel: { ko: "처음 위치로", en: "Reset View" },

  // beta chrome
  betaLanguageSwitch: { ko: "언어 전환", en: "Switch language" },
  // beta accounts: failure codes. Keyed from ACCOUNT_ERROR_KEYS in
  // lib/beta/errors.ts as Record<AccountErrorCode, DictKey>, so a code added
  // without both languages fails tsc.
  betaErrBadRequest: { ko: "요청 형식이 잘못되었습니다.", en: "The request was malformed." },
  betaErrInvalidInput: { ko: "입력값을 다시 확인해주세요.", en: "Check the values you entered." },
  betaErrUnauthorized: { ko: "로그인이 필요합니다.", en: "Please log in." },
  betaErrForbidden: { ko: "권한이 없습니다.", en: "You do not have permission to do that." },
  betaErrNotFound: { ko: "대상을 찾을 수 없습니다.", en: "Not found." },
  betaErrUsernameTaken: { ko: "이미 사용 중인 로그인 ID입니다.", en: "That login ID is already taken." },
  betaErrStaleState: {
    ko: "목록이 오래되었습니다. 새로고침한 뒤 다시 시도해주세요.",
    en: "This list is out of date. Refresh and try again.",
  },
  betaErrIllegalTransition: {
    ko: "현재 상태에서는 할 수 없는 작업입니다.",
    en: "That is not possible from the account's current state.",
  },
  betaErrInvalidCredentials: {
    ko: "로그인 ID 또는 비밀번호가 올바르지 않습니다.",
    en: "That login ID or password is not correct.",
  },
  betaErrAccountBlocked: { ko: "이 계정은 아직 사용할 수 없습니다.", en: "This account cannot be used yet." },
  betaErrPasswordPolicy: {
    ko: "비밀번호는 10자 이상, UTF-8 기준 72바이트 이하여야 합니다.",
    en: "A password must be at least 10 characters and at most 72 UTF-8 bytes.",
  },
  betaErrPasswordMismatch: { ko: "두 비밀번호가 일치하지 않습니다.", en: "The two passwords do not match." },
  betaErrNoAdminConfigured: {
    ko: "관리자 계정이 아직 설정되지 않았습니다. 서버에서 ./admin_account 를 실행해주세요.",
    en: "No site admin is configured yet. Run ./admin_account on the server.",
  },
  betaErrAdminSelfTarget: {
    ko: "관리자는 자기 계정의 상태를 바꿀 수 없습니다.",
    en: "The site admin cannot change their own account status.",
  },
  betaErrConfirmationMismatch: {
    ko: "확인 문구가 정확히 일치하지 않습니다. 아래 문구를 그대로 입력해주세요.",
    en: "The confirmation phrase does not match exactly. Type the phrase shown below as it is.",
  },
  // Deliberately not the sentence above. A chip's and a catalog entry's deletes
  // ask for no phrase and offer no box, so telling the reader to type one names
  // a control that is not on their screen. From the page the only way to reach
  // this is a rename landing between the two presses, which is what it says.
  betaErrConfirmationNameMismatch: {
    ko: "보낸 이름이 이 항목의 이름과 다릅니다. 그 사이 이름이 바뀌었을 수 있으니 새로고침 후 다시 시도하세요.",
    en: "The name sent is not this record's name. It may have been renamed since the page loaded, so reload and try again.",
  },
  betaErrQuotaExceeded: { ko: "저장 용량을 초과했습니다.", en: "That would exceed your storage allowance." },
  betaErrFileTooLarge: {
    ko: "파일이 너무 큽니다. 한 파일당 32 MiB까지 올릴 수 있습니다.",
    en: "That file is too large. One file may be up to 32 MiB.",
  },
  betaErrLayoutUnreadable: {
    ko: "레이아웃 파일을 읽을 수 없습니다. GDS 파일이 맞는지 확인해주세요.",
    en: "That layout file could not be read. Check that it is a GDS file.",
  },
  betaErrAnalyzerUnreachable: {
    ko: "레이아웃 분석 서비스가 응답하지 않습니다. 파일 문제가 아니니 잠시 후 다시 시도해주세요.",
    en: "The layout analyzer is not answering. This is not your file, so try again shortly.",
  },
  betaErrThrottled: {
    ko: "시도가 너무 많습니다. 잠시 후 다시 시도해주세요.",
    en: "Too many attempts. Try again shortly.",
  },
  betaErrInternal: { ko: "서버 오류가 발생했습니다.", en: "Something went wrong on the server." },
  // beta: the controls more than one surface uses
  betaRename: { ko: "이름 바꾸기", en: "Rename" },
  betaRenameSave: { ko: "저장", en: "Save" },
  betaRenaming: { ko: "저장 중...", en: "Saving..." },
  // beta accounts: pages and forms
  betaWorking: { ko: "처리 중...", en: "Working..." },
  betaAccountNavLogin: { ko: "로그인", en: "Log in" },
  // The roster, and no longer the bar. It names the admin menu's accounts entry
  // and the link to the roster on a reader's own account page, both of which are
  // the half of the admin surface that is accounts; the bar entry above the
  // whole menu is `betaAdminMenuLabel`. 여기 페이지 안에 단위 관리/계정 관리가
  // 있어서 is the owner putting 계정 관리 inside 관리자 메뉴, so this is where
  // the word belongs.
  betaAccountNavAdmin: { ko: "계정 관리", en: "Accounts" },
  betaAccountNavLogout: { ko: "로그아웃", en: "Log out" },
  betaFieldDisplayName: { ko: "이름", en: "Name" },
  betaFieldDisplayNameEn: { ko: "영문 이름", en: "Name in English" },
  betaFieldEmail: { ko: "이메일", en: "Email" },
  betaFieldEmailHint: {
    ko: "연락처로만 씁니다. 로그인에는 쓰지 않고, 메일도 보내지 않습니다.",
    en: "Contact information only. It is never a login key and nothing is ever mailed to it.",
  },
  betaFieldUsername: { ko: "로그인 ID", en: "Login ID" },
  betaFieldUsernameHint: {
    ko: "소문자로 시작하고, 소문자·숫자·밑줄(_)만, 3~32자.",
    en: "Starts with a lowercase letter, then lowercase letters, digits or _, 3 to 32 characters.",
  },
  betaFieldPassword: { ko: "비밀번호", en: "Password" },
  betaFieldPasswordHint: {
    ko: "10자 이상, UTF-8 기준 72바이트 이하.",
    en: "At least 10 characters, at most 72 UTF-8 bytes.",
  },
  betaFieldPasswordConfirm: { ko: "비밀번호 확인", en: "Confirm password" },

  // D320. The sentence a CONFIRM box gets, and the reason the other two get none.
  //
  // The row counted four password boxes that never hear a sentence and asked
  // whether a confirm box should be told the rules. It should not be told the
  // CREATION rules, which is what the question implied and what would have been
  // wrong. A confirm box has one job and the reader needs one fact: it has to
  // match the box above it. Repeating `betaFieldPasswordHint`'s length and
  // character rules here would be D234's defect, the same sentence heard twice
  // on one form, and a reader who already heard it one box up.
  //
  // THE OTHER TWO GET NOTHING AND THAT IS THE ANSWER, not an omission.
  // `/signin`'s box and `/password`'s 현재 비밀번호 both ask for a
  // password the reader already has. Creation rules are not advice there; they
  // are noise beside a box where the only fact that matters is whether what they
  // type is what they set. A form that recites the rules at somebody signing in
  // is a form telling them their own password might be wrong for being short.
  betaFieldPasswordMatchHint: {
    ko: "위에 적은 비밀번호와 똑같이 적어 주세요.",
    en: "Type the same password you entered above.",
  },
  betaFieldPasswordShow: { ko: "비밀번호 표시", en: "Show password" },
  betaFieldPasswordHide: { ko: "비밀번호 숨기기", en: "Hide password" },
  betaFieldCurrentPassword: { ko: "현재 비밀번호", en: "Current password" },
  betaFieldNewPassword: { ko: "새 비밀번호", en: "New password" },
  betaFieldNewPasswordConfirm: { ko: "새 비밀번호 확인", en: "Confirm new password" },
  betaLoginHeading: { ko: "개인 계정 로그인", en: "Personal account login" },
  betaLoginSubmit: { ko: "로그인", en: "Log in" },
  betaLoginToSignup: { ko: "계정 만들기", en: "Create an account" },
  betaSignupHeading: { ko: "계정 만들기", en: "Create an account" },
  betaSignupIntro: {
    ko: "계정을 만들면 관리자 승인을 기다립니다. 승인 전에는 로그인할 수 없습니다.",
    en: "A new account waits for the site admin to approve it. You cannot log in before that.",
  },
  betaSignupSubmit: { ko: "만들기", en: "Create" },
  betaSignupDone: {
    ko: "계정이 만들어졌습니다. 관리자가 승인하면 로그인할 수 있습니다. 메일 알림은 없으니 직접 확인해주세요.",
    en: "Your account is created. You can log in once the site admin approves it. Nothing is mailed, so check back yourself.",
  },
  betaSignupToLogin: { ko: "로그인으로", en: "To the login" },
  betaPendingHeading: { ko: "계정 상태", en: "Account status" },
  betaStatusActive: { ko: "사용 중", en: "Active" },
  betaStatusPending: { ko: "관리자 승인을 기다리고 있습니다.", en: "Waiting for the site admin to approve it." },
  betaStatusSuspended: { ko: "계정 사용이 중지되었습니다.", en: "This account is suspended." },
  betaStatusDeleted: { ko: "이 계정은 삭제되었습니다.", en: "This account was deleted." },
  betaPendingReasonLabel: { ko: "관리자 메모:", en: "From the site admin:" },
  betaPendingNoChannel: {
    ko: "이 화면이 유일한 안내 수단입니다. 메일은 보내지 않으니 관리자에게 직접 문의해주세요.",
    en: "This screen is the only notice there is. Nothing is mailed, so ask the site admin in person.",
  },
  betaPendingBackToLogin: { ko: "다시 로그인", en: "Back to the login" },
  betaPasswordHeading: { ko: "비밀번호 변경", en: "Change password" },
  betaPasswordResetIntro: {
    ko: "관리자가 임시 비밀번호를 발급했습니다. 새 비밀번호로 바꿔야 다른 화면을 쓸 수 있습니다.",
    en: "The site admin issued a temporary password. Set your own before anything else opens up.",
  },
  betaPasswordSubmit: { ko: "변경", en: "Change" },
  betaAccountHeading: { ko: "내 계정", en: "My account" },
  betaAccountStatusLabel: { ko: "상태:", en: "Status:" },
  betaAccountAdminBadge: { ko: "사이트 관리자", en: "Site admin" },
  betaAccountSlotOperatorYes: { ko: "공정 운영 권한 있음", en: "Can operate processes" },
  betaAccountSlotOperatorNo: { ko: "공정 운영 권한 없음", en: "Cannot operate processes" },
  betaAccountStorage: { ko: "저장 용량:", en: "Storage:" },
  // beta accounts: the admin surface
  // The page's own h1, which keeps 계정 관리 while the bar entry that leads here
  // reads 관리자 메뉴. That is the split `betaCatalogNav` and
  // `betaCatalogAdminHeading` below already argue for: the bar's label names the
  // whole surface and the heading names the half you are standing on.
  betaAdminHeading: { ko: "계정 관리", en: "Accounts" },
  betaAdminEmpty: { ko: "아직 계정이 없습니다.", en: "No accounts yet." },
  betaAdminSelf: { ko: "나", en: "you" },
  betaAdminPastMembers: { ko: "지난 구성원", en: "Past members" },
  betaAdminPastMembersIntro: {
    ko: "계정은 지워졌습니다. 이 사람들의 이름과 공정 이력은 연구실 기록으로 남습니다.",
    en: "Their accounts are gone. Their names and the process history they left stay as the lab's record.",
  },
  betaAdminLastLogin: { ko: "마지막 로그인", en: "last login" },
  betaAdminNever: { ko: "없음", en: "never" },
  betaAdminStatusPending: { ko: "승인 대기", en: "Pending" },
  betaAdminStatusActive: { ko: "승인된 사용자", en: "Approved" },
  betaAdminStatusSuspended: { ko: "중지", en: "Suspended" },
  betaAdminStatusResetRequired: { ko: "비밀번호 변경 필요", en: "Must change password" },
  betaAdminStatusDeleted: { ko: "삭제됨", en: "Deleted" },
  betaAdminApprove: { ko: "승인", en: "Approve" },
  betaAdminDecline: { ko: "반려", en: "Decline" },
  betaAdminSuspend: { ko: "중지", en: "Suspend" },
  betaAdminDelete: { ko: "삭제", en: "Delete" },
  betaAdminReactivate: { ko: "복구", en: "Reactivate" },
  betaAdminResetPassword: { ko: "임시 비밀번호 발급", en: "Issue a temporary password" },
  betaAdminGrantSlotOperator: { ko: "공정 운영 권한 주기", en: "Grant process operation" },
  betaAdminRevokeSlotOperator: { ko: "공정 운영 권한 회수", en: "Revoke process operation" },
  betaAdminReasonPlaceholder: {
    ko: "사유 (상대방에게 그대로 보입니다)",
    en: "Reason, shown to that person as typed",
  },
  // What the one box an armed row draws is called, after the person and the
  // command. The third box is a password and takes betaFieldPassword.
  betaAdminReasonField: { ko: "사유", en: "Reason" },
  betaAdminPhraseField: { ko: "확인 문구", en: "Confirmation phrase" },
  betaAdminDeleteWarning: {
    ko: "로그인 ID와 비밀번호, 운영 권한, 저장된 레이아웃과 다이싱 의뢰서가 지워지고, 이 사람이 만든 공유 링크가 닫힙니다. 이름과 공정 이력은 연구실 기록으로 남습니다. 아래 문구를 그대로 입력하세요.",
    en: "This clears the login ID, the password, the capability, the stored layouts and the dicing request sheets, and closes the share links this person made. The name and the process history stay as the lab's record. Type the phrase below exactly.",
  },
  betaAdminTempPasswordPlaceholder: {
    ko: "임시 비밀번호 (직접 전달하세요)",
    en: "Temporary password, to hand over in person",
  },
  betaAdminConfirm: { ko: "실행", en: "Apply" },
  betaAdminCancel: { ko: "취소", en: "Cancel" },
  betaAdminNoChange: { ko: "이미 그 상태입니다. 바뀐 것은 없습니다.", en: "Already in that state. Nothing changed." },
  // beta layouts: a designer's own uploaded GDS files
  betaLayoutsNav: { ko: "내 레이아웃", en: "My layouts" },
  betaLayoutsHeading: { ko: "내 레이아웃 목록", en: "My layout list" },
  betaLayoutsEmpty: { ko: "제목 옆 +로 레이아웃 파일(.gds, .gds2, .oas)을 선택하세요.", en: "Select + beside the heading to choose a layout file (.gds, .gds2, .oas)." },
  betaLayoutsUpload: { ko: "올리기", en: "Upload" },
  // The plus's own line while the bytes travel. Analysis is no longer part of
  // the upload, so the card says 분석 중... and this says what is happening here.
  betaLayoutsUploading: { ko: "올리는 중...", en: "Uploading..." },
  betaLayoutsAnalyzing: { ko: "분석 중...", en: "Analyzing..." },
  betaLayoutsAnalysisFailed: { ko: "분석 실패", en: "Analysis failed" },
  betaLayoutsReanalyze: { ko: "다시 분석", en: "Analyze again" },
  // Beside a layout's name in a picker that lists it and cannot offer it yet.
  betaLayoutPickAnalyzing: { ko: "분석 중", en: "analyzing" },
  betaLayoutsStorageHeading: { ko: "저장 용량", en: "Storage" },
  // D199. The figure beside the bar was `layout_files` rows, which is the GDS
  // plus whatever the analyzer drew from it, so over seven layouts it read 14
  // and the owner read it as a layout count that was exactly twice one. It
  // counts layouts now, and the name says which of the two it is.
  //
  // THE BAR STILL COUNTS THE PREVIEW, which is the one thing a reader could
  // trip over here and is correct: a preview occupies the allowance. So the
  // bytes and this figure answer different questions, and
  // lib/beta/storage.ts's OwnedByteTable is where they part.
  //
  // Label then value, which is the grammar both other facts on this page
  // already take (`파일 크기 205.08 KiB`, `패턴 크기 14.8 × 14.8 mm`) and the
  // one `translate` allows, since it takes no values.
  betaLayoutsStorageLayouts: { ko: "저장된 레이아웃 수", en: "Stored layouts" },
  betaLayoutsPatternSize: { ko: "패턴 크기 (99, 100 레이어 제외)", en: "Pattern size (excluding layers 99 and 100)" },
  betaLayoutsSize: { ko: "파일 크기", en: "File size" },
  betaLayoutsPreviewAlt: { ko: "레이아웃 미리보기", en: "Layout preview" },
  betaLayoutsNoPreview: { ko: "미리보기가 없습니다.", en: "No preview." },

  // The exposure-time calculator on /layouts, which answers "how long will
  // this file take to write" before a designer has a chip, a flow or a slot.
  //
  // THE SLOT NOTE IS NOT DECORATION. `priceExposure`'s comment in bookings.ts
  // says `The beam current is the slot's, never the step's`, because the opener
  // fixes the current and everybody in the window amortises the reload, so
  // pricing against a typed current prices a machine state nobody will set. A
  // what-if calculator is allowed to do exactly that and should. A designer who
  // plans a run around this figure and then books a slot at another current has
  // been misled by us, so the sentence says which current the figure is at and
  // which one will actually run.
  betaLayoutsExposureTime: { ko: "노광 시간 계산", en: "Estimate exposure time" },
  // The grip's name, followed by the layout's own, as `패턴 순서 a` is on the
  // Job builder's list.
  betaLayoutsOrderHandle: { ko: "레이아웃 순서", en: "Layout order" },
  betaLayoutsExposureCalcIntro: {
    ko: "빔 전류와 도즈를 정하고 노광할 레이어를 고르면 예상 노광 시간을 계산합니다.",
    en: "Set a beam current and a dose, tick the layers to write, and the estimated exposure time follows.",
  },
  betaLayoutsExposureCalcSlotNote: {
    ko: "여기 적은 빔 전류로 계산한 값입니다. 실제로는 슬롯을 연 사람이 정한 전류로 노광하므로, 예약할 슬롯의 전류가 다르면 시간도 달라집니다.",
    en: "This is an estimate at the beam current you chose here. A slot runs at the current its operator fixed, so a slot at another current takes another time.",
  },
  // One group and not several, which the step's own card is for. #112 gave an
  // e-beam step a dose per layer, and a designer splitting doses has to run this
  // once per dose and add them. The sentence says so outright rather than
  // hinting, because the pair slot-fit.ts records under D130 is 92 minutes at
  // one dose and 1442 at two, and no single dose reaches the second.
  betaLayoutsExposureCalcOneDose: {
    ko: "도즈 하나로 고른 레이어를 모두 노광하는 경우를 계산합니다. 레이어마다 도즈를 다르게 주려면 공정 스텝에서 도즈를 여러 개 지정하세요.",
    en: "This prices one dose over every layer you tick. A step can name a dose per group of layers; that is on the step's own card.",
  },
  betaLayoutsExposureCalcNoDose: {
    ko: "도즈를 적으면 예상 시간을 계산합니다.",
    en: "Fill in a dose and the estimate follows.",
  },
  // The arm the first draft of this feature did not have, and the reason it
  // needs one: `estimateExposureTimeFromCharge` divides the charge by the
  // current, so a zero or empty box makes the whole estimate Infinity and the
  // page prints `Infinity 분`. A refusal is the honest answer and it belongs
  // beside the dose's, because the two boxes fail the same way.
  betaLayoutsExposureCalcNoCurrent: {
    ko: "빔 전류를 적으면 예상 시간을 계산합니다.",
    en: "Fill in a beam current and the estimate follows.",
  },
  betaLayoutsExposureCalcNoLayer: {
    ko: "노광할 패턴이 없습니다. 고른 레이어가 모두 정렬 마커나 필드 블록입니다.",
    en: "There is no pattern to write. Every layer ticked is an align marker or a field block.",
  },
  // Unit 204, the tone conversion. One contiguous block, appended beside the
  // calculator's, because the two dialogs stand in one control run.
  betaLayoutsConvert: { ko: "레지스트 타입 변환", en: "Convert resist tone" },
  // WHAT IT MAKES AND NOT WHAT IT DOES, because 변환 alone is the one word a
  // designer could read as changing the layout they are standing on. It makes a
  // second layout; the original is untouched. The sentence says that first.
  betaLayoutsConvertIntro: {
    ko: "P형 레지스트용 레이아웃을 새로 만듭니다. 고른 레이어의 도형 둘레로 폭이 isolation gap인 띠만 노광 영역으로 남기고, 고르지 않은 레이어는 그대로 복사합니다. 지금 레이아웃은 바뀌지 않고, 결과는 내 레이아웃에 한 장 더 생깁니다.",
    en: "This writes a new layout for a positive resist. On each layer you tick, the exposed area becomes an isolation-gap-wide moat around the drawn shapes; every other layer is copied through unchanged. The layout you are on does not change, and the result arrives as one more layout of yours.",
  },
  // The whole of why a positive layout is not an inversion, in the one place a
  // designer meets the choice. docs/layout-design-rules.md section 7 is the long
  // form and the figure is its: layer 100 alone is 225 mm².
  betaLayoutsConvertWhyMoat: {
    ko: "주변을 전부 노광하면 면적이 칩 전체가 되어 쓰기 시간을 감당할 수 없습니다. 그래서 반전이 아니라 띠만 노광합니다.",
    en: "Exposing the whole surrounding field would make the written area the whole chip, which no e-beam budget carries. So this draws the moat rather than an inversion.",
  },
  betaLayoutsConvertGap: { ko: "Isolation gap (µm)", en: "Isolation gap (µm)" },
  // 이 랩은 SiN 300 nm 기준 gap을 5 µm 씁니다. The old page handed the designer
  // an empty box and the convention lived in prose, so the number was typed from
  // memory every time. The box opens on it and says where it comes from.
  betaLayoutsConvertGapHint: {
    ko: "우리 연구실은 SiN 300 nm 기준으로 5 µm를 씁니다. 레이아웃 설계 규약의 생성 규칙이고, 다른 막이나 다른 선폭이면 값을 바꾸세요.",
    en: "Our lab uses 5 µm for SiN 300 nm. It is a generation rule in the layout design rules, so change it for another film or another linewidth.",
  },
  betaLayoutsConvertPickLayer: {
    ko: "변환할 레이어를 하나 이상 고르세요. 고르지 않은 레이어는 그대로 복사됩니다.",
    en: "Tick at least one layer to convert. Every layer you leave unticked is copied through unchanged.",
  },
  // The two the lab's template draws are off the list, which is #141's division
  // read the other way round: there a designer had to be able to see a ticked
  // marker layer to untick it, and here nothing is ticked to start with and
  // converting either of them is the one gesture this dialog must not offer.
  betaLayoutsConvertTemplateNote: {
    ko: "정렬 마커와 필드 블록 레이어는 목록에 없습니다. 레이아웃 템플릿이 그린 것이라 변환 대상이 아닙니다.",
    en: "The align-marker and field-block layers are not on this list. The layout template drew them, so they are not what this converts.",
  },
  betaLayoutsConvertNoLayer: {
    ko: "변환할 레이어가 없습니다. 이 레이아웃이 그리는 레이어가 모두 정렬 마커나 필드 블록입니다.",
    en: "There is no layer to convert. Every layer this layout draws is an align marker or a field block.",
  },
  // The figure's own blank sentence, and NOT the list's. The figure's default is
  // a dose's and reads `이 도즈가 가져가는 레이어가 모두 정렬 마커와 필드
  // 블록입니다`, which is false here twice over: there is no dose, and the
  // template layers are off this list. Nor is it the list's 하나 이상 고르세요,
  // because the two would then stand as one sentence twice on one dialog, which
  // is what `drive audit`'s repeatedNotices is for.
  betaLayoutsConvertFigureBlank: {
    ko: "고른 레이어가 없어서 그릴 것이 없습니다.",
    en: "Nothing is ticked, so there is nothing to draw.",
  },
  betaLayoutsConverting: { ko: "변환 중...", en: "Converting..." },
  // Beside a making dialog's title once the new layout's analysis is ready,
  // after `<name> 추가 중...` or `<name> 변환 중...`.
  betaLayoutsMadeDone: { ko: "완료!", en: "Done!" },
  // The ⁝ beside a layout's name, which holds 노광 시간 계산, 레지스트 타입 변환
  // and 정렬 마크 추가. Its name follows the layout's own like its neighbours'.
  betaLayoutsTools: { ko: "레이아웃 도구", en: "Layout tools" },
  // 정렬 마크 추가, in the owner's words: the item, the line-width box and the
  // two ticks. The arm box and the sentence under it are JobMaker's own keys.
  // A mark's centre box is `P x(µm)`, spelled in place the way
  // the Job's marker boxes spell it.
  betaLayoutsMarks: { ko: "정렬 마크 추가", en: "Add alignment marks" },
  betaLayoutsMarksCrossWidth: { ko: "십자 선 폭 (µm)", en: "Cross line width (µm)" },
  betaLayoutsMarksBrackets: { ko: "꺾쇠 넣기", en: "Add brackets" },
  betaLayoutsMarksClearExisting: { ko: "기존 99번 도형 지우기", en: "Remove the existing layer 99 shapes" },
  betaLayoutsMarksAdding: { ko: "추가 중...", en: "Adding..." },
  // Said on a press the route would refuse, one per thing that can be wrong, in
  // the order the boxes stand. The figures come off align-marks.ts.
  betaLayoutsMarksTooFew: { ko: "마크를 두 개 이상 입력하세요", en: "Enter two marks or more" },
  betaLayoutsMarksHalfRow: {
    ko: "{letter} 마크의 x와 y를 모두 입력하세요",
    en: "Enter both x and y for mark {letter}",
  },
  betaLayoutsMarksFar: {
    ko: "마크 중심은 ±{max} µm 안이어야 합니다",
    en: "A mark's centre has to be within ±{max} µm",
  },
  betaLayoutsMarksArmRange: {
    ko: "길이는 {min}–{max} µm입니다",
    en: "The arm is {min}–{max} µm",
  },
  betaLayoutsMarksWidthRange: {
    ko: "십자 선 폭은 {min} µm 이상이고 {max} µm보다 작아야 합니다",
    en: "The cross line width is at least {min} µm and less than {max} µm",
  },
  // 파일 정보, the ⁝ menu's first row, and the dialog it opens: the file's own
  // facts and the rename, which moved off the card at the owner's word.
  betaLayoutsInfo: { ko: "파일 정보", en: "File info" },
  betaLayoutsLayerList: { ko: "레이어 목록", en: "Layers" },
  betaLayoutsAlignMarks: { ko: "정렬 마크", en: "Alignment marks" },
  // The card's region fact, label then corners, the way `betaLayoutsSize` is composed.
  betaLayoutsPatternRegion: { ko: "패턴 영역", en: "Pattern region" },
  betaLayoutsDownload: { ko: "GDS 내려받기", en: "Download the GDS" },
  betaLayoutsDelete: { ko: "삭제", en: "Delete" },
  betaLayoutsDeleting: { ko: "삭제 중...", en: "Deleting..." },
  betaLayoutsNameLabel: { ko: "레이아웃 이름", en: "Layout name" },

  // Unit 5, the step registry. One contiguous block, appended, so a parallel
  // unit's additions merge beside it rather than through it.
  betaStepChipPrep: { ko: "칩 준비", en: "Chip prep" },
  betaStepChipPrepHelp: {
    ko: "기판을 고르고 알맞은 크기의 칩을 준비합니다.",
    en: "Choose a substrate and prepare a chip of the right size.",
  },
  betaStepCleaning: { ko: "표면 세정", en: "Surface cleaning" },
  betaStepCleaningHelp: {
    ko: "웨이퍼 표면의 오염이나 레지스트 잔여물을 제거합니다.",
    en: "Remove contamination or leftover resist from the wafer surface.",
  },
  betaStepResistCoating: { ko: "레지스트 도포", en: "Resist coating" },
  betaStepResistCoatingHelp: {
    ko: "레지스트를 칩 표면에 목표 두께에 맞도록 균일하게 도포합니다.",
    en: "Coat the chip surface evenly with resist, to the target thickness.",
  },
  betaStepEbeamLitho: { ko: "전자빔리소그래피", en: "E-beam lithography" },
  betaStepEbeamLithoHelp: {
    ko: "설계한 패턴대로 전자빔을 조사하고 현상액에 담궈 패턴을 레지스트에 전사합니다.",
    en: "Write the designed pattern with an electron beam, then develop it to transfer the pattern into the resist.",
  },
  betaStepEtch: { ko: "식각", en: "Etch" },
  betaStepEtchHelp: {
    ko: "반응성 가스를 이용해 레지스트에 전사된 패턴을 기판에 전사합니다.",
    en: "Transfer the pattern in the resist into the substrate with a reactive gas.",
  },
  betaStepCvd: { ko: "화학기상증착(CVD)", en: "Chemical vapour deposition (CVD)" },
  betaStepCvdHelp: {
    ko: "반응성 화학가스를 주입하여 칩 표면에 박막을 성장시킵니다.",
    en: "Feed in reactive gases to grow a film on the chip surface.",
  },
  betaStepPhotolitho: { ko: "포토리소그래피", en: "Photolithography" },
  betaStepPhotolithoHelp: {
    ko: "설계한 패턴대로 자외선을 조사하고 현상액에 담궈 패턴을 레지스트에 전사합니다.",
    en: "Expose the designed pattern with ultraviolet light, then develop it to transfer the pattern into the resist.",
  },
  betaStepMetalDeposition: { ko: "금속 증착", en: "Metal deposition" },
  betaStepMetalDepositionHelp: {
    ko: "금속 증기가 칩 표면에 붙도록 하여 금속층을 증착합니다.",
    en: "Deposit a metal layer by letting metal vapour land on the chip surface.",
  },
  betaStepCmp: { ko: "화학기계연마(CMP)", en: "Chemical mechanical polishing (CMP)" },
  betaStepCmpHelp: {
    ko: "칩 표면을 화학적&물리적 방식으로 갈아내어 평탄화합니다.",
    en: "Planarize the chip surface by grinding it down chemically and physically.",
  },
  betaStepDicing: { ko: "칩 다이싱", en: "Chip dicing" },
  betaStepDicingHelp: {
    // 마커 not 마크 until 2026-12-13, when the owner settled the word: a
    // 마크 is what a designer draws for the saw and a 마커 is the e-beam
    // alignment feature in layer 99 of `base.gds`. The dicing description
    // and the notices both say 마크, and this string was the one holdout.
    ko: "다이싱 마크에 맞춰 칩을 잘라냅니다.",
    en: "Cut the chips out along the dicing marks.",
  },
  betaStepCustom: { ko: "기타 공정", en: "Other process" },
  betaStepCustomHelp: {
    ko: "어닐링, 도핑 등 위 10가지 단계에 포함되지 않는 공정입니다.",
    en: "A process none of the ten above covers, such as anneal or doping.",
  },

  betaCatalogSubstrate: { ko: "기판", en: "Substrate" },
  // The sequence, directly above the bottles its stages name, which is the
  // order the admin page renders the sections in. 식각 레시피 is the same word
  // for the same kind of thing: a recipe published as a catalog entry.
  betaCatalogCleaningRecipe: { ko: "세정 레시피", en: "Cleaning recipe" },
  betaCatalogCleaningChemistry: { ko: "세정 약품", en: "Cleaning chemistry" },
  // The second recipe kind, above the resists and protectants its stages name,
  // for the reason the cleaning pair is in that order.
  betaCatalogCoatingRecipe: { ko: "도포 레시피", en: "Coating recipe" },
  // The two exposure recipes, which are a set of conditions rather than a
  // sequence of stages and are named the way the owner names them: 전자빔리소그래피
  // 레시피 도입, 포토리소그래피 레시피 도입. Each stands above the resists and
  // developers it names, for the reason the cleaning pair is in that order.
  betaCatalogEbeamRecipe: { ko: "전자빔 리소그래피 레시피", en: "E-beam lithography recipe" },
  betaCatalogPhotoRecipe: { ko: "포토리소그래피 레시피", en: "Photolithography recipe" },
  // 레지스트&기타 보호제 is the owner's own name for this one list, and the list
  // is one list on purpose: 공정 항목 관리에서는 도포 레시피와 레지스트&기타
  // 보호제만이 관리됨. Which of the two an entry is is a field on it, under
  // betaCatalogFieldCoatClass below.
  betaCatalogResist: { ko: "레지스트 및 기타 보호제", en: "Resists and protectants" },
  // The same catalog's box on a step that exposes one, where the list is
  // narrowed to the resists and the longer name would be the form promising
  // something the select does not offer. CATALOG_LABEL_ON_STEP is the table
  // that puts it there and says why one catalog can have two names.
  betaCatalogResistOnly: { ko: "레지스트", en: "Resist" },
  betaCatalogDeveloper: { ko: "현상액", en: "Developer" },
  // Renamed from 식각 가스·용액 when an entry stopped being the gas and became
  // the recipe. The gas is one of the fields the manager writes on it, and the
  // owner's rule is that a designer does not choose it.
  betaCatalogEtchRecipe: { ko: "식각 레시피", en: "Etch recipe" },
  betaCatalogFilm: { ko: "박막", en: "Film" },
  // The same catalog's box on an etch step, where it names the film already on
  // the chip rather than the one being put down. 하드마스크 물질도 따로
  // 공정항목 관리에 넣어주면 좋을듯.
  betaCatalogHardMaskFilm: { ko: "하드마스크 물질", en: "Hard mask material" },
  // The designation on a film entry, which is what that box offers. 하드마스크
  // 물질도 따로 공정항목 관리에 넣어주면 좋을듯... SiO2 같은거 설정하고.
  //
  // A tick, so its own label is the whole entry on the described line and the
  // word has to read as a claim about the film rather than as a question. 가능
  // is what carries that: 하드마스크 on its own would read as a classification
  // of what the entry IS, and a film is a film either way.
  betaCatalogFieldHardMask: { ko: "하드마스크 사용 가능", en: "Can be a hard mask" },
  // The third recipe kind, above the metals its stages name, for the reason the
  // other two pairs are in that order.
  betaCatalogDepositionRecipe: { ko: "증착 레시피", en: "Deposition recipe" },
  betaCatalogMetal: { ko: "금속", en: "Metal" },
  // The fourth and last recipe kind, above the two catalogs its stages name,
  // for the reason the other three pairs are in that order.
  betaCatalogPolishRecipe: { ko: "연마 레시피", en: "Polish recipe" },
  betaCatalogSlurry: { ko: "슬러리", en: "Slurry" },
  // 패드는 거칠기 기준으로 분류됨. (ex: 10um pad, 100um pad 등). The grain is in
  // the entry's own name, so this catalog's rows carry no field at all.
  betaCatalogPolishPad: { ko: "연마 패드", en: "Polish pad" },
  // The symbol itself is the entry's name, so this names the list and not the
  // quantity.
  betaCatalogUnit: { ko: "단위", en: "Units" },

  betaErrCatalogChoiceUnlisted: {
    ko: "고른 항목이 그 사이 목록에서 빠져 저장하지 않았습니다. 적은 내용은 그대로 있으니, 항목을 다시 고른 뒤 저장해주세요.",
    en: "Something you picked has left the list, so nothing was saved. What you typed is still here. Pick again, then save.",
  },
  betaErrCatalogEntryChanged: {
    ko: "그 사이 다른 사람이 이 항목을 고치거나 지워서 반영하지 않았습니다. 양식을 닫고 다시 열면 지금 내용이 보입니다.",
    en: "Someone else edited or deleted this entry. Your changes weren’t applied. Reopen the form to see the latest version.",
  },
  betaErrCatalogImageTooLarge: {
    ko: "이미지가 너무 큽니다. 4 MiB까지 올릴 수 있습니다.",
    en: "That image is too large. Up to 4 MiB.",
  },
  betaErrCatalogImageUnreadable: {
    ko: "이미지를 읽을 수 없습니다. PNG, JPEG, WebP 파일만 올릴 수 있고, 파일 이름의 확장자도 실제 형식과 같아야 합니다.",
    en: "That image could not be read. Only PNG, JPEG and WebP are accepted, and the extension has to match what the file actually is.",
  },
  betaErrCatalogOptionExists: {
    ko: "같은 이름의 항목이 이미 제공되고 있습니다.",
    en: "An option with that name is already being offered.",
  },

  // The bar's one way into this surface, and it says the same words as the
  // first tab because it lands on that tab: `catalogTabHref` gives the default
  // role the bare path, so this link and the strip's first entry are one URL.
  // `NavEntry`'s rule is that a destination and the link to it say one word, and
  // the Korean has always obeyed it here.
  //
  // THE ENGLISH DID NOT, AND D244 IS WHAT THAT COST. It read "Process catalog"
  // against the tab's "Process items", so an English reader on the roster saw
  // the bar and the strip one line apart naming the same page two ways with no
  // way to tell they were the same page. The Korean pair sat identical through
  // all of it. #145 is why the two came to be one line apart at all: the strip
  // used to live only inside the catalog.
  //
  // THE BAR GAVE THE WORD UP AND THE TAB KEPT IT, which is the only direction
  // that leaves the standing argument intact. That argument is the tab's:
  // 공정 항목 관리 is the materials half rather than the whole surface, so
  // "Process catalog" on a strip of three tabs would read as a claim that the
  // recipes beside it are not part of the catalog. Up here it never applied,
  // because the bar is one link and not a set to be read against each other.
  betaCatalogNav: { ko: "공정 항목 관리", en: "Process items" },
  // The materials half, named on the tab and in the page's own h1. It shares its
  // string with the bar entry above because they share a URL.
  betaCatalogAdminHeading: { ko: "공정 항목 관리", en: "Process items" },
  betaCatalogAdminIntro: {
    ko: "사용자들이 공정을 설계할 때 각 개별 공정마다 고를 수 있는 항목들을 설정합니다.",
    en: "Set up the options each process step offers a designer while they lay out a process.",
  },
  // 공정 항목 관리 탭과 공정 레시피 관리 탭을 분리하는게 어떨까 싶음. The
  // heading doubles as the word on the tab, which is the rule the bar already
  // follows: where you are and the link that got you there are one string.
  betaCatalogRecipeAdminHeading: { ko: "공정 레시피 관리", en: "Process recipes" },
  betaCatalogRecipeAdminIntro: {
    ko: "설계자가 한 번에 고르는 공정 레시피를 만들고 그 조건을 적습니다. 레시피가 이름 대는 항목은 공정 항목 관리 탭에서 먼저 등록해야 합니다.",
    en: "Build the recipes a designer picks in one go and write down the conditions each one fixes. What a recipe names has to be registered on the items tab first.",
  },
  // 각 단위별 SI 단위계 변환식을 관리함. Whoever edits the other two tabs edits
  // this one, since 아냐 단위 관리는 열어줘도 되긴할듯 replaced 단위 관리는 사이트
  // 관리자가 함. The heading doubles as the word on the tab, which is the rule
  // the other two follow.
  betaCatalogUnitAdminHeading: { ko: "단위 관리", en: "Units" },
  betaCatalogUnitAdminIntro: {
    ko: "기타 공정의 파라미터에 쓸 단위를 등록하고, 그 단위가 어떤 양의 단위인지(SI 차원)와 SI 단위로 바꾸는 계수·오프셋을 적습니다. 단위 앞에 붙는 µ, m, k 같은 접두사는 고를 수 있게 이미 들어 있으므로, 접두사가 없는 기본 단위만 등록하면 됩니다.",
    en: "Register the units a custom step's parameters may be written in, which quantity each one measures as its SI dimension, and the factor and offset that take it to SI. The prefixes in front of a unit are already offered, so only the unprefixed base unit needs a row.",
  },
  // 관리자 메뉴 안에 계정 관리/단위 관리를 넣으면 좋을듯. It names the strip
  // rather than listing what is on it, because what is on it is now four things
  // and a label that listed them would be a fifth list to keep in step.
  //
  // Only the site admin reads it. An operator's strip goes by `betaCatalogNav`,
  // which `adminMenuFor` in admin-menu.ts decides.
  //
  // IT NAMES THE BAR ENTRY AS WELL AS THE STRIP, which is 기존 "계정 관리" 탭 ->
  // "관리자 메뉴" 탭으로 바꾸기. The two share one string because they are one
  // destination: pressing the bar entry is how a reader reaches the strip, and
  // `NavEntry` in page-frame.ts holds that a destination and the link to it say
  // the same words. Nothing is named after the roster up there any more, which
  // is the whole of what the owner asked for: what the admin manages beside the
  // accounts is units, items and recipes.
  betaAdminMenuLabel: { ko: "관리자 메뉴", en: "Admin menu" },
  betaCatalogEmpty: { ko: "비어 있음", en: "Empty" },
  betaCatalogUsedBy: { ko: "쓰이는 단계", en: "Used by" },
  betaCatalogUsedByNone: {
    ko: "아직 어느 단계에서도 쓰지 않습니다.",
    en: "No step type draws on this list yet.",
  },
  /**
   * What the units list says in the place the others count steps.
   *
   * THE COUNT CANNOT SEE A UNIT, AND THE SENTENCE ABOVE WAS THEREFORE FALSE ON
   * SCREEN. Every other catalog is reached by an id a step names, so walking
   * the steps answers who draws on it. A unit is reached by the symbol a
   * designer types into the custom step's unit box, with the published symbols
   * offered through a datalist, which is what makes it a dictionary rather than
   * a foreign key. Driven and read: a freshly published unit's row said
   * `아직 어느 단계에서도 쓰지 않습니다` while the custom step's own box was
   * already offering it.
   */
  betaCatalogUsedByUnit: {
    ko: "기타 공정의 파라미터가 단위 칸에서 씁니다. 적은 기호가 이 목록의 이름과 같으면 같은 단위입니다.",
    en: "A custom step's parameters use these in the unit box. A typed symbol is this unit when it matches the name here.",
  },
  betaCatalogFieldLabel: { ko: "이름", en: "Name" },
  betaCatalogFieldLabelEn: { ko: "영문 이름", en: "English name" },
  betaCatalogFieldSpinCurve: { ko: "스핀 커브", en: "Spin curve" },
  betaCatalogFieldSpinCurveHint: {
    ko: "한 줄에 rpm, 두께(nm). 예: 1000, 520. 두 줄 이상.",
    en: "One line per point: rpm, thickness in nm, as in 1000, 520. Two lines minimum.",
  },
  betaCatalogFieldSubMaterial: { ko: "Sub 물질", en: "Substrate material" },
  betaCatalogFieldSubThicknessUm: { ko: "Sub 두께 (µm)", en: "Substrate thickness (µm)" },
  // µm, not nm. 하부 SiO2 두께 단위는 um로. A buried oxide is quoted in microns
  // by everybody who grows one, and 0021 divided the stored nanometres.
  betaCatalogFieldLowerOxideUm: { ko: "하부 SiO2 두께 (µm)", en: "Lower SiO2 thickness (µm)" },
  betaCatalogFieldTopMaterial: { ko: "상부 필름 물질", en: "Top film material" },
  betaCatalogFieldTopThicknessNm: { ko: "상부 필름 두께 (nm)", en: "Top film thickness (nm)" },
  // SI = 계수 × 값 + 오프셋. Neither caption ends in a parenthesis, which
  // catalog-details.ts says is load-bearing: `labelled` would read one as a unit
  // and print it after the figure.
  betaCatalogFieldSiFactor: { ko: "SI 변환 계수", en: "SI factor" },
  betaCatalogFieldSiOffset: { ko: "SI 변환 오프셋", en: "SI offset" },
  // 예를 들어서 W라고 하면 kg*m^2/s^3 이잖음. This caption ends in no parenthesis
  // for the same reason the two above it do not, and nor does any of the fifteen
  // answers below it.
  betaCatalogFieldSiDimension: { ko: "SI 차원", en: "SI dimension" },
  // The quantity's name and nothing else, which is a measurement and not a
  // style. These first carried their exponents as well, as `압력 (kg·m⁻¹·s⁻²)`,
  // so a manager could read what was being stored while choosing it. Driven at
  // 1440 through the verification harness: this select is 176px with 129px of
  // room once its arrow is counted, and the widest of those options measured
  // 154px in Korean and 199px in English, clipped by 25px and by 70px. The
  // exponents are what gets stored and units.ts's `siDimensionText` is what
  // prints them; the note under these boxes says so.
  betaSiDimensionTime: { ko: "시간", en: "Time" },
  betaSiDimensionLength: { ko: "길이", en: "Length" },
  betaSiDimensionPressure: { ko: "압력", en: "Pressure" },
  betaSiDimensionTemperature: { ko: "온도", en: "Temperature" },
  betaSiDimensionPower: { ko: "전력", en: "Power" },
  betaSiDimensionCurrent: { ko: "전류", en: "Current" },
  betaSiDimensionVoltage: { ko: "전압", en: "Voltage" },
  // One answer for Hz and for rpm, because a revolution is a count rather than
  // an SI quantity and a spin speed therefore has the dimension of a frequency.
  // The Korean names both because the lab says 회전수 and not 주파수 of a spinner;
  // the English is the quantity, which covers a revolution per minute exactly.
  betaSiDimensionFrequency: { ko: "주파수·회전수", en: "Frequency" },
  betaSiDimensionArea: { ko: "면적", en: "Area" },
  betaSiDimensionSpeed: { ko: "속도", en: "Speed" },
  betaSiDimensionVolumeFlow: { ko: "부피 유량", en: "Volumetric flow" },
  betaSiDimensionArealCharge: { ko: "면적당 전하량", en: "Charge per area" },
  betaSiDimensionArealEnergy: { ko: "면적당 에너지", en: "Energy per area" },
  betaSiDimensionConcentration: { ko: "농도", en: "Concentration" },
  betaSiDimensionNone: { ko: "무차원", en: "Dimensionless" },
  // What the dimension is stored as, then the arithmetic, then the one
  // circumstance that does not fit in a row.
  //
  // THE EXPONENTS ARE NAMED HERE BECAUSE THE SELECT HAS NO ROOM FOR THEM. The
  // options read 압력 and not 압력 (kg·m⁻¹·s⁻²), measured, so this sentence is
  // the only place a manager is told what the box actually writes down.
  //
  // 그 사정을 그 단위 행에 남겨라: sccm and slm are standard cubic centimetres and
  // litres per minute, and the word standard is a reference temperature and
  // pressure the symbol does not state. Their rows carry a volumetric flow,
  // which is exactly true for the arithmetic as written, and this is where a
  // manager meets what that leaves out. A molar reading would have baked 0 °C or
  // 25 °C into the stored number, and those two disagree by about nine percent.
  betaCatalogSiConversionHint: {
    ko: "SI 차원은 고른 양을 SI 기본단위(kg, m, s, A, K, mol, cd)의 지수로 저장합니다. 예를 들어 압력은 kg·m⁻¹·s⁻²이고, 지수가 같은 두 단위는 서로 비교할 수 있습니다. SI 값 = 계수 × 적은 값 + 오프셋. mm은 계수 0.001, 오프셋 없음. °C는 계수 1, 오프셋 273.15. 오프셋이 필요한 단위는 거의 없습니다. sccm과 slm의 차원은 부피 유량으로 적혀 있습니다. 표준 상태(기준 온도·압력)는 이 행에 들어 있지 않으므로, 몰유량이나 질량유량으로 바꿀 때는 기준 상태를 따로 정해야 합니다.",
    en: "The SI dimension stores the quantity you choose as exponents of the SI base units (kg, m, s, A, K, mol, cd). A pressure is kg·m⁻¹·s⁻², and two units whose exponents match are two units that can be compared. The SI value is factor times the figure plus the offset. A millimetre is a factor of 0.001 and no offset; a degree Celsius is a factor of 1 and an offset of 273.15. Almost no unit needs an offset. sccm and slm carry the dimension of a volumetric flow. The standard state their names refer to is not in the row, so converting either to a molar or mass flow needs a reference state stated separately.",
  },
  betaCatalogSiConversionMissing: {
    ko: "변환 계수가 없어 이 단위로 적은 값은 SI로 바꿀 수 없습니다.",
    en: "With no factor, a figure written in this unit converts to nothing.",
  },
  betaCatalogFieldEtches: { ko: "식각 대상", en: "Etches" },
  // The list, then the two boxes one row of it holds, which is how the gases
  // below are named too. 선택비가 레지스트별로 다름, so the list's own name
  // says which resist each figure belongs to and the row's boxes are the pair.
  // PER MASK MATERIAL AND NO LONGER PER RESIST. 하드마스크 물질도 따로 공정항목
  // 관리에 넣어주면 좋을듯 … 식각 레시피에서 선택비도 설정할 수 있도록. The
  // figure was always a fact about the pair of a chemistry and whatever is over
  // the chip, and the list now offers the hard masks as well, so every word here
  // that said 레지스트 said something narrower than the box does.
  //
  // The stored key of a row is still `resist`, which is not a contradiction:
  // these are the words on the screen and that is the name the lab's measured
  // rows were written under. catalog-details.ts's ResistSelectivity says so.
  betaCatalogFieldSelectivities: { ko: "마스크별 선택비", en: "Selectivity per mask" },
  betaCatalogFieldSelectivityMask: { ko: "마스크 물질", en: "Mask material" },
  betaCatalogFieldSelectivityRatio: { ko: "선택비", en: "Selectivity" },
  betaCatalogSelectivities: { ko: "개", en: "masks", enOne: "mask" },
  betaCatalogAddSelectivity: { ko: "마스크 물질 추가", en: "Add a mask material" },
  betaCatalogRemoveSelectivity: { ko: "마스크 물질 빼기", en: "Remove mask material" },
  betaCatalogSelectivityUnnamed: {
    ko: "마스크 물질을 고르지 않은 줄이 있습니다. 물질을 고르거나 그 줄을 빼 주세요.",
    en: "A selectivity row names no mask material. Choose one or take that row out.",
  },
  betaCatalogSelectivityRepeated: {
    ko: "같은 마스크 물질이 두 줄에 있습니다. 선택비는 물질마다 하나여야 합니다.",
    en: "One mask material appears on two rows. A material may carry one selectivity.",
  },
  betaCatalogSelectivityHint: {
    ko: "선택비는 (식각 대상 식각률)/(마스크 식각률)입니다. 1보다 작으면 마스크가 더 빨리 깎입니다. 측정한 물질만 적으면 됩니다. 레지스트와 하드마스크로 지정한 박막이 목록에 뜹니다.",
    en: "Selectivity is the target film's etch rate over the mask's. Below 1 the mask goes faster. Only list the materials you have measured. The list offers every resist and the films designated as hard masks.",
  },
  betaCatalogFieldEtchRate: { ko: "식각률 (nm/min)", en: "Etch rate (nm/min)" },
  betaCatalogFieldRfPowerW: { ko: "RF 파워 (W)", en: "RF power (W)" },
  betaCatalogFieldIcpPowerW: { ko: "ICP 파워 (W)", en: "ICP power (W)" },
  betaCatalogFieldPressureMtorr: { ko: "압력 (mTorr)", en: "Pressure (mTorr)" },
  // The list, then the two boxes one row of it holds. The list's own name is
  // what the row's facts line and the card's heading read.
  betaCatalogFieldEtchGases: { ko: "식각 가스", en: "Etch gases" },
  betaCatalogFieldEtchGas: { ko: "가스", en: "Gas" },
  betaCatalogFieldFlowSccm: { ko: "유량 (sccm)", en: "Flow (sccm)" },
  betaCatalogGases: { ko: "가스", en: "gases", enOne: "gas" },
  betaCatalogSccm: { ko: "sccm", en: "sccm" },
  betaCatalogAddGas: { ko: "가스 추가", en: "Add a gas" },
  betaCatalogRemoveGas: { ko: "가스 빼기", en: "Remove gas" },
  betaCatalogGasUnnamed: {
    ko: "이름이 비어 있는 가스가 있습니다. 가스 이름을 적거나 그 줄을 빼 주세요.",
    en: "A gas row has no name. Name the gas or take that row out.",
  },
  // The flag and its value in one box, which is what makes the two impossible
  // to disagree: a number here fixes the thickness, and a blank box leaves it
  // to the designer.
  betaCatalogFieldFixedThicknessNm: { ko: "고정 두께 (nm)", en: "Fixed thickness (nm)" },
  betaCatalogFieldFixedThicknessHint: {
    ko: "값을 적으면 화학기상증착 단계에서 두께가 이 값으로 고정됩니다. 비워 두면 설계자가 직접 적습니다.",
    en: "Fill this in and a CVD step using this film is fixed at that thickness. Leave it blank and the designer types their own.",
  },
  betaCatalogFieldSpinCurveImage: { ko: "스핀 커브 이미지", en: "Spin curve image" },
  betaCatalogFieldSpinCurveImageHint: {
    ko: "PNG, JPEG, WebP 파일을 올립니다. 4 MiB까지, 다시 올리면 전에 올린 이미지를 대신합니다.",
    en: "A PNG, JPEG or WebP, up to 4 MiB. Uploading again replaces what is there.",
  },
  betaCatalogEdit: { ko: "항목 수정", en: "Edit entry" },
  betaCatalogImagePick: { ko: "이미지 선택", en: "Choose an image" },
  betaCatalogImageOvertaken: {
    ko: "항목은 저장했지만, 그 사이 다른 사람이 이 항목을 바꿔서 이미지는 올리지 않았습니다. 지금 내용을 확인한 뒤 다시 올려주세요.",
    en: "The entry was saved, but somebody else changed it before the image went up, so the image was not added. Check what the entry says now, then upload again.",
  },
  betaCatalogImageRefused: {
    ko: "항목은 저장했지만 이미지는 받지 못했습니다. 전에 올린 이미지는 그대로입니다.",
    en: "The entry was saved and the picture was not. The one already stored is untouched.",
  },
  betaCatalogPairHeading: { ko: "짝이 되는 레지스트", en: "The resists it develops" },
  betaCatalogPairKept: { ko: "목록에서 내려간 레지스트와의 짝", en: "Pairings with resists that left the list" },
  betaCatalogPairNone: {
    ko: "아직 짝을 정하지 않아, 모든 레지스트에서 고를 수 있습니다.",
    en: "No pairing stated yet, so it is offered against every resist.",
  },
  betaCatalogPairNoResists: {
    ko: "레지스트 목록이 비어 있어 짝을 정할 수 없습니다.",
    en: "There are no resists on the list to pair this with yet.",
  },
  betaCatalogAdd: { ko: "추가", en: "Add" },
  betaCatalogAdding: { ko: "추가 중...", en: "Adding..." },
  betaCatalogDelete: { ko: "삭제", en: "Delete" },
  betaCatalogDeleting: { ko: "삭제 중...", en: "Deleting..." },
  betaCatalogDeleteWarning: {
    ko: "이 항목을 삭제합니다. 이 항목을 쓴 공정 스텝이나 공정 조건이 있으면 그 기록은 그대로 남고 목록에서만 사라집니다. 같은 이름으로 다시 추가하면 그 항목이 다시 제공됩니다.",
    en: "This deletes the entry. If a process step or a process condition already used it, that record stays and only the list loses it. Adding the same name again offers that entry once more.",
  },
  betaCatalogDeleted: { ko: "삭제했습니다.", en: "Deleted." },
  // Says the count rather than "some", because the manager's next question is
  // how much history this name is carrying and the number is the answer.
  betaCatalogDeletedKept: {
    ko: "삭제했습니다. 이 항목을 쓴 기록이 있어 기록은 그대로 남습니다.",
    en: "Deleted. A record already used it, so that record stays.",
  },
  // A labelled figure after the sentence, which is this site's grammar for a
  // count: the manager's next question is how much history the name carries.
  betaCatalogDeletedUses: { ko: "쓰인 기록", en: "Records using it" },
  // D21. Erasing a resist empties the pairing of any developer that named only
  // it, and an empty pairing means every resist, so that developer is offered
  // to every exposure step again. The row said so afterwards in the same
  // sentence a never-paired developer carries, and the person who pressed the
  // can was told nothing at all.
  //
  // It says what is true now rather than what was lost, because what the
  // manager has to decide is whether to go and pair those developers again,
  // and `짝이 사라졌습니다` does not tell them what the page will now offer.
  // The names follow as a labelled run, which is this site's grammar for a
  // list of facts after a sentence.
  betaCatalogDeletedUnpaired: {
    ko: "짝이 비어 이제 모든 레지스트에서 고를 수 있는 현상액",
    en: "Developers left with no pairing, so every resist now offers them",
  },
  // D194, the second failure a delete can leave behind. A developer whose
  // pairings all point at resists that are off the list is offered against no
  // resist a designer can pick. It is the opposite of the one above and was
  // equally silent: the manager was told the entry was kept, or erased, and
  // nothing about what stopped being reachable.
  //
  // IT NAMES THE RESIST AND NOT THE STEP, WHICH A READER MEASURED. An earlier
  // draft said 새 스텝에서는 고를 수 없게 된, and that is wider than the truth:
  // `developersFor` narrows by the resist in force, so with no resist chosen,
  // or with one the designer typed, every developer still stands. What the
  // stranded one has lost is the listed resists, which is what this says.
  //
  // It says what is true now rather than what was lost, for the reason the
  // comment above gives.
  betaCatalogDeletedStranded: {
    ko: "짝인 레지스트가 모두 목록에서 빠져 이제 어느 레지스트에서도 고를 수 없는 현상액",
    en: "Developers whose every paired resist has left the list, so no listed resist offers them",
  },
  betaCatalogRevived: {
    ko: "같은 이름으로 전에 쓰던 항목이 있어 그 항목을 다시 제공합니다. 지난 기록도 그대로 이어집니다.",
    en: "An entry under that name was here before, so it is being offered again and its past records carry on.",
  },
  // The trail under each of the three tabs. Its lines are built in
  // lib/beta/catalog-history.ts, which puts the form's own captions in front of
  // the values.
  betaCatalogHistoryHeading: { ko: "수정 기록", en: "Edit history" },
  betaCatalogHistoryEmpty: {
    ko: "아직 수정 기록이 없습니다. 기록을 남기기 전에 고친 것은 나오지 않습니다.",
    en: "No edits recorded yet. Changes made before recording started are not listed.",
  },
  betaCatalogHistoryLimit: { ko: "최근 {count}건만 보입니다.", en: "Only the latest {count} are listed." },
  betaCatalogHistoryAdded: { ko: "추가", en: "Added" },
  betaCatalogHistoryRevived: { ko: "복원", en: "Restored" },
  betaCatalogHistoryEdited: { ko: "수정", en: "Edited" },
  betaCatalogHistoryArchived: { ko: "보관", en: "Archived" },
  betaCatalogHistoryErased: { ko: "삭제", en: "Deleted" },
  betaCatalogHistoryPictured: { ko: "이미지 올림", en: "Uploaded image" },
  betaCatalogHistoryListChanged: { ko: "바뀜", en: "changed" },
  betaCatalogHistoryBlank: { ko: "비어 있음", en: "blank" },
  betaCatalogHistoryTicked: { ko: "체크함", en: "ticked" },
  betaCatalogHistoryUnticked: { ko: "체크 안 함", en: "not ticked" },
  betaCatalogHistoryNobody: { ko: "이름을 알 수 없음", en: "Name unknown" },
  betaCatalogSpinCurveHeading: { ko: "스핀 커브", en: "Spin curve" },
  betaCatalogColRpm: { ko: "rpm", en: "rpm" },
  betaCatalogColThickness: { ko: "두께", en: "Thickness" },
  betaCatalogSpinCurveAbsent: { ko: "스핀 커브 없음", en: "No spin curve" },
  betaCatalogNoSpinCurve: {
    ko: "측정된 스핀 커브가 없습니다.",
    en: "No measured spin curve.",
  },
  /**
   * D13 and D150. A resist can carry two pictures of one quantity, a photo
   * somebody uploaded and a chart drawn from the points somebody typed, and
   * nothing said which was which or whose they were. These two lines are the
   * difference, spoken after the entry's own name: under each picture on
   * /steps/<type>, and as the popup's heading on 공정 항목 관리, where the
   * pictures open from a link.
   */
  betaCatalogSpinCurvePhoto: {
    ko: "올린 스핀 커브 사진",
    en: "Uploaded spin-curve photo",
  },
  betaCatalogSpinCurveDrawn: {
    ko: "적어 넣은 점으로 그린 스핀 커브",
    en: "Spin curve drawn from the entered points",
  },
  betaCatalogSpinCurvePhotoLink: { ko: "스핀 커브 사진", en: "Spin curve photo" },
  betaCatalogSpinCurveChartLink: { ko: "스핀 커브 그래프", en: "Spin curve graph" },
  betaCatalogSpinCurveUnreadable: {
    ko: "스핀 커브를 읽을 수 없습니다. 한 줄에 rpm과 두께(nm) 두 숫자를 쉼표로 적고, 두 줄 이상 적어 주세요.",
    en: "That spin curve could not be read. Put two numbers on each line, rpm then thickness in nm, on at least two lines.",
  },

  betaStepsNav: { ko: "공정 정보", en: "Process info" },
  betaStepsHeading: { ko: "11가지 공정", en: "The eleven processes" },
  // True whether nothing was ever added or everything was retired. The designer
  // only ever reads the offered half, so it cannot tell the two apart and must
  // not claim one of them.
  betaStepsChoicesEmpty: {
    ko: "지금 고를 수 있는 항목이 없습니다.",
    en: "Nothing to pick here yet.",
  },
  betaCatalogUnitNm: { ko: "nm", en: "nm" },
  betaStepsChoicesHeading: { ko: "고를 수 있는 항목", en: "What you can pick" },
  // Narrowed when the conditions section landed above it on the step type's own
  // page. It used to end "값만 적습니다", which was the whole answer while this
  // was a line in a list; under a heading asking what you can pick, directly
  // beneath a section that has just said the values are written per step, that
  // clause was the same sentence twice.
  betaStepsNoCatalog: {
    ko: "이 단계에는 고를 수 있는 재료 목록이 없습니다.",
    en: "This step has no list of materials to pick from.",
  },

  // beta slots (unit 6, reshaped by unit 13): equipment time a process operator
  // opens for one process. An e-beam slot is a timed window rationed in
  // minutes; a CVD or dicing slot is a date with no limit on who asks.
  betaSlotsNav: { ko: "공정 슬롯", en: "Process slots" },
  betaSlotsHeading: { ko: "공정 슬롯", en: "Process slots" },
  // `IntroAfter` carries the Korean verb because Korean puts it after the link
  // and English puts it before, so in English it is the full stop alone.
  betaSlotsIntroBefore: {
    ko: "공정 담당자가 슬롯을 열어주면 내 레이아웃을 의뢰할 수 있습니다. 의뢰 전에는 반드시 ",
    en: "Once a process manager opens a slot, you can commission your layout into it. Be sure to read the ",
  },
  betaSlotsIntroLink: { ko: "의뢰 시 유의사항", en: "commissioning notices" },
  betaSlotsIntroAfter: { ko: "을 참고해 주세요.", en: " before you do." },
  // Keep room for the run names above the month. In Korean the link
  // starts the shorter reminder, so it has no opening words.
  betaSlotsHaltedIntroBefore: { ko: "", en: "Read the " },
  betaSlotsHaltedIntroAfter: {
    ko: "을 꼭 읽어 주세요. 정기 배치 중단(담당자가 직접 열기) · ",
    en: " first. Placement stopped (managers open slots manually) · ",
  },
  betaSlotsEmpty: { ko: "열려 있는 공정 슬롯이 없습니다.", en: "No process slots are open." },

  // D59. The label over the run of months that hold something. The grid shows
  // one month and this says where else anything is, from the list the page was
  // already handed.
  betaSlotsMonthsWithSlots: { ko: "슬롯이 열린 달", en: "Months with open slots" },
  // What the figure beside a month is, for the reader who gets no dot to go on.
  // SlotMonth.tsx says why the visible text and the accessible name answer the
  // same question differently.
  betaSlotsMonthSlotCount: { ko: "열린 슬롯", en: "open slots" },

  // D60. The designer's way out of a day panel. Booking starts from a chip's
  // own step, because the question a booking answers is which step goes in this
  // slot, so this is a route rather than a form and the boundary does not move.
  // Three keys for one sentence, like betaSlotsIntro above, because `translate`
  // holds no interpolation and a link spliced into a Korean sentence and an
  // English one needs two different splices.
  betaSlotsBookFromChipBefore: {
    ko: "이 슬롯에 공정을 신청하려면 ",
    en: "To ask for a place in a slot, start from a step in ",
  },
  betaSlotsBookFromChipLink: { ko: "내 공정 플로우", en: "your process flows" },
  betaSlotsBookFromChipAfter: {
    ko: "에서 해당 스텝을 열고 신청해 주세요.",
    en: ".",
  },

  betaSlotsStepEbeamLitho: { ko: "e-beam 노광", en: "E-beam litho" },
  betaSlotsStepCvd: { ko: "CVD", en: "CVD" },
  betaSlotsStepDicing: { ko: "다이싱", en: "Dicing" },

  betaSlotsOpenedBy: { ko: "연 사람", en: "Opened by" },
  betaSlotsWindowLength: { ko: "가용시간", en: "Available time" },
  betaSlotsDate: { ko: "날짜", en: "Date" },
  betaSlotsBeamCurrent: { ko: "빔 전류", en: "Beam current" },
  // The window-length line's counterpart on a date slot, which has no length at
  // all. A date slot takes however many requests arrive, so this says so rather
  // than showing a figure that would have to be invented.
  betaSlotsIntake: { ko: "의뢰 접수", en: "Intake" },
  betaSlotsIntakeUnlimited: { ko: "제한 없음", en: "No limit" },
  betaSlotsMinutes: { ko: "분", en: "min" },
  betaSlotsClosedAt: { ko: "닫은 시각", en: "Closed" },

  betaSlotsMemoHeading: { ko: "공정 관리자 메모", en: "Note from the process manager" },

  betaSlotsOpenHeading: { ko: "공정 슬롯 열기", en: "Open a process slot" },
  betaSlotsFieldStepType: { ko: "공정 종류", en: "Step type" },
  // `시작` stood here and unit 148 removed it with the box: the lab decides
  // which day an e-beam run happens and never the hour.
  betaSlotsFieldDuration: { ko: "가용시간 (분)", en: "Available time (minutes)" },
  betaSlotsFieldOnDate: { ko: "날짜", en: "Date" },
  betaSlotsFieldOnDateHint: {
    ko: "의뢰 수에는 제한이 없습니다.",
    en: "There is no limit on how many people commission into it.",
  },
  betaSlotsFieldBeamCurrent: { ko: "빔 전류", en: "Beam current" },
  betaSlotsFieldBeamCurrentHint: {
    ko: "들어온 작업 전부가 이 전류로 돌아갑니다.",
    en: "Everything booked into it runs at this current.",
  },
  betaSlotsFieldMemo: { ko: "의뢰자에게 전달할 메모", en: "Note to whoever commissions" },
  betaSlotsFieldMemoHint: {
    ko: "의뢰자에게 적은 그대로 보입니다.",
    en: "Whoever commissions into this slot sees it exactly as you type it.",
  },
  betaSlotsFieldRequirementSet: { ko: "레이아웃 조건", en: "Layout requirements" },
  betaSlotsRequirementSetNone: { ko: "조건 없음", en: "None" },
  betaSlotsRequirementSetKancEbeamV1: { ko: "KANC e-beam", en: "KANC e-beam" },

  betaSlotsOpen: { ko: "공정 슬롯 열기", en: "Open the process slot" },
  betaSlotsOpening: { ko: "여는 중...", en: "Opening..." },
  betaSlotsEdit: { ko: "수정", en: "Edit" },
  betaSlotsEditHeading: { ko: "공정 슬롯 수정", en: "Edit the process slot" },
  betaSlotsSave: { ko: "저장", en: "Save" },
  betaSlotsSaving: { ko: "저장 중...", en: "Saving..." },
  betaSlotsCancel: { ko: "취소", en: "Cancel" },
  /**
   * The day panel's bar, once its form is open.
   *
   * It needed a word the moment the bar got one. D63 took the bar from a
   * bordered box holding a lone `+` to a labelled pill, and `공정 슬롯 열기` is
   * also what `betaSlotsOpen` puts on that form's own submit, so the shut bar
   * and the submit under it printed the same two words doing two different
   * things. The accessible names still differed, since the bar carries its
   * date, but what a reader sees is the text.
   *
   * `betaFlowAddStepClose`'s shape, which is the surface's answer already:
   * literal in Korean, where `[공정 슬롯 열기] 닫기` parses the way
   * `[스텝 추가] 닫기` does, and the thing itself in English, where a literal
   * mirror reads as nonsense.
   */
  betaSlotsOpenBarClose: { ko: "공정 슬롯 열기 닫기", en: "Close the slot form" },
  betaSlotsClose: { ko: "공정 슬롯 닫기", en: "Close the process slot" },
  betaSlotsClosing: { ko: "닫는 중...", en: "Closing..." },
  betaSlotsCloseWarning: {
    ko: "닫으면 더 이상 의뢰를 받지 않습니다. 공정 슬롯 기록은 지워지지 않고 남습니다.",
    en: "Closing stops new commissions. The slot itself is kept as a record and is not deleted.",
  },

  // Unit 7, the chip and its process flow. Appended as one block so a parallel
  // unit's keys merge beside these rather than through them.
  // beta home (the workbench): what a signed-in designer lands on. The
  // slot-model explanation that used to sit beside it is gone, and so is the
  // page it had moved to: 이 사이트가 어떻게 돌아가는지 페이지 삭제.
  //
  // Two more keys went the same way. 레이아웃을 올리고, 칩의 공정을 짜고~ 문구
  // 삭제 took the sentence that said what the surface was for, which the
  // designer's own work above it already says. 카드 안에 있는 "열기" 문구 삭제.
  // 어차피 카드 누르면 이동함 took the word inside each card: the card is the
  // link, so the word was a second control that was not one.
  betaIntroWatch: { ko: "소개 영상 보기", en: "Watch the introduction" },
  betaIntroTitle: { ko: "{seconds}초로 보는 사용법", en: "How it works in {seconds} seconds" },
  betaIntroLayout: {
    ko: "첫 공정을 만들면 이 자리에 내 레이아웃 그림이 나옵니다.",
    en: "Your layout will appear here once you create your first flow.",
  },
  betaIntroSound: { ko: "소리 켜고 처음부터", en: "Restart with sound" },
  betaIntroFailed: {
    ko: "영상을 불러오지 못했습니다. 재생을 눌러 다시 시도하세요.",
    en: "The video could not load. Select Play to try again.",
  },
  betaIntroPlay: { ko: "재생", en: "Play" },
  betaIntroPause: { ko: "일시 정지", en: "Pause" },
  betaIntroSeek: { ko: "재생 위치", en: "Playback position" },
  betaIntroMute: { ko: "소리 끄기", en: "Mute" },
  betaIntroUnmute: { ko: "소리 켜기", en: "Unmute" },
  betaIntroCaptions: { ko: "한국어 자막만 제공됩니다.", en: "Korean captions only." },
  betaHomeHeading: { ko: "{name} 님의 작업", en: "{name}'s work" },
  // What the hero says about the flow it is showing. Two of them are the two
  // normal empty states, a designer with no flow at all and a flow with no
  // layout chosen, and each is an element of its own rather than a blank frame.
  betaHomeNoFlow: { ko: "아직 짜 놓은 공정이 없습니다.", en: "You have not laid out a process flow yet." },
  betaHomeNoFlowStart: { ko: "공정 짜기", en: "Lay out a flow" },
  betaHomeFlowNoLayout: { ko: "이 공정에 고른 레이아웃이 없습니다.", en: "No layout is chosen for this flow." },
  betaHomeStepsDone: { ko: "스텝 완료", en: "steps complete" },
  betaHomeCompletionPending: { ko: "최종 완료 보류", en: "Final confirmation pending" },
  betaHomeFlowUnplanned: { ko: "아직 단계가 없습니다.", en: "No steps yet." },
  // `step` in English in both languages, which is the owner's own spelling of
  // what he asked the spine's label to say: stepN. [공정이름].
  betaHomeFlowNow: { ko: "지금 step{position}. {step}", en: "now at step{position}. {step}" },
  betaChipsNav: { ko: "내 공정", en: "My process" },
  // D39 took `목록` out and left the rest, which is the half of that row that
  // needs nobody's preference. An `h1` standing over a list does not have to
  // say it is a list, and that word was the only one carrying no information.
  //
  // WHAT IT DOES NOT FIX IS THE OVERLAP WITH THE NAV PILL, deliberately. The
  // pill above reads 내 공정 and two readers each concluded that this heading
  // repeating it is the owner's call rather than a defect. Both ways out cost
  // something they should weigh: dropping the heading leaves the document with
  // no top-level name, and the count the row suggests instead runs against the
  // owner's own recorded instruction on this very page,
  // `"필요한 공정 슬롯 수 N", "N개 슬롯 지정됨" -> 문구 삭제. 굳이 보여줄 필요
  // 없을 듯.`, which chips/page.tsx quotes.
  betaChipsHeading: { ko: "내 공정 플로우", en: "My process flows" },
  // 공정 플로우 and not 칩, because it is the page's own line and the page is
  // titled 내 공정 플로우. The can on a row keeps 칩 삭제: that one really does
  // take the piece of silicon's whole record, which is what its warning says.
  betaChipsEmpty: { ko: "제목 옆 +를 눌러 첫 공정 플로우를 만드세요.", en: "Select + beside the heading to create your first process flow." },
  // The name of what the + adds, which is what AddButton reads as its subject,
  // so it is a noun phrase and not 추가하기. It heads nothing: the section it
  // titled is gone and the + now sits on the page's own heading line, where
  // this is the only thing in the control's name saying what it adds.
  betaChipsNewHeading: { ko: "새 공정 플로우", en: "New process flow" },
  // The one place this form chooses 칩 over 공정 플로우, because this is the one
  // answer that names the piece of silicon rather than the process on it: it is
  // what the designer writes on the carrier and looks for in the box, and it is
  // the record's name down the listing.
  betaChipsFieldName: { ko: "칩 이름", en: "Chip name" },
  betaChipsFieldLayout: { ko: "레이아웃", en: "Layout" },
  betaChipsLayoutNone: { ko: "레이아웃 없음", en: "No layout" },
  betaChipsNoLayoutAvailable: {
    ko: "업로드한 레이아웃이 없습니다.",
    en: "You have uploaded no layouts.",
  },
  // Unit 10, the commission. The question at chip creation, and everything that
  // follows from the answer.
  betaChipsFieldEbeamMode: { ko: "전자빔 공정은 어디서 하나요", en: "Who runs the electron-beam work" },
  betaChipsModeSelfRun: { ko: "직접 공정", en: "I run it myself" },
  betaChipsModeCommissioned: { ko: "의뢰 공정", en: "The facility runs it" },
  // One sentence, because the reader of this one has not answered the question
  // yet. It used to carry the rule about changing the answer after a commission
  // exists, which is a rule about a thing that does not exist for them.
  betaChipsModeUnanswered: {
    ko: "둘 중 하나를 고르세요.",
    en: "Pick one.",
  },
  // Unit 154. The box itself is captioned `betaCatalogSubstrate`, which is the
  // one name 기판 has everywhere on this surface; these two are the sentences
  // this form needs and the step form does not.
  //
  // The subject is named, unlike betaChipsModeUnanswered's 둘 중 하나를 고르세요,
  // so the hint stays clear beside the layout field.
  betaChipsSubstrateUnanswered: {
    ko: "기판을 고르세요.",
    en: "Pick a substrate.",
  },
  // NO `betaChipsNoSubstrateAvailable` BESIDE THESE, and the reason is measured
  // rather than assumed. This form grew one, by analogy with the layout box's
  // 업로드한 레이아웃이 없습니다, on the assumption that an empty substrate
  // catalog is a form nobody can submit. Driven at unit 154 with every live
  // substrate retired: the box still offers 기타(직접입력), a typed name still
  // creates the chip, and the sentence would have told the designer to go and
  // wait for a manager who was not needed.
  // `"필요한 공정 슬롯 수 N", "N개 슬롯 지정됨" -> 문구 삭제. 굳이 보여줄 필요
  // 없을 듯.` The pair of counts the listing row used to compare is gone with
  // unit 147 and so are its two keys. This one stays, and it is the one the
  // owner asked to be louder rather than fewer: the spine marks a step nobody
  // has booked, per step, where there is no count beside it to compare against.
  betaChipsUnslotted: { ko: "슬롯 미지정", en: "no slot" },
  betaChipsCreate: { ko: "공정 플로우 추가", en: "Add the flow" },
  betaChipsCreated: { ko: "‘{name}’ 플로우를 만들었습니다.", en: "Created the flow “{name}”." },
  betaChipsCreateFailed: { ko: "‘{name}’ 플로우를 만들지 못했습니다.", en: "Could not create the flow “{name}”." },
  betaChipsFileRetry: {
    ko: "‘{name}’ 플로우를 만들지 못했습니다. 파일을 다시 넣어 주세요.",
    en: "Could not create the flow “{name}”. Please load the file again.",
  },
  betaChipsCreating: { ko: "추가 중...", en: "Adding..." },
  betaChipsOpen: { ko: "공정 편집", en: "Open the flow" },
  /* THE OWNER'S OWN LABEL, IN BOTH LANGUAGES. `공정 플로우 목록 페이지에서 "Job
     info" 버튼(어디에 두어야 할지는 고민해봐야할듯)을 누르면 저장된 Job 목록이 뜨고
     클릭해서 볼 수 있도록.` He named the button in English and it is the machine's
     own word for what is behind it, so neither column translates it.

     THE COUNT IS IN THE LABEL BECAUSE THE PRESS IS OTHERWISE A GUESS. It is how
     many cassette loadings are saved under this flow's exposures, so a reader can
     see there is one before opening a dialog to find out. The control is only
     drawn where that count is above zero: measured on the live database on
     2026-12-14, two of thirty-six flows have an e-beam step at all, so a button
     on every row would be thirty-four rows carrying a press that opens an empty
     box. */
  betaChipsJobInfo: { ko: "Job info ({count})", en: "Job info ({count})" },
  betaChipsJobInfoHeading: { ko: "저장된 Job 목록", en: "Saved Jobs" },
  /* `한 플로우에 여러 전자빔리소그래피 스텝이 있을 수 있으니 어느 step에 속한 Job
     목록인지도 구분해서 뜨면 좋겠지.` Not a guess about the future: one of the two
     flows that have an e-beam step has two of them. Each group is headed
     `step{n}. {process}`, which is `betaHomeFlowNow`'s spelling and NOT the
     spine's: a vertebra's own name is the bare position and the process, with no
     word in front of the number. This list is read with the popup covering the
     row it came from, so the number has to say what it is. */
  betaChipsJobInfoStep: { ko: "step{position}. {process}", en: "step{position}. {process}" },
  // The eye beside the pen: the whole flow as text, nothing to edit.
  betaChipsReadout: { ko: "공정 정보 보기", en: "View the flow" },
  betaChipsReadoutBlank: { ko: "아직 적은 내용이 없습니다.", en: "Nothing written yet." },
  betaChipsSteps: { ko: "스텝", en: "steps", enOne: "step" },
  betaChipsNoLayout: { ko: "레이아웃 없음", en: "no layout" },
  // Unit 138, the copy. 공정 복제 and not 칩 복제: what is copied is the process,
  // and the chip it lands on is a new piece of silicon the designer has not
  // prepared yet.
  betaChipsDuplicate: { ko: "공정 복제", en: "Duplicate the flow" },
  betaChipsDuplicating: { ko: "복제 중...", en: "Duplicating..." },
  // What the browser appends to the source's name to name the copy, which is
  // where a language belongs: the server has no reader's language to pick one
  // with. The joining space is the component's, because both languages want it.
  betaChipsDuplicateSuffix: { ko: "복제", en: "copy" },
  // Above the layout rows in the list's 공정 복제 popup, which is where the
  // copy's layout is now picked.
  betaChipsDuplicateSays: {
    ko: "스텝과 조건은 그대로 복사됩니다. 복사본에 쓸 레이아웃을 고르세요.",
    en: "The steps and their conditions are copied. Choose the layout for the copy.",
  },
  betaChipsDelete: { ko: "칩 삭제", en: "Delete the chip" },
  betaChipsDeleting: { ko: "삭제 중...", en: "Deleting..." },
  // What it costs, in the order a designer loses it. 삭제시 모든 기록 다 삭제,
  // and a booking is the one thing in that list that somebody else is holding.
  betaChipsDeleteWarning: {
    ko: "이 칩의 스텝과 의뢰, 잡아둔 슬롯 예약까지 모두 함께 지워집니다. 되돌릴 수 없습니다.",
    en: "Every step, every commission and every slot booking under this chip goes with it. This cannot be undone.",
  },
  // The spine. The count says where the flow stands in one glance; the segments
  // are what move it.
  betaChipsProgress: { ko: "진행도", en: "Progress" },
  betaChipsStepsDone: { ko: "스텝 완료", en: "steps done" },
  betaChipsDone: { ko: "완료", en: "done" },
  betaChipsNoSteps: { ko: "스텝 없음", en: "no steps" },
  betaChipsCurrentStep: { ko: "지금 여기", en: "you are here" },

  // Unit 137, closing a finished flow.
  //
  // 최종 완료 AND NOT 완료, WHICH IS THE ONE WORD THIS BLOCK HAD TO GET RIGHT.
  // `betaChipsDone` above is 완료 and is already on every row, as the unit of
  // `7/11 완료`, and every vertebra of the spine says 여기까지 완료 or 완료
  // 취소. A control called 완료 beside those would read as a seventeenth mark on
  // the same scale. The owner's own words are 공정 최종 완료 처리, and 최종 is
  // exactly what separates the two: the marks say which steps are done, this
  // says the process is closed.
  betaChipsComplete: { ko: "공정 최종 완료", en: "Close the flow" },
  betaChipsCompleting: { ko: "처리 중...", en: "Closing..." },
  // 되돌리기 and not 완료 취소, which is the spine's word for clearing a step's
  // mark. This takes nothing off the spine.
  betaChipsReopen: { ko: "완료 되돌리기", en: "Reopen flow" },
  betaChipsReopening: { ko: "되돌리는 중...", en: "Reopening..." },
  // The state itself, as a fact on the listing row and as the badge on the
  // chip's own page. One string for both, because it is one fact.
  betaChipsCompleted: { ko: "공정 최종 완료", en: "flow closed" },
  // The question, at the moment the last mark goes on. 척추를 끝까지 채우면
  // 공정 최종 완료 처리를 할 것인지를 묻는 팝업.
  betaChipsCompleteAsk: { ko: "공정을 최종 완료 처리할까요?", en: "Close this flow?" },
  // What saying yes costs, which is nothing a designer cannot take back. Said
  // because the loudest word on the dialog is 최종 and a reader is owed the
  // sentence that says 최종 does not mean frozen.
  betaChipsCompleteAskSays: {
    ko: "모든 스텝에 완료 표시가 찍혔습니다. 최종 완료 처리해도 스텝은 그대로 고칠 수 있고, 칩 페이지에서 언제든 되돌릴 수 있습니다.",
    en: "Every step now carries a mark. Closing the flow leaves every step editable, and the chip's own page takes it back whenever you want.",
  },
  // The two questions a flow with something still empty is asked first. 1차 lists
  // the empty parameters, 2차 takes the 실측값.
  betaChipsReviewOwed: { ko: "미입력 항목 확인", en: "Review missing parameters" },
  betaChipsToMeasures: { ko: "실측값 입력으로", en: "Enter measurements" },
  betaChipsToNext: { ko: "다음 단계로", en: "Next step" },
  betaChipsKeepMarks: {
    ko: "나중에 해도 스텝 완료 표시는 유지됩니다.",
    en: "If you finish later, completed steps stay marked.",
  },
  betaChipsCompleteOwedAsk: {
    ko: "미입력한 파라미터가 있습니다. 그래도 완료 처리할까요?",
    en: "Some parameters are still empty. Close the flow anyway?",
  },
  betaChipsCompleteMeasureAsk: {
    ko: "측정한 실측값이 있으면 입력해 주세요.",
    en: "Enter any values you measured.",
  },
  // The other answer. 아니오 would be answering a different question: the
  // designer is not saying the flow is unfinished, they are saying not yet.
  betaChipsCompleteNotNow: { ko: "나중에 하기", en: "Do this later" },
  betaErrFlowNotFinished: {
    ko: "아직 완료 표시가 없는 스텝이 있어서 최종 완료 처리할 수 없습니다. 척추를 끝까지 채운 뒤에 다시 시도하세요.",
    en: "Some step still carries no mark, so the flow cannot be closed. Fill the spine to the end and try again.",
  },
  // Unit 204. The gap, because on this surface it is the only thing a 400 from
  // the sidecar can be about: the layer keys come off the stored row, so
  // `file has no layer(s)` is unreachable and what is left is a ring that came
  // out empty on some layer.
  //
  // Unit 206 put the range in it, and one sentence covers both ends on purpose.
  // 변환 갭은 상항 20마이크로미터로 하자 gave the gap a ceiling, and a second
  // sentence for it would have been the same subject said twice: a designer
  // reads this because the gap they typed is not a gap this conversion will
  // run, and whether it was too big or too small for some layer's geometry, the
  // box they go back to is the one box. The 20 is written out here because a
  // dictionary entry is prose; MAX_ISOLATION_GAP_UM is what the route and the
  // dialog both read.
  //
  // Unit 275 moved the conversion into the analysis queue, so the sidecar's
  // refusal now reaches the converted layout's failed card, which has no box.
  // The remedy names where the box is, the original's 변환, which reads true in
  // the dialog as well.
  betaErrConversionRefused: {
    ko: "isolation gap을 다시 확인하세요. 0보다 크고 20 µm 이하여야 하며, 범위 안이라도 어느 레이어의 선폭에 비해 너무 작으면 노광 영역이 생기지 않습니다. 원본 레이아웃의 변환에서 값을 고쳐 다시 변환하세요.",
    en: "Check the isolation gap. It has to be above 0 and at most 20 µm, and even inside that range a gap too small against some layer's own geometry leaves no area to write. Convert the original layout again with a different gap.",
  },

  // Unit 207, the e-beam Job builder. These three carry the machine's own
  // refusals, so the Korean is the old builder's wording rather than this
  // surface's: `장비의 낱말은 번역하지 않고 글자 그대로 옮깁니다`, and a
  // rehearsal that refuses in different words from the machine has not
  // rehearsed the refusal.
  betaErrWindowNotOnCassette: {
    ko: "현재 카세트 타입에서 사용할 수 없는 window입니다.",
    en: "This cassette has no such window.",
  },
  betaErrCassetteWindowOccupied: {
    ko: "현재 카세트 타입에 없는 window에 이미 배치된 칩/패턴이 있어 변경할 수 없습니다. 먼저 해당 배치를 옮기거나 삭제해주세요.",
    en: "A chip or a pattern is already sitting in a window the new cassette does not have. Move or delete it first.",
  },
  // THE FIGURE IS NOT IN THIS SENTENCE, WHERE THE OLD ONE PUT IT. The old
  // builder answers `장비 스펙상 이 current/dose 조건에서 scan step은 최소 {n}
  // 이상이어야 합니다`, and {n} is a function of the typed current, the typed
  // dose and the admin's dwell settings, so no dictionary entry can hold it. A
  // Job carries its own `minScanStep` and the `scan_step_floor` command answers
  // the floor for a pair nobody has saved yet, so the number is on the screen
  // beside the box; this is what a page that asked with a stale one hears.
  betaErrScanStepBelowFloor: {
    ko: "장비 스펙상 이 current/dose 조건에서 허용되는 최소 scan step보다 작습니다. 최소값 이상으로 고쳐서 다시 시도하세요.",
    en: "This scan step is below the smallest one the equipment allows at this current and dose. Raise it to that minimum and try again.",
  },

  /* THE e-BEAM JOB BUILDER'S SCREEN. Unit 208.

     WHAT IS NOT IN HERE IS THE POINT OF THE BLOCK. `이게 실제 KANC 이빔 장비에서
     Job 짤 때 UI랑 똑같거든` -- the screen is a rehearsal of the machine's own,
     so the machine's words are printed literally in the JSX and never pass
     through this file. `Batch`, `Job`, `cassette`, `piece1`, `piece2`, `Window`,
     `window`, `A`, `B`, `D`, `current(nA)`, `dose(µC/cm²)`, `scan step`,
     `center_x (µm)`, `center_y (µm)` and `Window: 18mm` are all absent on
     purpose, and a key added for any of them would be this surface translating
     the equipment. Section 2 of docs/ebeam-job-builder-spec.md is the rule and
     gives the mechanical test: a string not in this file is the machine's.

     What IS here is the Korean chrome around those words, which section 2.1
     calls `화면 치장` and says may follow beta's own vocabulary, plus section
     2.4's refusal sentences. The machine's words stay inside the sentences that
     quote them, in both languages: an English reader of a rehearsal of a
     Korean-labelled machine still has to find `scan step` on the screen in front
     of them.

     2.4 SAYS `그대로` AND FOUR OF ITS EIGHT ARE NOT, SO HERE IS THE LEDGER.
     `betaLoadingScanStepBelow` is word for word but moved -- it is said before
     the commit, and `betaErrScanStepBelowFloor` is the wire's version of it with
     the figure dropped, because a code carries no detail. The three below
     (`...CurrentPositive`, `...DosePositive`, `...ScanStepNatural`) are word for
     word but said by this page instead of the server, which cannot say them: the
     commands' schema refuses a non-figure in the parse, and one parse failure
     covers all three. `이 window의 미리보기가 아직 생성되지 않았습니다` has no
     entry at all and will not get one -- it is a 404 for a stored SVG file, and
     decision 7 of this unit is that the drawing is made on the fly and never
     stored, so there is no file to be missing. */

  /* `e-beam job 설정이라는 이름도 "모의 JobMaker"로 바꿔줘.` The machine's own
     tool is called JobMaker and this screen is a rehearsal of it, which is what
     the owner's own 모의 says and what `e-beam Job 설정` never did: that name
     describes a settings form and gives a reader no way to tell this apart from
     the real thing they will sit at. `ebeamJobSettingsHeading` at the top of
     this file still carries the old words and is the OLD surface's; the two
     have been the same string and are not the same heading. */
  betaLoadingHeading: { ko: "모의 JobMaker", en: "Mock JobMaker" },
  /* `"< 돌아가기" 버튼 만들기.` The chevron is the glyph every way back on this
     surface draws, so the word is the whole of the key. */
  betaLoadingBack: { ko: "돌아가기", en: "Back" },
  betaLoadingNone: {
    ko: "아직 Batch가 없습니다. 새 Batch를 추가하면 카세트 한 번 로딩을 미리 짜 볼 수 있습니다.",
    en: "No Batch yet. Add one to rehearse a single cassette loading before you are at the machine.",
  },
  /* The same empty state reached by the commissioned way in, which names a run
     rather than a Batch. It says `이 슬롯에는` because the reader got here from
     one window's holdings list and has Batches of their own elsewhere, so the
     sentence above would tell them they have none. */
  betaLoadingSlotNone: {
    ko: "이 슬롯에는 아직 Batch가 없습니다. 새 Batch를 추가하면 이 슬롯에 넣을 카세트 로딩을 미리 짜 볼 수 있습니다.",
    en: "No Batch for this slot yet. Add one to rehearse the cassette loading this run will take.",
  },
  /* And the same again for the own-process way in, which names an e-beam step.
     Same reason as the slot's: the reader pressed a link on one step of one flow
     and the first sentence would tell them they have no Batches at all. */
  betaLoadingStepNone: {
    ko: "이 스텝에는 아직 Batch가 없습니다. 새 Batch를 추가하면 이 노광에 쓸 카세트 로딩을 미리 짜 볼 수 있습니다.",
    en: "No Batch for this step yet. Add one to rehearse the cassette loading this exposure will take.",
  },
  /* The 담당자 arm. lib/beta/ebeam-jobs.ts grants the read to whoever has to run
     the slot the loading was built for, and `mine` is false for them. */
  betaLoadingReadOnly: {
    ko: "다른 사람이 짠 Batch입니다 · 읽기 전용",
    en: "Somebody else's Batch, read-only",
  },
  betaLoadingNameLabel: { ko: "이름", en: "Name" },
  /* `"Batch 추가" 버튼을 해주는 게 좋을것같아.` The 새 went with the shape: the
     press now wears the same capsule as the `Batch 삭제` at the end of the line,
     and a pair reads as a pair only if both halves are named the same way.
     Changed here rather than added beside, because this key answers for the one
     control that makes a loading and both of its call sites are on this
     surface -- the Batch line and the empty page -- so a second spelling would
     be two names for one press. */
  betaLoadingAddBatch: { ko: "Batch 추가", en: "Add Batch" },
  betaLoadingDeleteBatch: { ko: "Batch 삭제", en: "Delete Batch" },
  betaLoadingDeleteBatchWarning: {
    ko: "Batch를 삭제할까요? 되돌릴 수 없습니다.",
    en: "Delete this Batch? It cannot be undone.",
  },

  /* What 모의 JobMaker asks on the way in: `입력한 노광 정보를 바탕으로 추천 Job을
     생성할거냐 물어보는거지.` */
  betaRecommendAsk: {
    ko: "입력한 노광 정보로 추천 Job을 생성할까요?",
    en: "Create recommended Jobs from the exposure details you entered?",
  },
  betaRecommendCreate: { ko: "생성", en: "Create" },
  betaRecommendSkip: { ko: "생성하지 않고 열기", en: "Open without creating" },
  betaRecommendUnsized: {
    ko: "칩 크기가 적혀 있지 않습니다. 실제 크기가 다르면 고쳐 주세요.",
    en: "No chip size is recorded. Change it if the chip is a different size.",
  },
  betaRecommendChipHeight: { ko: "세로(mm)", en: "Height (mm)" },
  betaRecommendSizePositive: {
    ko: "칩 크기는 0보다 크고 200mm 이하여야 합니다.",
    en: "A chip size has to be above 0 and at most 200mm.",
  },
  betaRecommendNothing: { ko: "만들 수 있는 Job이 없습니다.", en: "There is no Job to make." },
  betaRecommendLeftOut: { ko: "빠진 노광", en: "Exposures left out" },
  betaRecommendNoLayout: { ko: "칩에 레이아웃이 없습니다.", en: "The chip has no layout." },
  betaRecommendNoDose: { ko: "노광 도즈가 적혀 있지 않습니다.", en: "No exposure dose is recorded." },
  betaRecommendNoCurrent: {
    ko: "빔 전류가 적혀 있지 않습니다. 의뢰 공정은 슬롯을 예약하면 정해집니다.",
    en: "No beam current is recorded. A commissioned process takes its slot's once a slot is booked.",
  },
  betaRecommendNoLayer: {
    ko: "노광할 레이어가 레이아웃에 없습니다.",
    en: "The layout does not draw the layer to expose.",
  },
  betaRecommendNoMarks: {
    ko: "정렬 노광인데 정렬 마크 P, Q의 위치가 적혀 있지 않습니다.",
    en: "The exposure is aligned, and the positions of marks P and Q are not recorded.",
  },
  betaRecommendChipTooSmall: {
    ko: "칩이 가장 작은 window(8mm)에도 걸쳐지지 않습니다.",
    en: "The chip is too small to rest over even the smallest window (8mm).",
  },
  betaRecommendAlignedWindow: {
    ko: "정렬 노광은 window B(18mm)에서만 되는데 이 칩 크기는 B에 맞지 않습니다. JobMaker에서 직접 배치해 주세요.",
    en: "Aligned exposure only works in window B (18mm), and this chip size does not suit it. Arrange it by hand in JobMaker.",
  },
  betaRecommendPastChip: {
    ko: "패턴이 칩이나 window 밖으로 나갑니다. 만든 뒤에 위치를 확인해 주세요.",
    en: "Patterns reach past the chip or the window. Check their positions once the Batch is made.",
  },
  betaRecommendAlignedCopies: {
    ko: "정렬 노광인데 같은 레이어를 여러 도즈로 나란히 놓았습니다. 마크와 맞는 위치인지 확인해 주세요.",
    en: "The exposure is aligned and writes one layer at several doses, set side by side. Check that each one lines up with the marks.",
  },

  /* THE CARD IS NAMED FOR WHAT IT HOLDS AND NOT FOR WHAT ITS BUTTON DOES. The
     old builder's box is headed `칩 추가/삭제` and the English here already read
     `Chips`, so the two languages were naming two different things. Section 2's
     vocabulary rule allows it: `나머지 한국어는 화면 치장입니다`, and a card's
     own heading is 화면 치장. The adding is the button under it, which still
     says 칩 추가 and still names the window it will land in. */
  betaLoadingChipsHeading: { ko: "칩", en: "Chips" },
  /* The singular, for the accessible names of one chip row's boxes. The heading
     word is plural in English and `Chips 1 · Width (mm)` reads as a list rather
     than a row, which is the whole job of this name. */
  /* THE BRACKET IS GONE AND THE WINDOW IS A BOX IN THE DIALOG. It used to read
     `칩 추가 (현재 window: B)`, because the press put a chip straight into
     whichever window the canvas was showing and the bracket was the only warning.
     `[+버튼]누르면 팝업창이 떠서 이름, 윈도우, 가로길이, 중심위치 를 입력해서
     넣을 수 있도록 하는거야`, so the window is now a thing the reader picks and
     the name of the press is what it opens. */
  betaLoadingAddChip: { ko: "칩 추가", en: "Add chip" },
  betaLoadingEditChip: { ko: "칩 수정", en: "Edit chip" },
  /* The one-line row. `[색깔] Chip1: Window B • 가로 22mm • 중심 0um`, as a fact
     run, so it breaks the way every other run on this surface breaks and
     `fixtures/fact-break.mjs` reads it with the separator it already knows. */
  betaLoadingChipWidthFact: { ko: "가로 {mm}mm", en: "width {mm}mm" },
  betaLoadingCentreFact: { ko: "중심 {um}um", en: "centre {um}um" },
  /* The chip's centre in the millimetres its width is in: `JobMaker에서 칩 중심
     좌표는 mm단위로.` A placement's centre is still micrometres, which is the key
     above. */
  betaLoadingChipCentreFact: { ko: "중심 {mm}mm", en: "centre {mm}mm" },
  betaLoadingChipOrderHandle: { ko: "칩 순서", en: "Chip order" },
  betaLoadingChipWidth: { ko: "가로(mm)", en: "Width (mm)" },
  betaLoadingChipsNone: { ko: "칩이 없습니다.", en: "No chips." },

  /* `Job` stays roman in both languages, which section 2's second test is for.
     Only the `추가/삭제` half goes, for the reason the chips heading above
     states. */
  betaLoadingJobsHeading: { ko: "Job", en: "Jobs" },
  betaLoadingAddJob: { ko: "Job 추가", en: "Add Job" },
  betaLoadingEditJob: { ko: "Job 수정", en: "Edit Job" },
  betaLoadingJobOrderHandle: { ko: "Job 순서", en: "Job order" },
  betaLoadingJobsNone: { ko: "Job이 없습니다.", en: "No Jobs." },
  betaLoadingSelectJob: { ko: "편집할 Job으로 고르기", en: "Edit this Job" },
  betaLoadingDeleteJobWarning: {
    ko: "Job을 삭제할까요? 배치된 패턴도 함께 삭제됩니다.",
    en: "Delete this Job? The patterns placed under it go with it.",
  },
  /* Beside the scan step box, never inside it. `d8ebf5c` reversed the spec's
     prefill on 2026-12-14, in its own words: 바닥값이 current와 dose에 따라
     움직이니까 칸을 다시 채우면 사람이 일부러 넣은 값을 지운다. That is this
     project's reading of its own spec and the owner has not ruled on it. */
  betaLoadingScanStepFloor: { ko: "최소 {min}", en: "min {min}" },
  /* THE OLD REFUSAL, WITH ITS FIGURE BACK. `betaErrScanStepBelowFloor` had to
     drop the number because the wire carries a code and no detail; the page
     knows the floor, so this is where `장비 스펙상 이 current/dose 조건에서 scan
     step은 최소 {n} 이상이어야 합니다` survives word for word. It is drawn before
     the commit rather than after the refusal. */
  betaLoadingScanStepBelow: {
    ko: "장비 스펙상 이 current/dose 조건에서 scan step은 최소 {min} 이상이어야 합니다.",
    en: "At this current and dose the equipment's spec puts the smallest scan step at {min}.",
  },
  /* THE SHAPE REFUSALS, WORD FOR WORD, SAID BY THE PAGE. The old builder answers
     these three itself (spec 2.4, chip-layout.ts:894-896). Here the server
     cannot: `currentNa` and `doseUcCm2` are `z.number().positive()` and
     `scanStep` is `z.number().int().positive()`, so an empty, negative or
     fractional box fails the parse, and a parse failure has no arm to name --
     all three would come back as one generic refusal. JobList checks the shape
     before it sends and draws the matching sentence under the box that is
     wrong. */
  betaLoadingCurrentPositive: {
    ko: "current는 0보다 커야 합니다.",
    en: "The current has to be greater than zero.",
  },
  betaLoadingDosePositive: {
    ko: "dose는 0보다 커야 합니다.",
    en: "The dose has to be greater than zero.",
  },
  betaLoadingScanStepNatural: {
    ko: "scan step은 자연수여야 합니다.",
    en: "The scan step has to be a whole number above zero.",
  },

  betaLoadingPatternsHeading: { ko: "패턴 목록", en: "Patterns" },
  /* THE SOURCE IS CORRECTED AND THE SENTENCE IS NOT. The old builder says
     `노광 큐에서 불러온 패턴 목록입니다`, and in beta the list is not the
     exposure queue's: `Job 빌더의 입력은 예약이 아니라 flow다. 의뢰로 들어온
     flow이거나 본인의 flow이고, 예약은 전자가 담당자에게 도달한 경로일 뿐이다`
     (docs/phase-2-plan.md, quoted by spec section 9). Keeping the old words
     here would have the screen name a surface this list does not read. */
  /* THE SENTENCE SAYS WHAT THE GESTURE IS, BECAUSE THE BUTTON IS GONE.
     `실제 전자빔 JobMaker는 여기서 오른쪽 윈도우로 드래그앤드롭해서 패턴을
     배치하고 (별도의 배치버튼 없음)`. A reader with a pointer drags; a reader
     without one presses the row, which is the same control and the same write,
     so both halves are named in the one line rather than only the one a sighted
     reader can see. */
  betaLoadingPatternListHint: {
    ko: "패턴을 오른쪽 window로 끌어다 놓으면 배치됩니다. 키보드로는 패턴을 눌러 window 가운데에 놓습니다.",
    en: "Drag a pattern onto the window to place it. From the keyboard, press it to place at the window's centre.",
  },
  betaLoadingPatternsNone: {
    ko: "목록에 패턴이 없습니다. + 를 눌러 불러오세요.",
    en: "No patterns in the list. Press + to load one.",
  },
  /* The pattern row IS the press, which is why its name says where the press
     puts the pattern rather than just naming the pattern. */
  betaLoadingPlace: { ko: "window에 배치", en: "Place in the window" },
  betaLoadingPlaceNeedsJob: {
    ko: "먼저 Job을 고르면 그 Job에 배치됩니다.",
    en: "Select a Job first and the pattern lands in it.",
  },
  betaLoadingReorderHandle: { ko: "패턴 순서", en: "Pattern order" },
  /* The picker behind the plus. `로딩된 패턴을 불러오는 형태면 될듯??` */
  betaLoadingAddPattern: { ko: "패턴 불러오기", en: "Load a pattern" },
  betaLoadingEditPattern: { ko: "패턴 수정", en: "Edit pattern" },
  /* The press inside the picker that opens the uploads. `거기 안에 "패턴
     가져오기" 버튼을 눌러서 내가 업로드한 패턴만 따로 가져올 수 있는 별도 팝업`,
     and 가져오기 is the owner's own word for it: the uploads are a different
     shelf and loading one into this Batch is a trip there rather than a choice
     among what the Batch already shoots. 내 is the owner's later rename, `"패턴
     가져오기" 버튼을 "내 패턴 가져오기"로`, which says whose shelf it is. */
  betaLoadingImportPattern: { ko: "내 패턴 가져오기", en: "Import my pattern" },
  betaLoadingRemovePattern: { ko: "목록에서 빼기", en: "Remove from the list" },
  betaLoadingPatternChosen: { ko: "(선택됨)", en: "(in the list)" },
  /* Under the list when a marked row is picked. A line writes one set of layers,
     so a second dose for another layer needs the drawing on a second line. */
  betaLoadingPatternAnotherLine: {
    ko: "이미 목록에 있는 패턴입니다. 확인을 누르면 한 줄 더 추가됩니다. 있는 줄은 목록의 연필로 고칩니다.",
    en: "This pattern is already in the list. Confirm adds another line of it. To change a line that is there, press its pen.",
  },
  betaLoadingPatternPickNone: {
    ko: "불러올 수 있는 패턴이 없습니다.",
    en: "No patterns to load.",
  },
  /* THE SAME ABSENCE WITH AN INSTRUCTION, which is the only reason it is a
     second entry. The sentence above stands in the `+` popup and gives none: a
     Batch started from bare /loadings offers no flow step at all, so
     sending its reader to the flow editor would send them nowhere. This one
     stands in the import popup, where an empty list means there is no GDS on
     the site yet and the page to go to is /layouts. The two sentences used
     to share a popup and a flag on the wire decided which showed. */
  betaLoadingPatternPickNoUpload: {
    ko: "불러올 수 있는 패턴이 없습니다. GDS를 먼저 업로드해야 합니다.",
    en: "No patterns to load. Upload a GDS first.",
  },
  /* THE REHEARSAL'S LAYERS AND NOT THE PLAN'S. A flow step's own exposure layers
     are what the booking boundary prices; this is what the person at the machine
     means to write on the day, which is what the machine's own Job screen asks
     for per pattern. */
  betaLoadingExposeLayers: { ko: "노광할 레이어", en: "Layers to expose" },
  betaLoadingExposeAll: {
    ko: "아무것도 고르지 않으면 이 패턴의 레이어를 전부 노광합니다.",
    en: "With nothing ticked this pattern exposes every layer it draws.",
  },
  betaLoadingLayersAll: { ko: "전체 레이어", en: "every layer" },
  betaLoadingLayersCount: { ko: "레이어 {count}개", en: "{count} layers", enOne: "{count} layer" },
  betaLoadingNoLayout: {
    ko: "이 패턴의 칩에는 레이아웃이 없어 고를 레이어가 없습니다.",
    en: "This pattern's chip names no layout, so there is no layer to choose.",
  },
  /* WHAT THE LAYER HALF OF THE PICKER SAYS BEFORE A PATTERN IS PICKED, and the
     heading above it used to stand over nothing at all. Which layers a pattern
     offers are its layout's, so there is nothing to list until a radio is on; a
     heading with an empty space under it reads as a list that failed to load,
     and it is also the only thing on the dialog that could have told a reader
     why 확인 does nothing yet. */
  /* NO DIRECTION IN IT, which a first draft had as `왼쪽에서` / `on the left`.
     `.layer-pick-body` is `auto-fit` over `minmax(min(22rem, 100%), 1fr)`, so
     the two columns are side by side above about 22rem and stacked below it:
     at 400 the layer column is UNDER the pattern list and a sentence naming the
     left is pointing at the window edge. */
  betaLoadingPickPatternFirst: {
    ko: "먼저 패턴을 고르면 그 패턴의 레이어가 여기에 나옵니다.",
    en: "Pick a pattern first and its layers appear here.",
  },
  /* `불러올 패턴 영역을 지정할 수 있도록 해줘. 레이아웃 상 좌표 기준으로 불러오는
     건데, 왼쪽 아래 꼭짓점 좌표랑 오른쪽 위 꼭짓점 좌표 지정해서 불러오는거야.`
     The corners are the owner's own words; each box adds its axis. */
  betaLoadingRegion: { ko: "불러올 패턴 영역", en: "Pattern region to load" },
  betaLoadingRegionLowerLeft: { ko: "왼쪽 아래 꼭짓점", en: "Lower-left corner" },
  betaLoadingRegionUpperRight: { ko: "오른쪽 위 꼭짓점", en: "Upper-right corner" },
  betaLoadingRegionNumber: {
    ko: "꼭짓점 좌표는 숫자여야 합니다.",
    en: "A corner has to be a number.",
  },
  betaLoadingRegionInverted: {
    ko: "오른쪽 위 꼭짓점은 왼쪽 아래 꼭짓점보다 오른쪽 위에 있어야 합니다.",
    en: "The upper-right corner has to be right of and above the lower-left one.",
  },
  /* `반드시 내가 지정한 레이어의 패턴들을 포함할 수 있는 영역이어야 하고`. Which
     edge and by how much, so the reader knows which box to move. */
  betaLoadingRegionShort: {
    ko: "영역이 고른 레이어의 패턴을 다 담지 못합니다. {edges} 모자랍니다.",
    en: "The region cuts the chosen layers' shapes. Short by {edges}.",
  },
  betaLoadingRegionEdgeLeft: { ko: "왼쪽", en: "left" },
  betaLoadingRegionEdgeRight: { ko: "오른쪽", en: "right" },
  betaLoadingRegionEdgeBottom: { ko: "아래", en: "bottom" },
  betaLoadingRegionEdgeTop: { ko: "위", en: "top" },

  /* THE ALIGNMENT MARKERS. `Job에서 정렬 마커를 추가하는 기능이야. 마커는
     기본적으로 P, Q 마커가 들어가고, 십자 형태라서, 마커의 길이와 폭(이건 모든 마커
     공통), P마커와 Q마커의 위치를 정해줘야 해.` */
  betaLoadingMarkers: { ko: "정렬 마커", en: "Alignment markers" },
  betaLoadingEditMarkers: { ko: "정렬 마커 수정", en: "Edit alignment markers" },
  /* `칩 마크는 패턴에 귀속된 게 아니라 배치에 귀속된 파라미터야.` The owner's own
     word, 칩 마크, for a placement's marks. */
  betaLoadingChipMarks: { ko: "칩 마크", en: "Chip marks" },
  /* The owner's own word for the arm. `마커 길이를 1500um, 폭 5um로 두면 크기가
     3000um x 3000um 영역인 십자 마크가 생성되는 식임.` So the box holds 1500 and
     says 길이, and the sentence under it prints the 3000 that makes. */
  betaLoadingMarkerArm: { ko: "길이(µm)", en: "Arm(µm)" },
  betaLoadingMarkerWidth: { ko: "폭(µm)", en: "Width(µm)" },
  betaLoadingMarkerEnable: { ko: "{letter} 마커 사용", en: "Use marker {letter}" },
  betaLoadingMarkerSpan: {
    ko: "십자 하나가 {span}µm × {span}µm 영역을 덮습니다.",
    en: "Each cross covers {span}µm × {span}µm.",
  },
  /* THE OWNER'S OWN CAUTION, PUT ON THE SCREEN. `아 근데 마커는 노광하는 패턴이
     아니고 그냥 윈도우에 표시만 되면 되는거니까 조심해!` It is here because the
     dialog is where the next reader of this surface meets markers, and the
     sentence is what stops one of them looking for markers in the pattern list. */
  betaLoadingMarkerNotExposed: {
    ko: "마커는 window에 표시만 됩니다. 노광 패턴이 아니라서 패턴 목록에도, 노광 대상에도 들어가지 않습니다.",
    en: "Markers are only drawn in the window. They are not exposure patterns, so they are in neither the pattern list nor anything the beam writes.",
  },
  betaLoadingMarkerPositive: {
    ko: "길이와 폭은 0보다 커야 합니다.",
    en: "The arm and the width must be greater than zero.",
  },
  betaLoadingMarkerNumber: {
    ko: "마커 위치는 숫자여야 합니다.",
    en: "A marker position has to be a number.",
  },

  betaLoadingPlacementsHeading: { ko: "패턴 배치", en: "Placements" },
  /* `배치 후에 그 윈도우 창 안에서 더블클릭해갖고 배치 파라미터들을 정하거든.`
     The same dialog opens from the placement row's pen, which is the keyboard
     path to a gesture a pointer reaches by double-clicking the drawing. */
  betaLoadingPlacementDialog: { ko: "배치 파라미터", en: "Placement parameters" },
  betaLoadingEditPlacement: { ko: "배치 수정", en: "Edit placement" },
  betaLoadingCanvasDropTarget: {
    ko: "패턴을 놓을 window",
    en: "The window to drop a pattern in",
  },
  betaLoadingPlacementsNone: {
    ko: "배치된 패턴이 없습니다.",
    en: "No patterns placed.",
  },
  /* `(사라진 패턴)`, which is the old tool's own placeholder for a placement
     whose pattern is gone. 0051 keeps those rows deliberately: `a person who
     placed a pattern and then lost it should be told their arrangement has a
     hole in it, not handed a loading that quietly rearranged itself`. */
  betaLoadingMissingPattern: { ko: "(사라진 패턴)", en: "(pattern gone)" },
  /* THE OTHER WAY A PLACEMENT HAS NO LETTER, AND IT IS NOT THE OLD TOOL'S. A
     letter comes from the reader's own pattern list, and that list is their own
     chips' e-beam steps plus the steps booked into runs they operate. A 담당자
     opening somebody else's loading therefore has no letter for a pattern its
     owner drew out of their own flow — the step is alive, it is simply not
     theirs to name. Said as that rather than as `(사라진 패턴)`, which would
     tell the person standing at the machine that an arrangement they are about
     to load has holes in it. */
  betaLoadingUnnamedPattern: { ko: "(다른 사람의 패턴)", en: "(somebody else's pattern)" },
  betaLoadingMixedThickness: {
    ko: "Window {window}에 기판 두께가 다른 칩이 함께 있습니다({um}). 한 윈도우에 같이 고정할 수 없으니 칩을 다른 윈도우로 옮겨 주세요.",
    en: "Window {window} holds chips of different substrate thickness ({um}). They cannot be held down together, so move one to another window.",
  },
  betaRecommendThicknessUnknown: {
    ko: "기판 두께를 몰라 윈도우를 혼자 씁니다. 칩 준비 스텝에 두께를 적으면 다른 칩과 함께 놓을 수 있습니다.",
    en: "This chip has a window to itself because its substrate thickness is unknown. Fill it in on the chip prep step and it can share one.",
  },
  betaLoadingUnresolvedWarning: {
    ko: "사라진 패턴 {count}개가 배치에 남아 있습니다. 해당 배치를 지우거나 다른 패턴으로 다시 놓아주세요.",
    en: "{count} placements are left pointing at a pattern that is gone. Delete them, or place a pattern again.",
    enOne: "{count} placement is left pointing at a pattern that is gone. Delete it, or place a pattern again.",
  },

  /* `betaLoadingWindowShowsAllJobs` AND `betaLoadingWindowShowsAllJobsNone` STOOD
     HERE AND UNIT 247 DELETED BOTH. `이 문구도 없애줘. 필요없어.` They explained
     that the drawing shows every Job in the window and which shape was the
     selected one, under a drawing where the bold shape says both. The sentence
     below survives because it says the one thing the drawing cannot.

     `windowShowsAllJobsHintPrefix` near the top of this file is ALMOST the same
     Korean and is the OLD surface's. It stays. */
  /* The reader is looking at one window and editing a Job in another, which the
     Window select lets them do on purpose. Said plainly, because the drawing
     otherwise reads as the selected Job having no placements at all. */
  betaLoadingWindowElsewhere: {
    ko: '선택된 Job "{job}"은 window {window}에 있어 이 그림에는 나오지 않습니다.',
    en: 'The selected Job, "{job}", shoots window {window} and so is not in this drawing.',
  },
  betaLoadingCanvasAlt: {
    ko: "카세트 window 안의 칩과 배치된 패턴",
    en: "The chips and placed patterns inside the cassette window",
  },

  betaFlowRailHeading: { ko: "공정 순서", en: "The flow" },
  // The same button of the narrow page, on the pane where the one above would
  // lead to the list already on screen.
  betaFlowOpenSelected: { ko: "선택한 스텝 열기", en: "Open the selected step" },
  // `betaFlowEmpty` STOOD HERE AND IS GONE WITH BOTH OF ITS CALLERS. D26: the
  // rail printed `아직 스텝이 없습니다.` and the detail pane printed it again on
  // the same screen. Deleting one and keeping the other was never the question;
  // the step count in `.flow-head` says `0 스텝` above both of them, so the page
  // had the fact three times and the two sentences were the copies.
  betaFlowSelectPrompt: { ko: "왼쪽에서 스텝을 고르세요.", en: "Pick a step on the left." },
  betaFlowAddStep: { ko: "스텝 추가", en: "Add a step" },

  // Unit 41, the recommended flow, which the rail offers on an empty flow only.
  betaFlowRecipeHeading: { ko: "추천 공정", en: "The standard flow" },
  betaFlowRecipePatternings: { ko: "전자빔 패터닝 횟수", en: "E-beam patternings" },
  // The cap is in the sentence because the box clamps to it. A designer who
  // types 13 without clearing the box sees 8 appear, and without this there is
  // nothing on screen that says why.
  betaFlowRecipePatterningsSays: {
    ko: "1이 기본 순서이고 8이 최대입니다.",
    en: "One is the standard flow and eight is the most.",
  },
  betaFlowRecipeMetal: { ko: "금속 증착 포함", en: "Include metal deposition" },
  betaFlowRecipeGenerate: { ko: "추천 공정 생성", en: "Generate the flow" },
  betaFlowRecipeGenerating: { ko: "생성 중", en: "Generating" },
  betaFlowRecipeWillMake: { ko: "스텝", en: "steps", enOne: "step" },
  // Driven in English at 400px, the one-body case read `1 commission bodies`.
  betaFlowRecipeWillBody: { ko: "의뢰 묶음", en: "commission bodies", enOne: "commission body" },
  betaFlowAddStepClose: { ko: "스텝 추가 닫기", en: "Close the step list" },
  betaFlowReorderHandle: { ko: "순서 바꾸기", en: "Reorder" },
  betaFlowCommissionTag: { ko: "의뢰 묶음", en: "commission body" },
  betaFlowMoved: { ko: "순서 바꿈", en: "Moved" },
  betaFlowMoveEnd: { ko: "더 갈 곳이 없습니다", en: "No further to go" },
  betaFlowSplitHandle: { ko: "창 너비 조절", en: "Resize the panes" },
  betaFlowStepWord: { ko: "스텝", en: "Step" },
  betaFlowOf: { ko: "/", en: "of" },
  betaFlowNothingFilled: { ko: "값 없음", en: "nothing filled in" },
  // What `owedBoxesOf` counted, as the unit of the figure in front of it:
  // `3 칸 미입력`, `3 boxes missing`. 칸 is the word the owner's own sentences
  // use for a box on the form.
  //
  // Composed with an ordinary space and not through `withUnit`, although it is a
  // figure and its unit. Both badges that draw it sit in an element the
  // stylesheet already gives `white-space: nowrap`, so there is no break to
  // prevent, and the rail's badge is inside a row's accessible name, where a
  // U+00A0 is a handle nobody can retype. FlowEditor.tsx holds the measurement.
  //
  // Not `값 없음` above, which is a different fact and sits on the same line.
  // That one says the rail has nothing to summarise; this one says the step is
  // still asking for something, and a step naming a resist with every figure
  // blank is both at once.
  betaFlowOwedBoxes: { ko: "칸 미입력", en: "boxes missing", enOne: "box missing" },
  betaFlowUnsaved: { ko: "저장 안 됨", en: "unsaved" },
  betaFlowSaving: { ko: "저장 중...", en: "Saving..." },
  betaFlowRevert: { ko: "되돌리기", en: "Revert" },
  betaFlowDuplicate: { ko: "스텝 복제", en: "Duplicate this step" },
  betaFlowDelete: { ko: "스텝 삭제", en: "Delete this step" },
  betaFlowDeleting: { ko: "삭제 중...", en: "Deleting..." },
  betaFlowDuplicateUnsaved: {
    ko: "저장되지 않은 값이 있어 복제하지 않았습니다. 값이 저장된 뒤 다시 복제해 주세요.",
    en: "Not duplicated, because a value here is not saved. Duplicate it again once it is.",
  },
  betaFlowDeleteWarning: {
    ko: "적어 둔 값이 함께 지워집니다.",
    en: "The values entered here are deleted with it.",
  },
  betaFlowNote: { ko: "이 스텝 메모", en: "Note on this step" },
  // The heading over a done step's measured boxes, and the word each of those
  // boxes' names ends in so it never shares a name with the planned box.
  betaFlowMeasured: { ko: "실측", en: "Measured" },
  // The owner's own words for what each process measures (2026-12-21), with the
  // unit in the trailing bracket where every box on this surface carries it.
  betaFlowMeasuredBeforeStripNm: { ko: "strip 전 단차 (nm)", en: "Step height before strip (nm)" },
  betaFlowMeasuredAfterStripNm: {
    ko: "strip 후 단차 (식각 깊이) (nm)",
    en: "Step height after strip (etch depth) (nm)",
  },
  betaFlowMeasuredRoughnessNm: { ko: "표면조도 (nm)", en: "Surface roughness (nm)" },
  // The one line under an etch's two step heights. `full etch` is the owner's
  // name for an etch run past its film, where the rate and the selectivity are
  // only bounded below.
  betaFlowEtchMeasuredFilmRate: { ko: "식각률 (nm/min)", en: "Etch rate (nm/min)" },
  betaFlowEtchMeasuredResistRate: { ko: "레지스트 식각률 (nm/min)", en: "Resist etch rate (nm/min)" },
  betaFlowEtchMeasuredHardMaskRate: { ko: "하드마스크 식각률 (nm/min)", en: "Hard mask etch rate (nm/min)" },
  betaFlowEtchMeasuredSelectivity: { ko: "선택비", en: "Selectivity" },
  betaFlowEtchMeasuredFullEtch: { ko: "full etch", en: "full etch" },

  // The one stage card, shared by every recipe. The words that are not about one
  // process type are deliberately not: one card draws a clean, a coat, a
  // deposition and a polish, so the count, the add, the remove and the refusal
  // are said once for all four and only the heading and the note are per type.
  //
  // THE SPIN STAGE CARD'S OWN TEN KEYS STOOD HERE AND ARE GONE WITH IT. One of
  // them is worth remembering: its heading was 스핀 단계, 한 번 도포, and
  // because of that comma its add button was unreachable by every drive verb in
  // the verification harness. NOT ONE COMMA IN ANY NAME BELOW.
  betaFlowFieldCleaningStages: { ko: "세정 단계", en: "Cleaning stages" },
  // 도포 단계, and one stage is one coat. 1개 도포 단계에는 1개 레지스트 or 기타
  // 보호제만이 대응됨, each with its own spin, its own bake and its own target.
  betaFlowFieldCoatingStages: { ko: "도포 단계", en: "Coating stages" },
  // What the chip had done to it before the first coat, as the two questions and
  // the figures each one opens. 예/아니오 and not 함/안 함, which is the owner's
  // own wording for these two: 콤보박스 "예"/"아니오". 기본은 "아니오".
  //
  // `Dehydration` STAYS IN LATIN IN BOTH LANGUAGES, because that is what the lab
  // calls it. The same holds for `RF ashing` and for the `O2` in the flow box,
  // which is how the sputter stage's `Ar 유량` beside it is already written.
  betaFlowFieldDehydrationBake: {
    ko: "Dehydration 베이크 여부",
    en: "Dehydration bake",
  },
  betaFlowDehydrationYes: { ko: "예", en: "Yes" },
  betaFlowDehydrationNo: { ko: "아니오", en: "No" },
  betaFlowFieldDehydrationBakeC: {
    ko: "Dehydration 베이크 (°C)",
    en: "Dehydration bake (°C)",
  },
  betaFlowFieldDehydrationBakeS: {
    ko: "Dehydration 베이크 시간 (s)",
    en: "Dehydration bake time (s)",
  },
  betaFlowFieldRfAshing: { ko: "RF ashing 여부", en: "RF ashing" },
  betaFlowRfAshingYes: { ko: "예", en: "Yes" },
  betaFlowRfAshingNo: { ko: "아니오", en: "No" },
  betaFlowFieldRfAshingW: { ko: "RF 파워 (W)", en: "RF power (W)" },
  betaFlowFieldRfAshingO2Sccm: { ko: "O2 유량 (sccm)", en: "O2 flow (sccm)" },
  betaFlowFieldRfAshingMtorr: { ko: "압력 (mTorr)", en: "Pressure (mTorr)" },
  betaFlowFieldRfAshingS: { ko: "RF ashing 시간 (s)", en: "RF ashing time (s)" },
  // 증착 단계, and one stage is one metal. 1개 증착 단계에는 1개 증착 물질만이
  // 대응됨, each with the figures its own method asks for.
  betaFlowFieldDepositionStages: { ko: "증착 단계", en: "Deposition stages" },
  // 연마 단계, and one stage is one slurry-and-pad pair. 1개 연마 단계에는 1가지
  // 슬러리/패드 조합이 대응되어야 함, each with its own time and its own targets.
  betaFlowFieldPolishStages: { ko: "연마 단계", en: "Polish stages" },
  betaRecipeStageWord: { ko: "단계", en: "stages", enOne: "stage" },
  // One stage's own number, for the line that numbers them rather than joining
  // them with an arrow. Not betaRecipeStageWord above, whose English is
  // plural because that one counts them.
  //
  // The number goes after the word with a space, which is the grammar this
  // surface already takes for a numbered thing (`{스텝} {위치}` on the detail
  // pane's head and in the booking panel) and the one `translate` allows, since
  // it takes no values.
  betaFlowStageNumber: { ko: "단계", en: "Stage" },
  betaRecipeAddStage: { ko: "단계 추가", en: "Add a stage" },
  betaRecipeRemoveStage: { ko: "단계 삭제", en: "Remove stage" },
  // The action half of the pen's name, which the card's own heading and the
  // stage's number go in front of: `세정 단계 2 · 단계 수정`. Not betaRename,
  // whose word is for a thing that has a name, and a stage has a number.
  betaRecipeEditStage: { ko: "단계 수정", en: "Edit stage" },
  // WHAT AN UNWRITTEN STAGE SAYS, which a blank line cannot. A card opens with
  // one stage in it now, and that stage holds nothing: on the line form it
  // would be a number and a pen with empty space between them, which reads as
  // the page having failed rather than as a stage waiting to be filled in.
  betaRecipeStageBlank: {
    ko: "아직 아무것도 적지 않은 단계",
    en: "Nothing written down yet",
  },
  betaRecipeStageIncomplete: {
    ko: "단계마다 재료를 모두 골라야 합니다.",
    en: "Every stage needs each of its materials.",
  },
  // ONE PLACE A FIGURE HERE CAN HAVE COME FROM, where it used to be two. The
  // clause about a solution's own default time and temperature went with those
  // fields: 이거는 완전히 레시피 쪽에 위임하자, so the sequence is the only thing
  // a pick fills in and every figure in it is typed.
  //
  // AND IT SAYS WHAT EDITING ONE OF THOSE FIGURES DOES, which is the owner's own
  // second sentence and the half nothing on the form can say until it has
  // already happened: 레시피를 수정하면 자동으로 직접입력 레시피로 전환됩니다. A
  // designer correcting a seeded temperature is told beforehand that the recipe
  // box stops naming the published sequence, which is the answer
  // recipe-ownership.ts's `recipeAnswerOf` reads back off the values themselves.
  //
  // THE INVITATION TO BUILD FROM THE FLOOR WENT WITH THE OWNER'S REWRITE, and
  // the clause naming a stage's own boxes went with it. 선택 안함이면 바닥부터
  // 짤 수 있게 하는게 나을듯 is still true of the form and is no longer said
  // here: the add button under the stages is the whole of what offers it.
  betaFlowCleaningStagesNote: {
    ko: "세정 레시피를 고르면 해당 레시피 값으로 단계가 채워집니다. 레시피를 수정하면 자동으로 직접입력 레시피로 전환됩니다.",
    en: "Picking a cleaning recipe fills its stages in with that recipe's own values. Edit one of them and the recipe box switches itself to Typed in.",
  },
  // SAID BY EVERY RECIPE KIND, which is why it names none of them. It read
  // `이 세정 레시피는` while one step type had stages, and a coating step picking
  // an empty coating recipe would have been told about a cleaning one. The
  // picker directly above it already says which box the sentence is about.
  betaFlowRecipeStagesNone: {
    ko: "이 레시피는 기본 단계를 정해두지 않았습니다. 단계를 직접 추가하세요.",
    en: "This recipe publishes no stages, so add them yourself.",
  },
  // The same sentence for the recipe kind that publishes conditions rather than
  // stages, and it is a second key because what is missing is a different thing:
  // an exposure recipe nobody has filled in leaves the resist, the developer and
  // the figures where they were, which looks exactly like a pick that did not
  // work. It names no recipe kind for the reason the one above does not: the
  // picker directly over it already says which box the sentence is about.
  /**
   * THE KOREAN USED TO POINT THE WRONG WAY AND THE ENGLISH NEVER DID.
   *
   * It said `아래 값을 직접 입력하세요`, and of the five boxes a designer then
   * has to fill, four sit *above* the line: `PEB 여부`, `레지스트`, `현상액`
   * and `현상 시간`. Only `노광량` is below it. The line is drawn under the
   * parameter pack, which is where `StepDetail` says "above the boxes", and
   * that is true of the pack and false of the form. The English carried no
   * direction, so it was right by saying less. Measured on a published empty
   * recipe at 1440: the sentence renders under the `노광할 레이어` card.
   *
   * So the Korean drops the direction too. A deictic that points at nothing is
   * the sixth one of these this surface has had.
   */
  betaFlowLithoRecipeNothing: {
    ko: "이 레시피는 기본값을 정해두지 않았습니다. 값을 직접 입력하세요.",
    en: "This recipe publishes no defaults, so fill the values in yourself.",
  },
  // The coating card's own sentence, in the place the cleaning one holds and
  // saying the three things only this card can: what a pick fills in, that a
  // stage names one coat, and that a protectant has no target thickness, which
  // is why the box beside it is missing rather than broken.
  //
  // IT NAMED THE STAGES ALONE AND THAT BECAME AN UNDERSTATEMENT, which is the
  // deposition note's own shape one card along: 이 dehydration bake와 RF ashing
  // 옵션은 도포 레시피에 종속되는 파라미터, so the pick now writes the eight boxes
  // above the card as well, and a sentence naming only the sequence would leave a
  // designer reading two questions it changed as their own.
  betaFlowCoatingStagesNote: {
    ko: "도포 레시피를 고르면 Dehydration 베이크와 RF ashing 조건, 그리고 단계가 채워집니다. 단계마다 레지스트 또는 기타 보호제를 하나 고르고, 그 단계의 스핀과 소프트 베이크를 적습니다. 기타 보호제에는 목표 두께 칸이 없습니다.",
    en: "Picking a coating recipe fills in its dehydration bake, its RF ashing and its stages. Each stage takes one resist or protectant and its own spin and soft bake. A protectant has no target-thickness box.",
  },
  // The deposition card's own sentence, in the place the other two hold, saying
  // the two things only this card can: where a stage came from, and that the
  // boxes a stage draws are the ones its method has.
  betaFlowDepositionStagesNote: {
    ko: "증착 레시피를 고르면 증착 방식과 단계가 채워집니다. 단계마다 금속을 하나 고르고 목표 두께를 적습니다. 증발 증착이면 증착 속도를, 스퍼터면 파워와 압력과 Ar 유량을 함께 적습니다.",
    en: "Picking a deposition recipe fills in its method and its stages. Each stage takes one metal and a target thickness, plus a rate for an evaporation or a power, a pressure and an argon flow for a sputter.",
  },
  // The polish card's own sentence, in the place the other three hold, saying
  // the two things only this card can: where a stage came from, and that a stage
  // takes a pair rather than one material, which is why it stays held until both
  // boxes are answered.
  betaFlowPolishStagesNote: {
    ko: "연마 레시피를 고르면 단계가 채워집니다. 단계마다 슬러리와 패드를 하나씩 골라야 하고, 그 단계의 연마 시간과 목표 제거 두께와 목표 거칠기를 적습니다. 목표 제거 두께와 목표 거칠기는 필수가 아닙니다.",
    en: "Picking a polish recipe fills in its stages. Each stage takes one slurry and one pad together, and then its own polish time, target removal and target roughness. The two targets are optional.",
  },
  // SAID BY THE ONE CARD WHOSE BOXES A RECIPE-LEVEL ANSWER DECIDES, which is
  // why it names the question rather than the step. A card drawing a metal box
  // and no figure box reads as broken, and the honest reading is that nobody
  // has said which machine runs it yet. Guessing a method or drawing both sets
  // of dials at once were the two alternatives and both say something false.
  betaRecipeVariantUnset: {
    ko: "증착 방식을 아직 고르지 않아 단계마다 파라미터 칸이 없습니다. 증착 방식을 고르면 그 방식의 칸이 나타납니다.",
    en: "No deposition method has been chosen yet, so a stage has no parameter boxes. Choose one and that method's boxes appear.",
  },
  betaFlowStageRatioText: { ko: "구성비율", en: "Mixing ratio" },
  betaFlowStageUltrasonic: { ko: "초음파", en: "Ultrasonic" },

  betaFlowFieldTemperatureC: { ko: "온도 (°C)", en: "Temperature (°C)" },
  betaFlowFieldRpm: { ko: "스핀 속도 (rpm)", en: "Spin speed (rpm)" },
  // Directly after the speed it qualifies, which is where the spin stage card
  // this replaces put it. Seconds, because that is how a spin recipe is written
  // and how the one filled row the lab holds records it.
  betaFlowFieldSpinDurationS: { ko: "스핀 시간 (s)", en: "Spin time (s)" },
  // 가속도 (rpm/s). A spinner ramps, and the ramp is where the solvent thins and
  // the edge bead forms, so it is a figure about the coat rather than about the
  // machine getting there.
  betaFlowFieldAccelRpmPerS: { ko: "가속도 (rpm/s)", en: "Ramp (rpm/s)" },
  // THE COATING STEP'S OWN BAKE AND NOBODY ELSE'S. It is one per coat, inside a
  // stage of resist_coating, and it is the bake that drives solvent out of a
  // film that has just been spun. The photolitho step had a box sharing this
  // key and it was not this operation: 소프트 베이크가 아니라 Post Exposure
  // Bake야. That box is betaFlowFieldPebC now, and the two are apart in this
  // dictionary so neither can be reworded into the other.
  betaFlowFieldSoftBakeC: { ko: "소프트 베이크 (°C)", en: "Soft bake (°C)" },
  betaFlowFieldTargetThicknessNm: { ko: "목표 두께 (nm)", en: "Target thickness (nm)" },
  betaFlowFieldDoseUcCm2: { ko: "도즈 (µC/cm²)", en: "Dose (µC/cm²)" },
  betaFlowFieldBeamCurrentNa: { ko: "빔 전류 (nA)", en: "Beam current (nA)" },
  betaFlowEstimatedExposureMinutes: { ko: "예상 노광 시간 (분)", en: "Estimated exposure (min)" },
  // The etch step's one box. Its depth, RF power, ICP power and pressure keys
  // went with the boxes: three are the recipe's and read back under
  // betaFlowEtchFixed* below, and the depth is computed under betaFlowEtchDepth.
  // The recipe's own betaCatalogField* labels are what that reading prints, so
  // the words a designer sees are still the manager's.
  // The two boxes above the recipe select. 하드 베이크 온도와 시간 지정 가능,
  // and they are worded as the coating step's soft bake pair is: the
  // temperature carries the quantity's name and the time says it is a time, so
  // 하드 베이크 180 °C 와 하드 베이크 시간 600 s reads as one bake on the fact
  // line rather than as two unrelated figures.
  // The question above the pair, and the two masks as the different objects
  // they are. 식각에 마스크 타입 (레지스트 or 하드마스크)를 설정하게 하고.
  //
  // THE ANSWERS CARRY THEIR OWN NOUNS, which is where this parts from PEB 여부
  // and matches 리프트오프 여부: these are two things that can be over the chip
  // rather than one operation that happened or did not, so the described line
  // reads 마스크 타입: 하드마스크. 하드마스크 is one word in this lab's own
  // speech and is left as it is said.
  betaFlowFieldMaskType: { ko: "마스크 타입", en: "Mask" },
  betaFlowMaskTypeResist: { ko: "레지스트", en: "Resist" },
  betaFlowMaskTypeHard: { ko: "하드마스크", en: "Hard mask" },
  // 하드 베이크 여부, which the step had no box for and so no way to say 아니오
  // out loud. 예/아니오 and not 함/안 함, which is this surface's own wording for
  // a 여부 question and what the PEB beside it already reads.
  //
  // THE SAME WORDS AS THE RESIST CATALOG'S OWN betaCatalogFieldHardBake, on
  // purpose and as two keys. A manager designates the standard on the resist
  // entry and a designer answers it on the step, and the two sentences being
  // identical is what says they are one question about one operation. Two keys
  // because a label is per surface and either could want a word the other does
  // not.
  betaFlowFieldHardBake: { ko: "하드 베이크 여부", en: "Hard bake" },
  betaFlowHardBakeYes: { ko: "예", en: "Yes" },
  betaFlowHardBakeNo: { ko: "아니오", en: "No" },
  betaFlowFieldHardBakeC: { ko: "하드 베이크 (°C)", en: "Hard bake (°C)" },
  betaFlowFieldHardBakeS: { ko: "하드 베이크 시간 (s)", en: "Hard bake time (s)" },
  // How thick the mask is, one label per answer, each beside the combobox that
  // names what it is the thickness of. 레지스트 두께 (nm) and 하드마스크 두께
  // (nm) are the owner's own words.
  //
  // TWO LABELS AND NOT ONE 두께 (nm), which is the same argument the two keys
  // behind them are. The two boxes are never on screen together, so a shared
  // label would read correctly either way; what it would not survive is the
  // described line and the rail, where 두께 580 sits beside no answer saying
  // which film it measures. betaFlowFieldThicknessNm is the bare one and belongs
  // to the step that puts a film down, where there is only one film.
  betaFlowFieldResistThicknessNm: {
    ko: "레지스트 두께 (nm)",
    en: "Resist thickness (nm)",
  },
  betaFlowFieldHardMaskThicknessNm: { ko: "하드마스크 두께 (nm)", en: "Hard mask thickness (nm)" },
  // THE LABEL IS THE OWNER'S WORDING AND THIS SENTENCE IS WHAT IT CANNOT SAY.
  // 하드마스크 두께 (nm) does not say whether the figure is the thickness still
  // there or the thickness that was deposited, and a hard mask is the one mask
  // that can arrive at an etch already part-consumed: it is a film on the chip
  // rather than a coat spun for this step, which `maskSeedForEtch` is why the
  // box opens empty. etch-prediction.ts's `maskOutlookFor` compares the
  // predicted consumption against the whole of this figure, so a deposited
  // thickness typed here reports a mask surviving an etch that may have nothing
  // left to give.
  //
  // IT STATES THE ASSUMPTION RATHER THAN RENAMING THE BOX. Renaming it would be
  // this repository rewriting a sentence the owner wrote; saying what the
  // verdict does with the number is a fact about the code, and the designer is
  // the one who knows whether their film has been etched before.
  //
  // The resist box gets none, and that is a difference between the two masks
  // rather than an omission. A coat is spun for the etch under it, so its
  // thickness is both the deposited and the remaining one.
  betaFlowFieldHardMaskThicknessNmHint: {
    ko: "버팀 판정은 적힌 두께 전체를 깎여 나갈 몫으로 계산합니다. 이미 식각을 거친 하드마스크라면 남은 두께를 적어 주세요.",
    en: "The survival check treats the whole figure as consumable, so on a hard mask an earlier etch has already eaten into, write the thickness that is left.",
  },
  betaFlowFieldEtchDurationS: { ko: "식각 시간 (s)", en: "Etch time (s)" },
  betaFlowFieldTargetFilm: { ko: "식각 대상 막", en: "Film to etch" },
  // What the recipe fixed, said as a reading rather than as boxes. 식각 가스
  // 등의 조건은 레시피 선택에 따라서 그냥 고정되는 수정불가능한 란으로 사용자가
  // 확인만 할 수 있도록 하는게 맞을 듯함.
  // THE HEADING NAMES THE RECIPE, WHICH IS WHY IT IS A WORD AND NOT A SENTENCE.
  // "이 레시피가 고정한 조건" -> "[식각 레시피 이름] 조건". The card is drawn only
  // for a resolved recipe, so there is always a name to put in front of this,
  // and the dictionary has no interpolation on purpose: a key holding
  // "{name} 조건" would be a format string nothing else on this surface has, and
  // 조건 after a name is the whole of the grammar either language needs.
  //
  // The card's absence covers the case with no name. `etchRecipeForStep` answers
  // null for a box nobody has answered AND for 기타(직접입력), because it resolves
  // a listed id, and EtchOutlook is not rendered at all for null. So this heading
  // cannot be reached without a published recipe to name.
  betaFlowEtchFixedConditionsOf: { ko: "조건", en: "conditions" },
  // The owner's own replacement, verbatim: "이 식각 조건은 수정할 수 없습니다.
  // 자세한 것은 공정 담당자에게 문의하세요." What it says that the sentence it
  // replaces did not is who to ask. The old one explained the mechanism, which a
  // designer reading a locked card has already worked out; what they do not know
  // is that the conditions are somebody's to change and whose.
  betaFlowEtchFixedNote: {
    ko: "이 식각 조건은 수정할 수 없습니다. 자세한 것은 공정 담당자에게 문의하세요.",
    en: "These etch conditions cannot be changed. Ask the process owner if you need to know more.",
  },
  // Printed in the condition's own row, so a recipe silent about one says so
  // where the figure would have been rather than leaving the row out.
  betaFlowEtchConditionUnset: {
    ko: "이 레시피에 적혀 있지 않음",
    en: "not stated in this recipe",
  },
  // A PREDICTION, AND THE LABEL SAYS SO IN BOTH LANGUAGES. 식각 레시피에
  // 기록되어 있는 식각률을 기반으로 식각 깊이가 어떻게 되는지 계산하여 보여주는
  // 게 좋을 듯. The arithmetic goes on the line beside it, because a designer who
  // can see the rate and the seconds can check the number themselves, and a
  // figure nobody can check is a figure nobody should act on.
  betaFlowEtchDepthHeading: { ko: "예상 식각 깊이 (nm)", en: "Predicted etch depth (nm)" },
  betaFlowEtchDepthNote: {
    ko: "레시피의 식각률과 위 식각 시간으로 계산한 예상값이며, 실제로 측정한 깊이가 아닙니다.",
    en: "Computed from the recipe's etch rate and the time above. A prediction, not a measured depth.",
  },
  // The same note when the rate is the lab's fit of this recipe on this film,
  // which etch-fit.ts prefers over the recipe's stated figure.
  betaFlowEtchDepthNoteFit: {
    ko: "같은 레시피로 같은 막을 식각한 실측값을 피팅한 식각률과 위 식각 시간으로 계산한 예상값이며, 실제로 측정한 깊이가 아닙니다.",
    en: "Computed from the etch rate fitted to the lab's measured etches of this recipe on this film, and the time above. A prediction, not a measured depth.",
  },
  // Beside a predicted figure: which figure it was computed from. {n} is the
  // number of measured etches the fit used.
  betaEtchFromFit: { ko: "실측 피팅 {n}건", en: "lab fit, {n} etches" },
  betaEtchFromRecipe: { ko: "레시피 값", en: "recipe value" },
  betaEtchDeadTime: { ko: "지연 {s} s", en: "delay {s} s" },
  betaFlowEtchDepthNoRate: {
    ko: "이 레시피에 식각률이 적혀 있지 않아 깊이를 계산할 수 없습니다.",
    en: "This recipe states no etch rate, so the depth cannot be computed.",
  },
  betaFlowEtchDepthNoTime: {
    ko: "식각 시간을 적으면 예상 깊이를 계산해 보여줍니다.",
    en: "Type the etch time and the predicted depth appears here.",
  },
  // The mask. 레지스트 목표 두께 및 선택비를 기반으로 계산했을 때 해당 식각 시간
  // 동안 레지스트 마스크가 버티지 못하면 경고 문구를 띄워주기.
  betaFlowMaskHeading: { ko: "레지스트 마스크", en: "Resist mask" },
  betaFlowMaskConsumed: { ko: "예상 소모 레지스트 (nm)", en: "Predicted resist consumed (nm)" },
  // 레지스트 두께 and no longer 도포 목표 두께, because the figure moved. It was
  // the coating step's own target, walked up the flow; it is now the box on this
  // step, which that target is only the default of. A line still reading
  // 도포 목표 두께 would send a designer to the coating step to change a number
  // that is in front of them.
  betaFlowMaskTarget: { ko: "레지스트 두께 (nm)", en: "Resist thickness (nm)" },
  // THE WARNING, AND IT CARRIES BOTH FIGURES AT ITS CALL SITE. A warning that
  // said only that the mask fails would leave the designer with nothing to act
  // on: whether to coat thicker, etch shorter or pick another recipe is their
  // decision and it needs the two numbers to make.
  betaFlowMaskFails: {
    ko: "이 식각 시간이면 레지스트 마스크가 버티지 못합니다.",
    en: "The resist mask will not survive this etch time.",
  },
  betaFlowMaskSurvives: {
    ko: "이 식각 시간이면 레지스트 마스크가 남습니다.",
    en: "The resist mask survives this etch time.",
  },
  // THE OWNER'S OWN SENTENCE, VERBATIM. 만약 정보가 없으면 … 라는 안내 문구
  // 보여주기. It is quoted rather than paraphrased because it is the one string
  // in this feature he wrote out himself.
  betaFlowMaskNoSelectivity: {
    ko: "해당 식각 조건에 대한 레지스트 선택비 정보가 없습니다. 레지스트가 식각 조건을 버티지 못할 수 있으니 유의하세요.",
    en: "This etch recipe records no selectivity for that resist. The resist may not survive these etch conditions, so take care.",
  },
  // The third state, and it names what is missing rather than warning about a
  // mask nothing here has measured. A warning with no figures behind it is a
  // warning a designer learns to ignore; silence would be worse, because a step
  // that says nothing about its mask reads as a step whose mask is fine.
  //
  // IT SENDS THEM TO THIS STEP'S OWN BOXES AND NO LONGER TO THE COATING STEP
  // ABOVE, which is where the two figures now are: 여기에서 레지스트와 레지스트
  // 두께를 입력함. The old wording named a step the designer would have had to
  // navigate to, to change a number that is now one line above this sentence.
  betaFlowMaskUnknown: {
    ko: "레지스트와 두께가 모두 적혀 있지 않아 마스크를 확인하지 못했습니다. 위의 레지스트와 레지스트 두께를 적어 주세요.",
    en: "The mask was not checked, because the resist and its thickness are not both filled in. Fill in the resist and its thickness above.",
  },
  // The hard mask's own strings, which are the same card read for the other
  // answer. 하드마스크 물질도 따로 공정항목 관리에 넣어주면 좋을듯.
  //
  // ITS OWN STRINGS AND NOT A WORD SWAPPED INTO THE RESIST'S, because the
  // resist's 선택비 정보가 없습니다 sentence is the owner's own and names the
  // resist in it, and because a designer reading 레지스트 on a hard-masked etch
  // would not know whether the page had understood their step.
  //
  // IT HAS A VERDICT NOW. There used to be a betaFlowHardMaskNoVerdict saying
  // 남은 두께를 기록하지 않으므로 버티는지는 직접 확인해야 합니다, which was true
  // while nothing recorded a hard mask's thickness. 하드마스크 두께 (nm)
  // 입력란이 나옴 records it, so the page answers the question instead of handing
  // it back, and that string is gone.
  betaFlowHardMaskHeading: { ko: "하드마스크", en: "Hard mask" },
  betaFlowHardMaskConsumed: { ko: "예상 소모 하드마스크 (nm)", en: "Predicted hard mask consumed (nm)" },
  betaFlowHardMaskTarget: { ko: "하드마스크 두께 (nm)", en: "Hard mask thickness (nm)" },
  betaFlowHardMaskUnnamed: {
    ko: "하드마스크 물질과 두께가 모두 적혀 있지 않아 마스크를 확인하지 못했습니다. 위의 하드마스크 물질과 두께를 적어 주세요.",
    en: "The mask was not checked, because the hard mask material and its thickness are not both filled in. Fill in both above.",
  },
  betaFlowHardMaskNoSelectivity: {
    ko: "해당 식각 조건에 대한 하드마스크 선택비 정보가 없습니다. 하드마스크가 식각 조건을 버티지 못할 수 있으니 유의하세요.",
    en: "This etch recipe records no selectivity for that hard mask. It may not survive these etch conditions, so take care.",
  },
  betaFlowHardMaskFails: {
    ko: "이 식각 시간이면 하드마스크가 버티지 못합니다.",
    en: "The hard mask will not survive this etch time.",
  },
  betaFlowHardMaskSurvives: {
    ko: "이 식각 시간이면 하드마스크가 남습니다.",
    en: "The hard mask survives this etch time.",
  },
  betaFlowFieldThicknessNm: { ko: "두께 (nm)", en: "Thickness (nm)" },
  betaFlowFieldExposureMjCm2: { ko: "노광량 (mJ/cm²)", en: "Exposure (mJ/cm²)" },
  betaFlowFieldDevelopS: { ko: "현상 시간 (s)", en: "Development time (s)" },
  // 전자빔 증착의 경우는 증착 속도만 설정하면 되고. The one box an evaporation's
  // stage draws, and the five below are the sputter's.
  betaFlowFieldRateAPerS: { ko: "증착 속도 (Å/s)", en: "Deposition rate (Å/s)" },
  betaFlowFieldPowerW: { ko: "파워 (W)", en: "Power (W)" },
  betaFlowFieldPressureMtorr: { ko: "압력 (mTorr)", en: "Pressure (mTorr)" },
  betaFlowFieldArgonSccm: { ko: "Ar 유량 (sccm)", en: "Ar flow (sccm)" },
  betaFlowFieldRemovedNm: { ko: "목표 제거 두께 (nm)", en: "Target removal (nm)" },
  betaFlowFieldRoughnessRaNm: { ko: "목표 거칠기 (nm)", en: "Target roughness (nm)" },
  betaFlowFieldPolishDurationS: { ko: "연마 시간 (s)", en: "Polish time (s)" },
  betaFlowFieldCustomName: { ko: "공정 이름", en: "Step name" },
  // The list, then the four boxes one row of it holds, which is how the gases
  // and the selectivities are named too. The list's own name carries no unit,
  // because the unit is inside the row rather than in the caption: 단위도 직접
  // 입력.
  betaFlowFieldCustomQuantities: { ko: "파라미터", en: "Parameters" },
  betaFlowFieldQuantityName: { ko: "파라미터 이름", en: "Parameter name" },
  betaFlowFieldQuantityValue: { ko: "값", en: "Value" },
  betaFlowFieldQuantityPrefix: { ko: "접두사", en: "Prefix" },
  betaFlowFieldQuantityUnit: { ko: "단위", en: "Unit" },
  betaFlowQuantities: { ko: "개", en: "parameters", enOne: "parameter" },
  betaFlowAddQuantity: { ko: "파라미터 추가", en: "Add a parameter" },
  betaFlowRemoveQuantity: { ko: "파라미터 빼기", en: "Remove parameter" },
  betaFlowQuantityNoPrefix: { ko: "없음", en: "None" },
  betaFlowQuantityUnnamed: {
    ko: "이름을 적지 않은 파라미터가 있습니다. 이름을 적거나 그 줄을 빼 주세요.",
    en: "A parameter row has no name. Name it or take that row out.",
  },
  betaFlowQuantityRepeated: {
    ko: "같은 이름이 두 줄에 있습니다. 파라미터 이름은 줄마다 달라야 합니다.",
    en: "One name appears on two rows. Each parameter needs a name of its own.",
  },
  betaFlowQuantityHint: {
    ko: "이 공정이 기록하는 값을 직접 정합니다. 단위는 직접 적고, 앞에 붙는 접두사는 고르면 됩니다. 등록된 단위는 단위 칸에서 바로 고를 수 있습니다.",
    en: "Name the figures this step records. Type the unit and pick the prefix in front of it; registered units are offered in the unit box.",
  },

  // Unit 8's workbench hero said 레이아웃 올리기 and 내 레이아웃에서 보기 under
  // the designer's newest upload. The hero shows a flow now, so both links
  // point at the flow instead and their entries went with the component.

  // Unit 3b, the material a step is made of. Appended as one block so a
  // parallel unit's keys merge beside these rather than through them.
  betaFlowMaterialNone: { ko: "선택 안 함", en: "Not chosen" },
  betaFlowMaterialRetired: { ko: "지금은 제공 안 함", en: "no longer offered" },
  betaFlowThicknessFixed: {
    ko: "이 박막은 두께가 정해져 있어, 두께는 적지 않습니다.",
    en: "This film has a fixed thickness, so the thickness is not yours to type.",
  },
  betaFlowMaterialUnpaired: {
    ko: "이 레지스트와 짝이 아님",
    en: "not paired with this resist",
  },
  /**
   * The same note on the resist box, where the narrowing is the exposure and
   * not a pairing.
   *
   * ONE SENTENCE SERVED BOTH AND IT WAS NONSENSE ON ONE OF THEM. The box labels
   * a kept value its own list no longer offers, and the sentence above was
   * written for the developer box, where the resist beside it is what rules the
   * developer out. 11-24 added a second narrowing, the resist's own 전자빔
   * 레지스트 / 포토레지스트 class, and routed it through the same string. Driven
   * and read on a photolitho step holding an e-beam-only resist: `ZEP520A …
   * 이 레지스트와 짝이 아님`, which says a resist is not paired with itself.
   *
   * Keyed per catalog in flow-fields.ts rather than branched here, because
   * which fact rules a box out is a fact about that box.
   */
  betaFlowMaterialNotForExposure: {
    ko: "이 노광 방식용이 아님",
    en: "not for this exposure",
  },
  /**
   * What a narrowed-out value says when its catalog has no sentence of its own.
   *
   * True of every narrowing, which is the point: the two above are true of one
   * each. A later `limitTo` that narrows a third catalog gets a sentence that is
   * merely thin rather than one that is wrong, which is the failure the resist
   * box just had.
   */
  betaFlowMaterialNarrowedOut: {
    ko: "이 스텝에서는 고를 수 없음",
    en: "not offered on this step",
  },
  betaFlowMaterialMissing: { ko: "이름을 찾을 수 없음", en: "Name not found" },

  // R3, the page frame. Appended as one block so a parallel unit's keys merge
  // beside these rather than through them.
  betaNavLabel: { ko: "사이트 구역", en: "Site sections" },

  // R7, the strip at a width that cannot hold it, and the one control on this
  // surface still speaking Chromium's English. Appended as one block so a
  // parallel unit's keys merge beside these rather than through them.
  betaNavTrayOpen: { ko: "다른 구역 보기", en: "Show the other sections" },
  // The version badge beside the site's name and the update log it opens.
  betaChangelogHeading: { ko: "업데이트 로그", en: "Update log" },
  betaChangelogUnseen: { ko: "새 업데이트 있음", en: "new updates" },
  betaChangelogKindAdded: { ko: "새 기능", en: "New" },
  betaChangelogKindChanged: { ko: "바뀜", en: "Changed" },
  betaChangelogKindFixed: { ko: "고침", en: "Fixed" },

  // U6, booking a step into a slot. Appended as one block so a parallel unit's
  // keys merge beside these rather than through them.
  //
  // No sentence here interpolates a number. A refusal has to show what the slot
  // asked for beside what the analyzer measured, and the page puts the two
  // figures next to the sentence instead, the way the slot card already sets
  // its requirements out. A dictionary that carried the numbers would need a
  // formatter per language and would make the numbers unreadable in a diff.
  betaErrBookingRefused: {
    ko: "예약이 거절되었습니다. 확인 결과를 보세요.",
    en: "The booking was refused. Read the result of the check.",
  },
  betaErrBookingChanged: {
    ko: "예약할 시간이 확인했을 때와 달라져 예약하지 않았습니다. 슬롯을 다시 골라 시간을 확인해 주세요.",
    en: "Not booked, because the time it takes is no longer the one you checked. Pick the slot again to see the new time.",
  },
  betaErrStepBooked: {
    ko: "예약된 스텝은 고칠 수 없습니다. 예약을 먼저 취소하세요.",
    en: "A booked step cannot be changed. Cancel the booking first.",
  },
  betaErrSlotEditBreaksBookings: {
    ko: "이미 들어온 예약과 맞지 않아 이렇게 수정할 수 없습니다.",
    en: "That edit contradicts a booking already in this slot.",
  },

  // The rules a requirement set states, one sentence each.
  betaBookFitMarkerLayer: {
    ko: "정렬 노광인데 99번 레이어에 정렬 마크가 없습니다",
    en: "Aligned exposure, but layer 99 carries no alignment marks",
  },
  betaBookFitPatternExtent: {
    ko: "패턴이 패턴 영역 안에 들어가야 합니다",
    en: "The pattern has to fit inside the pattern area",
  },
  betaBookFitPatternCentre: {
    ko: "패턴 중심이 원점에 있어야 합니다",
    en: "The pattern has to be centred on the origin",
  },

  // Why a pairing cannot be booked.
  betaBookBlockSlotClosed: {
    ko: "이 슬롯은 닫혔습니다. 새 예약을 받지 않습니다.",
    en: "This slot is closed and takes no new bookings.",
  },
  betaBookBlockStepTypeMismatch: {
    ko: "이 슬롯이 돌리는 공정과 이 스텝의 공정이 다릅니다.",
    en: "This slot runs a different kind of step from this one.",
  },
  betaBookBlockAlreadyBooked: {
    ko: "이 스텝은 이미 예약되어 있습니다.",
    en: "This step is already booked.",
  },
  betaBookBlockLayoutMissing: {
    ko: "이 슬롯은 레이아웃 조건이 있어서 GDS를 올린 칩만 받습니다.",
    en: "This slot states layout requirements, so it takes only a chip with an uploaded layout.",
  },
  betaBookBlockDoseMissing: {
    ko: "도즈를 적지 않아 예상 시간을 낼 수 없습니다. 아래 스텝에 적어 주세요.",
    en: "There is no estimate without a dose. Fill one in on the step named below.",
  },
  betaBookBlockOverCapacity: {
    ko: "예상 시간이 이 슬롯에 남은 시간보다 깁니다.",
    en: "The estimate is longer than this slot has left.",
  },

  // Unit 102
  //
  // What is wrong and does not refuse the booking. One sentence shared by the
  // two surfaces that read it, because what the rules say is the same fact
  // whoever is reading: the designer deciding whether to commit, and the
  // operator opening the commission in their own slot. What it means for the
  // reader is the sentence after it, and that one is per surface.
  //
  // It took `betaBookBlockRequirementsFailed`'s place rather than sitting
  // beside it. That key said this could not be booked, which is no longer what
  // happens, and nothing else referenced it.
  betaBookWarnRequirementsUnmet: {
    ko: "레이아웃이 이 슬롯의 레이아웃 규약을 만족하지 않습니다.",
    en: "The layout does not satisfy this slot's layout rules.",
  },
  betaBookWarnAcceptedAnyway: {
    ko: "그래도 예약은 접수됩니다.",
    en: "The booking is accepted all the same.",
  },
  // The second warning, and the owner's own sentence about it: `파라미터 수정은
  // 가능하게 해야함.` It says who can do what about it, because the two remedies
  // belong to two different people and neither of them is this page.
  betaBookWarnHoldOutgrown: {
    ko: "예약한 뒤에 조건이 바뀌어서, 바뀌기 전에 계산한 노광 시간이 지금 조건에는 모자랍니다. 예약 시간은 그대로이고, 옮기는 것은 공정 관리자만 할 수 있습니다.",
    en: "The values changed after this was booked, so the exposure priced before the change no longer covers it. The reservation stands as it is, and only the facility can move it.",
  },
  // The same fact with no estimate to compare, which is an exposure that has
  // stopped saying what it writes. It names both boxes, because the two ways in
  // are a cleared dose and a layer choice the slot allows none of.
  betaBookWarnHoldUnpriceable: {
    ko: "지금 조건으로는 노광 시간을 계산할 수 없습니다. 도즈와 노광 레이어를 확인하세요.",
    en: "The exposure time cannot be computed from today's values. Check the dose and the exposure layers.",
  },

  // The panel itself.
  betaBookHeading: { ko: "슬롯에 예약", en: "Book into a slot" },
  betaBookIntro: {
    ko: "예약하지 않은 공정은 어떤 조건에도 묶이지 않습니다.",
    en: "A step you do not book is bound by none of these rules.",
  },
  betaBookChecking: { ko: "확인 중...", en: "Checking..." },
  betaBookRequired: { ko: "조건", en: "Required" },
  betaBookMeasured: { ko: "측정값", en: "Measured" },
  betaBookNeeds: { ko: "필요", en: "Needs" },
  betaBookRemaining: { ko: "남은 가용시간", en: "Available time left" },
  betaBookClear: {
    ko: "조건을 모두 만족합니다.",
    en: "Every rule is satisfied.",
  },
  betaBookCommit: { ko: "이 슬롯에 예약", en: "Book into this slot" },
  betaBookCommitting: { ko: "예약 중...", en: "Booking..." },
  betaBookCancel: { ko: "예약 취소", en: "Cancel this booking" },
  betaBookCancelling: { ko: "취소 중...", en: "Cancelling..." },
  // 슬롯을 예약하면 "운영자 보장" 이라는 제목이 되어있는데, "예약된 슬롯 정보" 라는
  // 직관적인 제목이 좋음.
  //
  // THE KEY WAS RENAMED WITH IT, because `betaBookGuaranteed` had stopped
  // describing what it says twice over. A heading over a list of facts is not a
  // claim, and the claim it used to make is no longer true of the form below it:
  // the step's values are the designer's to change while the booking stands.
  // What the slot guarantees is the window, which the rows under this heading
  // name one by one.
  betaBookSlotHeading: { ko: "예약된 슬롯 정보", en: "Reserved slot details" },
  // The eyebrow's own word, which the heading above used to be used for as well.
  // A title reads as a title in a run of eyebrow words, so the two parted: this
  // one is a state, beside `슬롯 미지정`, which is its opposite.
  betaBookSlotted: { ko: "슬롯 예약됨", en: "Slot reserved" },
  // `betaBookReserved` STOOD HERE SAYING `확보한 시간` AND IS GONE, NOT
  // RENAMED. The owner asked for 예상 노광 시간 in its place, and that is
  // betaBookEstimate below, which the unbooked panel already prints over the
  // same figure. So the booked row takes that key rather than a second one
  // holding the same four words: one figure, one name, and nothing left to
  // drift apart.
  //
  // What 확보한 시간 bought was the sense that the minutes are a promise rather
  // than an estimate, and betaBookEditableHold below already spends a sentence
  // walking that back.
  //
  // Beside 예상 노광 시간, because the warning prints the pair and the second
  // figure only means anything against the first. `지금 조건` and not `예상`,
  // which both rows are now: this is the same estimate taken again off the row
  // as it now stands.
  betaBookEstimateNow: { ko: "지금 조건", en: "At today's values" },
  betaBookBookedInto: { ko: "예약한 슬롯", en: "Booked into" },
  betaBookClosedButHeld: {
    ko: "슬롯은 닫혔고 예약은 그대로 남아 있습니다.",
    en: "The slot is closed and the booking stands.",
  },
  // It replaced betaBookFrozen, which said `예약하면 이 스텝의 값은 고정됩니다`
  // and was a true description of a form nobody could type into. The form is
  // open now, so the line has to say what the booking does promise and what it
  // does not: the window is held, the minutes were priced once, and a changed
  // recipe is re-priced for the reader rather than for the reservation.
  betaBookEditableHold: {
    ko: "값은 계속 고칠 수 있습니다. 위의 예상 노광 시간은 예약하거나 옮길 때의 조건으로 계산한 값이라, 조건을 바꾸면 다시 계산해 아래에 알려줍니다.",
    en: "The values stay yours to change. The estimated exposure above was priced from the values when it was booked or moved, so a change is re-priced and reported below.",
  },
  /**
   * The same promise on a slot that priced nothing, which is every 날짜 슬롯.
   *
   * THE SENTENCE ABOVE POINTS AT A ROW, AND ON THESE THERE IS NO ROW. `위의
   * 예상 노광 시간은` was written for a window, where the panel prints the
   * figure the booking froze. A date slot rations no minutes, so the panel
   * prints no such row, and that sentence spent two clauses on a figure the
   * reader could not find. Driven on a dicing and a CVD booking before this
   * key existed, in both languages.
   *
   * It is also the wrong noun twice on those two steps. Neither a saw nor a
   * deposition exposes anything, so 노광 시간 named a quantity that does not
   * exist there rather than one that is merely absent.
   *
   * What survives is the half that is true on every slot: the form stays open
   * after a booking. 예약된 슬롯에서도 파라미터 수정 허용 is the owner's, and
   * the pricing clause was never about that.
   */
  betaBookEditableNoHold: {
    ko: "값은 계속 고칠 수 있습니다.",
    en: "The values stay yours to change.",
  },
  betaBookAreaMeasured: { ko: "측정 면적", en: "Measured area" },
  betaBookLayers: { ko: "노광 레이어", en: "Exposure layers" },
  // D130. The verdict's own word for the doses it priced the minutes at. Its
  // own key rather than `betaFlowFieldDoseUcCm2`, which carries the unit and is
  // the step box's label, and rather than `betaFlowExposureWord`, which is the
  // card's numbered prefix: the unit rides on each figure here.
  //
  // `도즈` AND NOT `노광량`, AND THE PROSE ON THIS PANEL NOW AGREES. This figure's
  // whole job is to be matched against the number on the step's own card eight
  // lines up, and that card says 도즈, as does every other box on the surface
  // that labels this quantity.
  //
  // The owner settled it on 2026-11-29 (D286). Three Korean strings on this
  // panel said 노광량 and the row had only noticed one. The deciding evidence was
  // not taste: all three already said `dose` in English, and the key of one of
  // them is `betaBookBlockDoseMissing`. The Korean was the side that drifted.
  //
  // THE TWO WORDS ARE NOT SYNONYMS, which is why this is a correction and not a
  // preference. `도즈 (µC/cm²)` is the e-beam quantity and `노광량 (mJ/cm²)` is
  // the photolithography one. This panel reaches `dose_missing` through
  // `exposuresOf`, which is e-beam only, so 도즈 is the quantity it means.
  // `betaBookSlotHasRequirements` still says 노광량 and must, because it explains
  // photolithography.
  betaBookDose: { ko: "도즈", en: "Dose" },
  betaBookEstimate: { ko: "예상 노광 시간", en: "Estimated exposure" },
  betaBookEstimateBand: {
    ko: "도즈 오차를 더한 최대값으로 확보합니다.",
    en: "Reserved at the top of the dose band.",
  },
  // THE CALCULATOR SAYS BOTH FIGURES AND THE PANEL SAYS ONE, which is not a
  // disagreement: they answer different questions. The panel is taking a window
  // and may not under-reserve, so it shows the top of the band and the sentence
  // above explains why. The calculator is a designer asking how long a write
  // takes before any slot exists, and the owner asked for the midpoint with the
  // band named beside it rather than a sentence under it.
  betaBookEstimatePecMax: { ko: "PEC 고려 최대", en: "PEC max" },

  // Unit 10, the commission, in the rail and in the panel.
  betaFlowCommissionBody: {
    ko: "세 스텝이 한 몸이라 같이 지워지고, 슬롯 하나에 한 번으로 예약됩니다.",
    en: "One body: they are deleted together, and one booking covers all three.",
  },
  betaFlowCommissionMemberOf: { ko: "의뢰 묶음의 스텝", en: "Part of a commission" },
  betaFlowDeleteCommission: { ko: "의뢰 묶음 삭제", en: "Delete this commission" },
  betaFlowDeleteCommissionWarning: {
    ko: "세 스텝에 적어 둔 값이 함께 지워집니다.",
    en: "The values entered on all three steps are deleted with it.",
  },
  betaFlowDuplicateCommission: { ko: "의뢰 묶음 복제", en: "Duplicate this commission" },
  betaFlowDeletingCommission: { ko: "삭제 중...", en: "Deleting..." },
  betaBookUnslotted: { ko: "슬롯 미지정", en: "No slot named" },
  betaBookUnslottedWarning: {
    ko: "이 의뢰 공정은 아직 슬롯을 지정하지 않았습니다. 공정 관리자는 아무것도 약속하지 않았습니다.",
    en: "This commission has no slot named yet, and the operator has promised nothing.",
  },
  betaBookUnslottedNoneOpen: {
    ko: "지금 열린 전자빔 슬롯이 없습니다. 묶음은 그대로 남아 있고, 공정 관리자가 창을 열면 여기서 지정할 수 있습니다.",
    en: "No electron-beam slot is open right now. The commission stands, and you can name a slot here once the operator opens a window.",
  },
  betaBookCommissionIntro: {
    ko: "확보하는 시간은 노광 스텝의 측정 면적과 도즈로 계산합니다.",
    en: "The minutes come from the exposure step's measured area and dose.",
  },
  betaBookCovers: { ko: "함께 예약되는 스텝", en: "Steps covered" },
  betaBookSteps: { ko: "개", en: "steps", enOne: "step" },
  betaBookBlockCommissionRequired: {
    ko: "이 슬롯은 의뢰 공정만 받습니다. 낱개 스텝은 넣을 수 없습니다.",
    en: "This slot takes a commission only. A single step cannot go into it.",
  },
  betaBookNoSlotsForStep: {
    ko: "이 공정을 돌리는 열린 슬롯이 없습니다. 예약하지 않아도 공정 계획은 그대로 남습니다.",
    en: "No open slot runs this kind of step. The plan stands whether you book it or not.",
  },
  betaBookPickOpen: { ko: "슬롯 고르기", en: "Pick a slot" },
  // The two halves of a choice that is not a booking yet. The first takes the
  // place of `betaBookUnslottedWarning`, which said no slot was named directly
  // over the line naming the chosen one.
  betaBookChosenNotBooked: {
    ko: "고른 슬롯은 아직 예약되지 않았습니다.",
    en: "The slot you picked is not booked yet.",
  },
  betaBookPickAgain: { ko: "슬롯 다시 고르기", en: "Pick another slot" },
  betaBookSlotChosen: { ko: "고른 슬롯", en: "Chosen" },
  betaBookSlotHasRequirements: { ko: "레이아웃 조건 있음", en: "Has layout requirements" },

  // Unit 10 refusals.
  betaErrCommissionIndivisible: {
    ko: "의뢰 공정의 세 스텝은 한 몸이라 하나만 지울 수 없습니다. 묶음 전체를 지우세요.",
    en: "A commission's three steps are one body, so one cannot be deleted alone. Delete the whole commission.",
  },
  betaErrCommissionBooked: {
    ko: "예약된 의뢰 공정입니다. 먼저 예약을 취소하세요.",
    en: "This commission is booked. Cancel the booking first.",
  },
  betaErrChipNotCommissioned: {
    ko: "직접 공정으로 만든 칩입니다. 의뢰 공정을 넣으려면 칩의 답을 먼저 바꾸세요.",
    en: "This chip says you run its electron beam yourself. Change the chip's answer before adding a commission.",
  },
  betaErrChipModeLocked: {
    ko: "이 칩에 의뢰 묶음이 있어서 답을 바꿀 수 없습니다. 묶음을 먼저 지우세요.",
    en: "This chip holds a commission, so the answer cannot change. Delete the commission first.",
  },

  betaErrFlowNotEmpty: {
    ko: "이미 스텝이 있는 공정에는 추천 공정을 깔 수 없습니다. 스텝을 모두 지우고 다시 하세요.",
    en: "The standard flow cannot be laid over a flow that already has steps. Clear them first.",
  },

  // Unit 12: a card per step type, and the page each one opens. One contiguous
  // block, appended, so a parallel unit's additions merge beside it rather than
  // through it.

  // The long explanation of each step type, which /steps/<type> is for.
  // It ships with the code because a step type is code, and in both languages
  // because a page that explains the process in one of them is half a page.
  betaStepChipPrepAbout: {
    ko: "뒤에 오는 모든 단계가 올라갈 기판을 고르고, 칩 크기를 정하는 단계입니다. 기판은 보기보다 많은 것을 정합니다. 식각 선택비, 버틸 수 있는 온도, 나중에 본딩이 되는지가 모두 기판에서 따라옵니다. 칩 크기는 장비가 닿는 범위와 지그에 맞아야 합니다. 직접 공정이면 설계자가 여기서 정합니다. 의뢰 공정은 고르는 순간 이 두 칸이 잠기고, 크기는 예약한 슬롯의 레이아웃 조건이 정합니다. 슬롯을 잡기 전까지는 정해진 크기가 없습니다.",
    en: "Choosing the substrate every later step is built on, and setting the chip size. The substrate decides more than it looks: the etch selectivity, the temperature the chip will survive, and whether it can be bonded later all follow from it. The size has to suit the area the tools can reach and the holders they clamp it in. On a self-run chip you set it here. On a commissioned chip both boxes lock the moment you commission it, and the booked slot's layout requirements decide the size, so until you book there is no size to show.",
  },
  betaStepCleaningAbout: {
    ko: "표면을 깨끗하게 하는 단계이고, 레지스트 제거도 여기에 들어갑니다. 두 가지 일이 한 단계인 이유는 쓰는 약품 목록이 같기 때문입니다. 유기물, 파티클, 자연 산화막은 서로 다른 약품으로 떼어내므로 약품은 무엇을 떼어내려는지에서 따라옵니다. 남는 기록은 어떤 약품을 얼마나, 몇 도에서 썼는지입니다.",
    en: "Getting the surface clean, which is also where stripping a resist belongs. The two are one type because they draw on one list of chemistries. Organics, particles and native oxide each come off in something different, so the chemistry follows from what you are trying to remove. What the step records is which chemistry, for how long, and at what temperature.",
  },
  betaStepResistCoatingAbout: {
    ko: "레지스트를 한 번 올리는 단계이고, 그 한 번 안에서 스핀을 단계로 나눠 적습니다. 낮은 rpm으로 펴고 높은 rpm으로 얇게 가는 것이 보통인데, rpm 하나와 시간 하나로는 그 둘 중 어느 쪽인지 말할 수 없습니다. 두께를 정하는 것은 마지막 스핀 단계이고, 어느 rpm이 목표 두께에 닿는지는 레지스트에 딸린 스핀 커브가 말해 줍니다. 두 번 도포하는 것은 이 단계를 두 번 두는 것이고, 한 번 도포 안의 두 스핀과는 다른 공정 사실입니다.",
    en: "One coat of resist, with the spin written down in stages. A spread at low rpm followed by a thin-down at high rpm is the ordinary way to coat, and a single rpm with a single time cannot say which of the two it is. Only the last stage sets the thickness, and the resist's own spin curve says which rpm reaches the target. Two coats are two of these steps, which is a different process fact from two stages inside one coat.",
  },
  betaStepEbeamLithoAbout: {
    ko: "마스크 없이 전자빔으로 레지스트에 패턴을 직접 쓰는 단계입니다. 쓰는 도즈는 레지스트에 딸린 값이라 레지스트를 여기서도 고릅니다. 가속 전압과 애퍼처는 컬럼이 설정해 둔 값이라 적지 않고, 빔 전류도 전류를 바꾸려면 컬럼을 다시 로딩해야 하므로 슬롯을 여는 쪽에서 미리 고정합니다. 현상액은 노광 바로 뒤에 따라오므로 현상 시간과 함께 이 단계에서 고릅니다.",
    en: "Writing the pattern straight into the resist with an electron beam, with no mask. The dose that works belongs to the resist, so the resist is named here as well. The accelerating voltage and the aperture are the column's setting and the step does not record them, and the beam current is fixed in advance by whoever opens the slot, because changing it means reloading the column. The developer follows the exposure immediately, so it and its develop time are named here too.",
  },
  betaStepEtchAbout: {
    ko: "열린 곳의 재료를 깎아내 패턴을 만드는 단계입니다. 남은 레지스트나 하드마스크가 가린 곳은 남고 열린 곳이 파입니다. 깎이는 속도는 가스나 용액, 전력, 압력이 함께 정하므로 깊이는 시간으로 계산하지 말고 측정해서 적는 편이 맞습니다. 표면을 평탄하게 만드는 일은 이 단계가 아니라 CMP입니다.",
    en: "Removing material where the pattern is open. What the remaining resist or hard mask covers stays, and what it leaves open goes down. The rate is set by the chemistry, the power and the pressure together, so the depth is worth measuring rather than computing from the time. Flattening a surface is CMP and not this.",
  },
  betaStepCvdAbout: {
    ko: "표면 전체에 박막을 올리는 단계입니다. 패턴은 만들지 않고, 뒤에 오는 노광과 식각이 쓸 재료를 깔아 둡니다. 같은 재료라도 올리는 방법에 따라 응력, 수소 함량, 식각 속도가 달라지므로 박막은 이름만 보지 말고 어떤 공정으로 올린 것인지까지 보고 고르세요. 온도와 증착 시간은 장비가 정하므로 적지 않고, 고를 것은 박막과 두께입니다. 박막에 따라 두께가 하나로 정해져 있는 것도 있습니다.",
    en: "Depositing a film across the whole surface. It makes no pattern; it lays down the material a later exposure and etch will work on. The same material deposited two ways differs in stress, in hydrogen content and in how fast it etches, so a film is chosen by how it was grown and not only by its name. The temperature and the deposition time are the tool's, so the step does not record them; what you choose is the film and the thickness, and some films fix the thickness for you.",
  },
  betaStepPhotolithoAbout: {
    ko: "마스크를 거쳐 빛으로 패턴을 옮기는 단계입니다. 전자빔과 달리 넓은 면적을 한 번에 노광하므로 빠르지만, 해상도는 마스크와 파장이 정합니다. 양성 레지스트라면 노광량이 모자랄 때 패턴이 덜 열리고 넘칠 때 선폭이 퍼지며, 반전 레지스트는 반대로 움직입니다. 어느 쪽이든 노광량과 현상 시간은 따로가 아니라 같이 맞추는 한 쌍입니다.",
    en: "Transferring a pattern through a mask with light. Unlike the electron beam it exposes a wide area at once, so it is fast, but the mask and the wavelength set the resolution. On a positive resist too little dose leaves the pattern unopened and too much widens the line; an image-reversal resist moves the other way. Either way the dose and the develop time are a pair you tune together rather than two numbers.",
  },
  betaStepMetalDepositionAbout: {
    ko: "금속을 올리는 단계이고, 리프트오프도 여기에 들어갑니다. 그래서 이 단계가 세정 용액 목록을 리프트오프 용액으로 함께 씁니다. 리프트오프는 먼저 레지스트로 패턴을 만들고 그 위에 금속을 덮은 뒤 레지스트를 녹여, 원하던 곳의 금속만 남기는 방식입니다. 금속을 식각하지 않고 패턴을 얻는 길이므로 리프트오프였는지 단순증착이었는지를 고르고, 한 번 펌프를 내린 동안 올린 금속들을 아래에서 위로 층마다 두께와 함께 적어 두세요.",
    en: "Putting metal down, which is also where liftoff belongs. That is why this step draws on the cleaning chemistries, as its liftoff solvent. In a liftoff the resist is patterned first, the metal goes over it, and dissolving the resist away leaves metal only where it was wanted. It is a way to get a pattern without etching the metal at all, so say whether it was a liftoff or a plain deposition, and write the metals of one pump-down bottom to top with the thickness of each.",
  },
  betaStepCmpAbout: {
    ko: "슬러리와 패드로 표면을 갈아 평탄하게 만드는 단계입니다. 증착과 식각을 번갈아 하면 표면이 더 이상 평평하지 않고, 그 위에 다시 노광하면 일부가 초점에서 벗어납니다. 웨이퍼 본딩 앞에서는 평탄도만으로 부족하고 표면 거칠기 Ra가 결정적이므로, 본딩이 뒤따를 때는 Ra를 꼭 남겨 주세요.",
    en: "Polishing the surface flat with a pad and a slurry. Depositing and etching in turn leaves a surface that is no longer level, and exposing on top of that puts part of the field out of focus. Before wafer bonding, flatness on its own is not enough and the roughness Ra is what decides it, so record Ra whenever bonding comes next.",
  },
  betaStepDicingAbout: {
    ko: "칩을 하나씩 떼어내는 단계입니다. 보통 공정의 맨 마지막에 오고, 날이 지나갈 길이 결과를 정합니다. 날이 지나가며 잘린 모서리가 깨지면 그 깨짐이 소자 쪽까지 들어올 수 있으므로, 레이아웃을 그릴 때 날이 지나갈 폭을 미리 비워 두는 편이 안전합니다. 이송 속도는 장비가 정하므로 적지 않고, 대신 의뢰서 PDF와 메모로 어디를 어떻게 자를지 설명합니다.",
    en: "Cutting the individual chips out. It usually comes last, and the street the blade follows decides the result. A chipped cut edge can reach into the device, so it pays to leave the blade its width when the layout is drawn. The feed rate is the facility's, so the step does not record it; what says where and how to cut is the request document and the note.",
  },
  betaStepCustomAbout: {
    ko: "위 열 가지에 이름이 없는 단계입니다. 어닐링이 여기에 들어갑니다. 이름을 직접 적어야 하는 유일한 단계인데, 이름이 없으면 나중에 이 줄을 읽는 사람에게 아무 말도 하지 못하기 때문입니다. 온도와 시간, 그리고 메모를 남길 수 있습니다.",
    en: "A step none of the other ten names. Anneal lives here. It is the one type that makes you write a name, because without one this line says nothing to whoever reads the flow later. It takes a temperature, a duration and a note.",
  },

  betaStepTypeBack: { ko: "공정 정보", en: "Process info" },
  /* The same words the bar's own destination carries, so the name has to say
     which of the two steps back. It contains the visible text, which is what
     keeps a reader who says what they see able to reach it. */
  betaStepTypeBackAria: { ko: "공정 정보로 돌아가기", en: "Back to the process info" },
  betaStepTypeRecordsHeading: { ko: "이 단계가 기록하는 값", en: "What a step of this kind records" },
  // One clause per answer the list below gives, because the list gives three
  // now and this sentence explained one. It said 필수 was what a complete
  // recipe has to carry, which was the whole of what `requiredParamsOf` could
  // tell it: a schema either accepts nothing for a key or it does not. The
  // middle answer is the one that sentence had no room for, and it is the one
  // a designer most needs, because nothing refuses the step and the engineer
  // still cannot run it.
  betaStepTypeRecordsIntro: {
    ko: "필수는 없으면 저장이나 예약이 막히는 값, 공정상 필요는 막히지는 않지만 없으면 담당자가 공정을 돌릴 수 없는 값입니다. 잠김으로 표시된 값은 의뢰나 레시피가 정해 주면 설계자가 고치지 않습니다.",
    en: "Required means something refuses the step without it. Needed to run means nothing refuses it and the process engineer cannot run the step without it. A box marked locked is one a commission or a catalog entry decides for you.",
  },
  // The card's footer slot holds a noun phrase on nine of the eleven, so the
  // two that name no stocked material get one too. betaStepsNoCatalog is the
  // same fact as a sentence and stays on the step type's own page, where there
  // is room for it and where it is answering a heading.
  betaStepTypeRequired: { ko: "필수", en: "Required" },
  // The middle of the three, for a box nothing refuses and nobody can run the
  // step without. 필수 would claim the save stops for it and 선택 told a
  // designer it was fine to leave a hotplate's temperature blank, which is the
  // reading this page gave until `FieldNeed` split the two. Worded as what the
  // figure is for rather than as a degree of obligation, because 권장 reads as
  // a suggestion and the sentence behind this value is that the engineer stops
  // at the tool.
  betaStepTypeExpected: { ko: "공정상 필요", en: "Needed to run" },
  betaStepTypeOptional: { ko: "선택", en: "Optional" },
  // The second clause on the four boxes something other than the designer may
  // decide, and what closes F2. Three mechanisms share it and the words name
  // none of them, because the row has space for the fact and not for the list:
  // a commissioned chip's prep step takes its size from the booked window's
  // requirement set, a commissioned exposure runs at its slot's beam current,
  // and a CVD step naming a film whose entry fixes a thickness takes that.
  // `StepBox.shuttable` is the declaration and lib/beta/step-locks.ts is what
  // answers it per step.
  betaStepTypeShuttable: { ko: "다른 곳이 정하면 잠김", en: "Locked when decided elsewhere" },

  // Unit 43, 기타(직접입력) on every box that picks a material out of a
  // published list. A recipe box is not that question and `offersTypedChoice`
  // says so; `betaRecipeChoiceOwn` at the end of this block is what it reads
  // instead. Appended as one block so a parallel unit's keys merge beside these
  // rather than through them.
  betaChoiceOther: { ko: "기타(직접입력)", en: "Other (type it in)" },
  betaChoiceTypedLabel: { ko: "직접 입력", en: "Typed in" },
  betaChoiceTypedPlaceholder: { ko: "목록에 없는 이름", en: "A name not on the list" },
  // Two sentences and not one, because they sit in two places and answer two
  // questions. The short one is beside the box and says which box; the longer
  // one is above the save and says why it is grey. One string in both places
  // read as the page repeating itself.
  betaChoiceTypedBlank: { ko: "이름을 적어 주세요.", en: "Type the name." },
  betaChoiceTypedEmpty: {
    ko: "기타를 고른 칸에 이름을 적어야 저장됩니다.",
    en: "A box set to Other needs a name before this step can be saved.",
  },
  betaChoiceTypedMark: { ko: "목록에 없음", en: "not on the list" },
  // What a recipe box's empty answer is called once the designer has written
  // the values that recipe would have filled in. 레시피 설정 후, 파라미터가
  // 바뀌면 자동으로 레시피가 직접입력으로 변경되도록. It is the same stored state
  // as 선택 안 함, which is why it is a second name for one option rather than a
  // second option. D259 built the second option to check that sentence and it
  // held: two options storing one absence cannot both take, so each pick left
  // the box on the other one's name. What decides which of the two names the
  // option carries is recipe-ownership.ts's `unnamedRecipeAnswerOf`, asked of
  // the option rather than of the box, because a box holding a recipe answers
  // `named` and left this name reading 선택 안 함 over a step full of values. Its own key rather than `betaChoiceOther`, because
  // that one is the free name a material box offers and this names no recipe at
  // all.
  betaRecipeChoiceOwn: { ko: "직접입력", en: "Typed in" },
  betaChoiceNowListed: {
    ko: "이 이름이 지금은 목록에 올라와 있습니다.",
    en: "The lab has since published this name.",
  },
  betaChoiceUseListed: { ko: "목록 항목으로 바꾸기", en: "Use the listed entry" },

  // Unit 45, the eight step forms. One block, same reason.
  betaCatalogCleaningSolution: { ko: "세정 용액", en: "Cleaning solution" },
  betaCatalogLiftoffSolvent: { ko: "리프트오프 용액", en: "Liftoff solvent" },
  betaFlowFieldSubstrateThicknessUm: { ko: "기판 두께 (µm)", en: "Substrate thickness (µm)" },
  betaFlowFieldChipWidthMm: { ko: "칩 가로 (mm)", en: "Chip width (mm)" },
  betaFlowFieldChipHeightMm: { ko: "칩 세로 (mm)", en: "Chip height (mm)" },
  // ONE SENTENCE AND NOT A PAIR, which is the owner deleting the other half:
  // `"의뢰 공정이라 칩 크기는 슬롯이 정합니다. 슬롯이 요구하는 크기에 맞춰 잘라
  // 오세요." -> 문구 삭제`. So a commissioned prep step says whose the size is
  // only while no slot has decided it, and says nothing once one has.
  betaFlowChipSizeSlotUnknown: {
    ko: "의뢰 공정이라 칩 크기는 슬롯이 정합니다. 아직 슬롯을 잡지 않아 정해진 크기가 없습니다.",
    en: "This is commissioned work, so the slot sets the chip size. No slot is booked yet, so no size is decided.",
  },
  // THREE FOR THE OTHER BOX THE FACILITY DECIDES, worded the same way on
  // purpose: `빔 전류는 슬롯으로 인해 고정되는 파라미터이므로 슬롯에 예약되어야
  // 선택되는 값(수정불가)이 되어야 하고`. One reader learns one idiom for `this
  // number is not yours to type, and here is who decided it`. The booked half is
  // here and the chip size's is not, because the owner asked for that one
  // sentence gone and said nothing about this box. The third is for a box that
  // still holds a stored figure while no slot has decided, whose figure and
  // whose time would otherwise read as settled. exposure-current.ts picks.
  betaFlowBeamCurrentFromSlot: {
    ko: "의뢰 공정이라 빔 전류는 슬롯이 정합니다. 예약한 슬롯이 내는 전류입니다.",
    en: "This is commissioned work, so the slot sets the beam current. This is what the booked slot runs at.",
  },
  betaFlowBeamCurrentSlotUnknown: {
    ko: "의뢰 공정이라 빔 전류는 슬롯이 정합니다. 아직 슬롯을 잡지 않아 정해진 전류가 없습니다.",
    en: "This is commissioned work, so the slot sets the beam current. No slot is booked yet, so no current is decided.",
  },
  betaFlowBeamCurrentPlanned: {
    ko: "의뢰 공정이라 빔 전류는 슬롯이 정합니다. 아직 슬롯을 잡지 않아 아래 전류는 저장된 계획값이고, 시간은 그 값으로 계산한 예상입니다.",
    en: "This is commissioned work, so the slot sets the beam current. No slot is booked yet, so the current below is the stored plan and the time is an estimate from it.",
  },
  betaFlowFieldCleaningDurationMin: { ko: "세정 시간 (분)", en: "Cleaning time (min)" },
  betaFlowFieldSoftBakeS: { ko: "소프트 베이크 시간 (s)", en: "Soft bake time (s)" },
  /* The photolitho step's bake, which is the one the owner corrected: 소프트
     베이크가 아니라 Post Exposure Bake야. Three keys where there was one, because
     the question comes before the figures: PEB 여부를 먼저 선택하고, 예를
     선택하면 온도와 시간을 설정할 수 있도록 하는걸로.

     THE ABBREVIATION IS SPELLED OUT ONCE AND ONLY ON THE QUESTION. PEB is what
     the owner calls it and what a resist datasheet calls it, so the two figure
     boxes carry the three letters in both languages and read the way 하드 베이크
     (°C) and 하드 베이크 시간 (s) read. The question is where a reader who does
     not know the letters meets them, so that one box expands them. Doing it on
     all three would put `Post-exposure bake temperature (°C)` on a box sized
     for `하드 베이크 (°C)`.

     AND THE EXPANSION CARRIES NO BRACKET, which the sweep in flow-fields.test.ts
     caught rather than a reader. `Post-exposure bake (PEB)` ends in a
     parenthesis, and `labelled` reads the parenthesis at the end of a label as a
     unit and moves it behind the value, so the described line would have read
     `Post-exposure bake Yes PEB`. The English box names the operation and the
     Korean asks 여부; neither can be mistaken for an answer, which is the one
     thing 리프트오프 여부's own English had to work around.

     THE ANSWERS CARRY NO NOUN, which is where this parts from 리프트오프 여부.
     That box's answers are 리프트오프 and 단순증착 because they are two
     different operations with names of their own. This one asks whether one
     operation happened, so the answers are 함 and 안 함, and the described line
     reads `PEB 여부: 함` rather than saying PEB twice. */
  betaFlowFieldPeb: { ko: "PEB 여부", en: "Post-exposure bake" },
  betaFlowPebYes: { ko: "함", en: "Yes" },
  betaFlowPebNo: { ko: "안 함", en: "No" },
  betaFlowFieldPebC: { ko: "PEB (°C)", en: "PEB (°C)" },
  betaFlowFieldPebS: { ko: "PEB 시간 (s)", en: "PEB time (s)" },
  // RENAMED FROM 증착 방식, WHICH IS NOW THE QUESTION BELOW IT. The owner uses
  // both phrases and they are two questions: 맨 처음부터 물어봐야 하는 것은
  // 리프트오프 여부, and separately 증착 레시피 단에서 증착 방식을 지정해야 함.
  // 전자빔 증착/스퍼터 중 고르게 함. A liftoff can be sputtered and an
  // evaporation can be blanket, so one word for both would have put 증착 방식
  // on two boxes of one pane offering different answers.
  // `Liftoff or plain` AND NOT `Liftoff`, which the reference page's own line
  // decided: it prints a label and then the answer, and a box named `Liftoff`
  // holding `Liftoff` reads as the page saying it twice. The Korean 여부 does
  // that work in one word and English has none.
  betaFlowFieldDepositionKind: { ko: "리프트오프 여부", en: "Liftoff or plain" },
  betaFlowDepositionLiftoff: { ko: "리프트오프", en: "Liftoff" },
  betaFlowDepositionPlain: { ko: "단순증착", en: "Plain deposition" },
  // Which machine ran it, on the recipe and on the step that copied it. One key
  // for both, because the recipe's field and the step's parameter are the same
  // question under the same name, which is what lets one reader answer both.
  betaFlowFieldDepositionMethod: { ko: "증착 방식", en: "Deposition method" },
  // ONE ANSWER COVERING TWO MACHINES, WHICH IS WHY THE KEY IS NOT NAMED AFTER
  // EITHER. The owner's own call: `thermal evaporator의 경우는 사실 e-beam이랑
  // 크게 다를 게 없어서 말야. 그냥 e-beam에 통합해서 관리하면 어떨까 싶은데.`
  // Both machines boil a crucible and the operator sets a rate, so one label
  // reads for both and the stored token stays `ebeam`.
  // step-registry.ts's DEPOSITION_METHODS says what that costs.
  //
  // THE PARENTHESIS IS LOAD-BEARING. Without the two machines named, a reader
  // who ran a thermal evaporation finds 증발 증착 beside 스퍼터 and has no way
  // to know their run belongs under the first.
  betaFlowDepositionEvaporation: {
    ko: "증발 증착 (전자빔·열)",
    en: "Evaporation (e-beam or thermal)",
  },
  betaFlowDepositionSputter: { ko: "스퍼터", en: "Sputter" },
  // THE METAL LAYER CARD'S OWN EIGHT KEYS STOOD HERE AND ARE GONE WITH IT. The
  // deposition is a sequence of stages now and the shared card names them, so
  // 올리는 금속, 한 번에 올리는 금속, 층, and the add, remove, thickness and
  // refusal lines beside them all read off betaFlowFieldDepositionStages and
  // the betaRecipe* run above.
  betaFlowDicingRequestHeading: { ko: "다이싱 의뢰서", en: "Dicing request" },
  betaFlowDicingRequestNote: {
    ko: "4 MiB까지, 다시 올리면 먼저 올린 것을 대신합니다.",
    en: "Up to 4 MiB. Uploading again replaces what is there.",
  },
  betaFlowDicingRequestUpload: { ko: "의뢰서 올리기", en: "Upload the request" },
  betaFlowDicingRequestUploading: { ko: "올리는 중...", en: "Uploading..." },
  betaFlowDicingRequestReplace: { ko: "다른 파일로 바꾸기", en: "Replace it" },
  // D25, taking the sheet off again. The warning says what is lost and what it
  // costs to undo, because that is the whole of why no phrase is typed here:
  // re-attaching is one upload, and a question that is cheap to answer wrongly
  // is a question a second press may settle.
  betaFlowDicingRequestRemoveWarning: {
    ko: "올린 의뢰서를 지웁니다. 스텝은 그대로 남고, 필요하면 다시 올리면 됩니다.",
    en: "This removes the uploaded request document. The step stays, and you can upload another.",
  },
  betaFlowDicingRequestRemoveConfirm: { ko: "의뢰서 지우기", en: "Remove the document" },
  betaFlowDicingRequestRemoving: { ko: "지우는 중", en: "Removing" },
  betaFlowDicingRequestOpen: { ko: "받아 보기", en: "Download it" },
  betaFlowDicingRequestNone: { ko: "아직 올린 의뢰서가 없습니다.", en: "No request has been uploaded yet." },
  betaFlowDicingRequestPick: { ko: "PDF 선택", en: "Choose a PDF" },
  betaErrStepFileTooLarge: {
    ko: "PDF가 너무 큽니다. 4 MiB까지 올릴 수 있습니다.",
    en: "That PDF is too large. Up to 4 MiB.",
  },
  betaErrStepFileUnreadable: {
    ko: "PDF를 읽을 수 없습니다. 확장자가 .pdf이고 내용도 PDF인 파일만 올릴 수 있습니다.",
    en: "That file could not be read as a PDF. The name has to end in .pdf and the bytes have to be a PDF.",
  },
  betaErrStepFileWrongStep: {
    ko: "의뢰서는 칩 다이싱 스텝에만 올릴 수 있습니다.",
    en: "A request document belongs to a chip dicing step and to nothing else.",
  },

  // The one bar, and the theme control in it. Appended as one block so a
  // parallel unit's keys merge beside these rather than through them.
  //
  // Two keys for one button, because a toggle has to say which state it is in
  // and the page it is on decides that. `<subject> · <action>` is the spelling
  // every other icon control on this surface uses, with the state as the
  // subject: app/(beta)/glyphs.tsx says why.
  betaThemeOnLight: { ko: "밝은 화면 · 어둡게", en: "Light theme · Switch to dark" },
  betaThemeOnDark: { ko: "어두운 화면 · 밝게", en: "Dark theme · Switch to light" },

  // The layout shelf. Appended as one block so a parallel unit's keys merge
  // beside these rather than through them.
  //
  // Five keys and one deletion. 올리기 stays as the word above it, because the
  // button carrying it is gone and the gesture is not: the plus's name is
  // 레이아웃 · 올리기 and picking a file is what performs it. What went is
  // GDS 파일 and .gds, .gds2, .oas 파일, which the owner asked for by name.
  //
  // The subject is the thing on the shelf rather than the page's own heading,
  // so the arrows read 레이아웃 · 이전 instead of repeating 내 as if the
  // ownership were the news. app/(beta)/glyphs.tsx owns the spelling.
  betaLayoutsSubject: { ko: "레이아웃", en: "Layout" },
  betaLayoutsShelfBack: { ko: "이전", en: "Previous" },
  betaLayoutsShelfForward: { ko: "다음", en: "Next" },

  // Two keys for one button, the way the theme control takes two: a toggle has
  // to say which state it is in, and the state is the subject.
  betaLayoutsViewOnCards: { ko: "카드형 보기 · 목록으로", en: "Card view · Switch to the list" },
  betaLayoutsViewOnList: { ko: "목록 보기 · 카드형으로", en: "List view · Switch to cards" },
  // The spine as a frontier, and the facts a listing row now carries. Appended
  // as one block so a parallel unit's keys land beside these rather than
  // through them.
  //
  // Three press strings and not one pair, because on a linear flow a press does
  // three different things depending on where it lands: fill up to here, take
  // this one back, take back everything after this one. Two of them differ by
  // the one syllable 후, which drives fine because every match in this harness
  // is exact; what the syllable has to carry is the difference to somebody
  // hearing it read out.
  betaChipsFillThrough: { ko: "여기까지 완료", en: "Mark done through here" },
  betaChipsClearStep: { ko: "이 스텝 완료 취소", en: "Clear this step" },
  betaChipsClearAfter: { ko: "이후 스텝 완료 취소", en: "Clear the steps after this" },
  betaChipsLayoutGone: { ko: "삭제됨", en: "deleted" },

  // Unit R8, the process-slot month. One contiguous block, appended, so the two
  // other units editing this file tonight conflict with none of it.
  //
  // Four keys and no fifth. The bar that opens a slot keeps `betaSlotsOpenHeading`
  // and the can that closes one keeps `betaSlotsClose`, because those are the
  // same two actions the page already had and the glyph's accessible name is
  // where their words went. The month's own name and the seven weekday names
  // are not here either: lib/beta/slot-calendar.ts takes them from Intl, and
  // says why sixteen entries in this file is the wrong answer for them.
  betaSlotsMonthPrev: { ko: "이전 달", en: "Previous month" },
  betaSlotsMonthNext: { ko: "다음 달", en: "Next month" },
  // On a day's own cell, after its date, and again as the panel's notice. One
  // string for both, so a reader who pressed an empty day is not told the same
  // nothing in two different wordings.
  betaSlotsDayNone: { ko: "열린 공정 슬롯 없음", en: "No open process slot" },
  betaSlotsBackToMonth: { ko: "달력으로", en: "Back to the month" },
  // The can and the confirm it opens must not answer to one name. They did:
  // both were `<슬롯> · 공정 슬롯 닫기`, so a driver matching on the name took
  // the can twice, which arms the question and then disarms it, and a close
  // driven through the page closed nothing. `betaDeleteConfirm` is the same
  // split one word further along on a chip's row.
  betaSlotsCloseConfirm: { ko: "닫기 확인", en: "Confirm close" },

  // Unit 66, the layout card. One contiguous block, appended, so a parallel unit
  // editing this file merges beside it rather than through it.
  //
  // Three keys and no fourth. The can keeps `betaLayoutsDelete` and the confirm
  // it now opens takes `betaDeleteConfirm`, which is the split a chip's row and
  // a slot's close question already make; neither needed a key of this unit's.
  //
  // The count is not in either of these strings, because `translate` takes no
  // values and the page composes it the way `betaLayoutsSize` is composed with
  // its own figure: a label, then what it is the label for.
  betaLayoutsUsedBy: { ko: "사용 중인 공정", en: "Flows using it" },
  betaLayoutsUsedByNone: { ko: "사용 중인 공정 없음", en: "No flow uses it" },
  // What the layout costs rather than what the chips lose. The card says above
  // this how many flows name the layout, so a warning that repeated the count
  // would be the same fact in two wordings; what it cannot say anywhere else is
  // that the bytes do not come back.
  betaLayoutsDeleteWarning: {
    ko: "지운 레이아웃과 올린 파일은 되돌릴 수 없습니다.",
    en: "A deleted layout and its uploaded file cannot be brought back.",
  },

  // Unit 82, the three equipment notices and the layout design rules inside
  // them. One contiguous block, appended, so a parallel unit editing this file
  // merges beside it rather than through it.
  //
  // THE FIFTEEN NOTICES THEMSELVES ARE NOT HERE ANY MORE. Unit 87 moved them
  // into notice_lines, because they are the lab's own procedure and a deploy per
  // sentence was the wrong price: 0028 seeded them off these keys byte for byte
  // and then they were deleted. What is left is the page's own chrome and the
  // four headings. There are three equipment sections because the lab has three
  // machines, so a heading an admin could rename or add is the freedom the owner
  // said not to give.
  betaSlotNoticesHeading: { ko: "의뢰 시 유의사항", en: "Before you commission" },
  betaSlotNoticesBack: { ko: "공정 슬롯", en: "Process slots" },
  betaSlotNoticesBackAria: { ko: "공정 슬롯으로 돌아가기", en: "Back to the process slots" },

  betaSlotNoticeEbeamHeading: {
    ko: "전자빔리소그래피 의뢰 유의사항",
    en: "Before commissioning e-beam lithography",
  },

  betaSlotNoticeOxideHeading: {
    ko: "Oxide 증착 의뢰 유의사항",
    en: "Before commissioning oxide deposition",
  },

  betaSlotNoticeDicingHeading: {
    ko: "칩 다이싱 의뢰 유의사항",
    en: "Before commissioning chip dicing",
  },

  betaLayoutRulesHeading: { ko: "레이아웃 디자인 규약", en: "Layout design rules" },
  // The one figure on that page that is not a sentence of his, and the only one
  // read out of code. `kanc_ebeam_v1` is where the pitch is decided, so the
  // page says the number that slot requirement set holds rather than carrying
  // a second copy of it. Composed as a label then its value, the way
  // `betaLayoutsSize` is, because `translate` takes no values.
  //
  // THE PITCH AND NEVER A COUNT OF BLOCKS. A count has to divide by
  // `patternSquareMm: 15`, and the area the owner states above is 16 mm across,
  // so any count derived that way contradicts the rule directly over it. The
  // pitch is the half of that set which base.gds agrees with.
  //
  // ITS UNIT IS IN HERE NOW, which D84 is the measurement of. The page used to
  // print `{label} {pitch} mm` with that `mm` written into the component, so
  // the one string on this page that never went through the dictionary was the
  // one that said what the number meant, and the two languages' lines were
  // byte-identical at the tail. A unit belongs in its label's own entry on this
  // surface, and `labelled` in flow-fields.ts is what moves it back behind the
  // figure, so this line gets the same grammar as every facts line.
  betaLayoutRulesFieldPitch: { ko: "필드 블록 한 변 (mm)", en: "Field block pitch (mm)" },
  // WHAT THE OWNER'S OWN COORDINATES ARE IN, SAID BESIDE HIS SENTENCES AND NOT
  // INSIDE THEM. D83: 규약 4 states the field-block area as
  // `(-7500, -7500) ~ (7500, 7500)` with no unit, between a rule that says
  // `22mm` and one that says `1 mm`. Those rules are his own text and live in
  // notice_lines, where the process manager edits them; nothing in code may
  // rewrite a character of them. So the unit is a caption on the list.
  //
  // µm is measured and not assumed: ±7500 is 15 mm across, which is
  // `kanc_ebeam_v1`'s own `patternSquareMm: 15`, inside the 22 mm chip rule 1
  // fixes.
  //
  // AND THE OWNER CONFIRMED µm DIRECTLY ON 2026-11-23, so the caption rests on
  // his word and the arithmetic above is now an independent check of it rather
  // than its only support. The derivation is kept because it is how the figure
  // was arrived at, and because a derivation can be wrong about which of two
  // readings he meant.
  betaLayoutRulesUnits: {
    ko: "좌표와 길이는 줄에 단위가 적혀 있지 않으면 µm입니다.",
    en: "Coordinates and lengths are in µm wherever a line names no unit.",
  },
  // A document nobody has placed on the server yet was betaLayoutRulesBaseGdsAbsent
  // here, with base.gds spelled inside its own text. Unit 125 made it
  // betaNoticeDocumentAbsent, which the page prints behind the document's own
  // name, so one sentence covers all three.

  // Unit 24, the 담당자 per machine. One contiguous block, appended, so a
  // parallel unit editing this file merges beside it rather than through it.
  //
  // `담당자` and `연 사람` are two different people and the card shows both, so
  // the two labels are deliberately not near-synonyms. The opener is a fact
  // about the past, which `연 사람` already says; this is who to write to, and
  // the address beside it is the half that makes the pair tell itself apart.
  betaSlotsOwner: { ko: "담당자", en: "In charge" },
  betaSlotsOwnerNone: { ko: "아직 지정되지 않았습니다", en: "Nobody named yet" },
  // Shown instead of the address, never beside it. A retired account keeps the
  // name on the slot it ran, and its address stops being a way to reach anyone.
  betaSlotsOwnerRetired: { ko: "퇴직한 구성원", en: "Past member" },

  // The same two words as the card's label above, because they are the same
  // field. English had `In charge` on the card and `Person in charge` on the
  // form, 330px apart in one viewport, where Korean had 담당자 twice.
  betaSlotsFieldOwner: { ko: "담당자", en: "In charge" },
  betaSlotsOwnerNobody: { ko: "담당자 없음", en: "Nobody" },
  // The two halves of the pick list. Oxide deposition and dicing hold one
  // person each, so somebody covering for an absent 담당자 comes from the
  // second group, and an operator picking from it has to be able to see that
  // is what they are doing.
  betaSlotsOwnerGroupThis: { ko: "이 장비 담당자", en: "Named for this equipment" },
  betaSlotsOwnerGroupOther: { ko: "다른 장비 담당자", en: "Named for other equipment" },
  // The third group, for the person this slot already names whom the lab has
  // since named for nothing. Two ways in and both are true of this label: the
  // admin took their machine off them, or they retired. Saying they hold other
  // equipment would be false about both.
  betaSlotsOwnerGroupNamedHere: { ko: "이 슬롯에 지정된 사람", en: "Already named on this slot" },

  betaAdminEquipmentLabel: { ko: "장비 담당", en: "Equipment" },
  betaAdminEquipmentOwnerName: { ko: "담당 지정", en: "Assign owner" },
  betaAdminEquipmentOwnerClear: { ko: "담당 해제", en: "Clear owner" },

  // D126. What a machine somebody else already holds says instead of offering a
  // press that could only answer 409, so the admin reads who to un-name first
  // rather than hunting seven rows of facts for it.
  //
  // A FACT AND NOT A LABEL ON A DEAD CONTROL. equipment-designation.ts says why
  // the third arm is not a button at all.
  //
  // D188: THE NAME COMES AFTER THIS WORD AND NOT BEFORE IT. As a trailing
  // predicate it read `CVD, 다이싱 · 장비담당 담당 중`, which puts 담당 twice in
  // one phrase with nothing saying which of the two is a person, and the row's
  // own facts line already spends 장비 담당 as a label. A holder whose display
  // name ends in 담당 is a coincidence of one account; a phrase that cannot say
  // which half is the name is not.
  //
  // Leading, it is the `labelled` grammar the rest of this surface writes a
  // fact in: the label, then the value. `담당자 장비담당` names the role and
  // then the person, in that order, and no reading of it puts the person
  // first. AccountRow.tsx carries the join.
  betaAdminEquipmentOwnerHeld: { ko: "담당자", en: "Owner" },
  betaErrEquipmentOwnerTaken: {
    ko: "이 장비에는 이미 담당자가 있습니다. 기존 담당자를 먼저 해제하세요.",
    en: "This equipment already has somebody in charge. Clear them first.",
  },

  // Unit 25. The lab's standing runs, one label each. These are what a card
  // names instead of the step type, and for the two oxide runs they are the
  // only thing on the surface that tells LP from PE: both place a `cvd` slot,
  // because the lab names one 담당자 for oxide deposition.
  //
  // The process names are kept in Latin script in both languages because that
  // is what the lab calls them. `LP Oxide` is not translated into Korean on the
  // bench and would not be recognised if it were.
  // D248. The English carried a comma, `LP oxide, 500 nm`, and both places this
  // label lands join it to other facts without one. The spine composes
  // `[날짜] [이름] 슬롯 예약됨` (`step-commission.ts`'s `slotNote`), which gave
  // `2026-12-18 LP oxide, 500 nm slot booked`, a sentence whose comma falls in
  // the middle and splits it into two clauses. The slot picker joins on the
  // middle dot, which gave `LP oxide, 500 nm · 2026-12-04 · CVD owner`: four
  // fragments on two separators, with nothing saying which two belong together.
  // The Korean was clean through both. A thickness is one fact, so it is spelled
  // as one.
  betaSlotsTimetableCvdOxideLp: { ko: "LP Oxide 500nm 증착", en: "LP oxide 500 nm" },
  betaSlotsTimetableCvdOxidePe: { ko: "PE Oxide 증착", en: "PE oxide" },
  betaSlotsTimetableChipDicing: { ko: "칩 다이싱", en: "Chip dicing" },

  // The same two runs at the width a calendar cell has. A day cell gives a mark
  // about a dozen characters, and the full names above do not fit; the month was
  // printing the step type instead, so the placed LP run and the placed PE run
  // both read `CVD` on the one screen a designer looks at first. The other two
  // runs mark as their step type, because the lab has one of each.
  betaSlotsTimetableMarkOxideLp: { ko: "LP Oxide", en: "LP oxide" },
  betaSlotsTimetableMarkOxidePe: { ko: "PE Oxide", en: "PE oxide" },

  // Where 연 사람 goes on a placed slot. Nobody opened it, and a blank cell
  // there would read as a card that lost its data rather than as a slot that
  // never had an opener.
  //
  // D92. THE VALUE IS UNCHANGED AND THE LABEL OVER IT IS NEW. This used to sit
  // under 연 사람, which made a settled fact and an absence two values of one
  // person-shaped question; slot-people.ts says why a timetable is not an
  // answer to that question. The words a reader sees are the same words, now
  // under 출처, among the slot's own facts.
  betaSlotsOpenedByTimetable: {
    ko: "정기 일정에 따라 자동 배치",
    en: "Placed by the standing schedule",
  },
  betaSlotsOpenedByHand: {
    ko: "담당자가 직접 열었음",
    en: "Opened by hand",
  },
  betaSlotsSource: { ko: "출처", en: "Source" },

  // The role word in front of a requester's name, which is the whole of D113's
  // and D111's first half: a holding line was four fragments on a middle dot
  // and nothing said where the chip's name ended and the person's began. One
  // word introduces the person, so the boundary is stated rather than guessed.
  //
  // `의뢰자` AND NOT `의뢰`, WHICH IS WHAT IT SHIPPED AS FOR A ROUND. The short
  // form avoided repeating the 이 슬롯에 들어온 의뢰 heading above the list and
  // cost two things that matter more, both found independently by a second
  // reader and by the capture. `의뢰 설계자` parses as one compound noun, a
  // commissioning designer, rather than as a label and a name; and the word
  // collides with any chip whose own title ends in 의뢰, which the seeded scene
  // produces as `칩 1 의뢰 · 의뢰 설계자`. The English `by` has neither problem
  // and stays.
  betaSlotsHoldingBy: { ko: "의뢰자", en: "by" },

  // `이빔의 경우 ... 로딩 횟수는 공정 관리자가 슬롯을 열 때 설정 가능하게.`
  // Bare number, no counter word, so the pair reads the same in both languages
  // and neither needs a plural rule for a figure that is usually one.
  betaSlotsLoadingCount: { ko: "로딩 횟수", en: "Loadings" },
  betaSlotsFieldLoadingCount: { ko: "로딩 횟수", en: "Loadings" },
  betaSlotsFieldLoadingCountHint: {
    ko: "비워 두면 아직 정하지 않은 것으로 남습니다.",
    en: "Leave it empty and it stays undecided.",
  },
  // Which kind of exposure one e-beam step is. The owner's own two words, and
  // the only two answers lib/beta/exposure-alignment.ts has.
  betaFlowExposureAligned: { ko: "정렬 노광", en: "Aligned exposure" },
  betaFlowExposurePlain: { ko: "일반 노광", en: "Plain exposure" },
  // The step's own box that asks it, and the slot picker's line that repeats
  // it, because the kind is what decides whether a loading has room.
  betaBookExposureKind: { ko: "노광 종류", en: "Exposure kind" },
  // An aligned step's mark centres, P, Q, R and S, each typed by hand.
  betaFlowFieldAlignMarks: { ko: "정렬 마크", en: "Alignment marks" },
  // The marks card's own heading, the owner's words. Not the field label above,
  // which the rail line prints through `labelled`, and that reads a closing
  // bracket as a unit and would put 레이아웃 상 좌표 after the figures.
  betaFlowAlignMarksHeading: {
    ko: "정렬 마크 좌표 (레이아웃 상 좌표)",
    en: "Alignment mark coordinates (layout coordinates)",
  },
  betaFlowFieldAlignMarksExtra: { ko: "R, S 마크 사용", en: "Use R and S marks" },

  // Unit 85, the seats one e-beam loading holds. Appended as one block so a
  // parallel unit's keys merge beside these rather than through them.
  //
  // IT NAMES THE ONE REMEDY A DESIGNER CAN TAKE, AND NOT THE OTHER ONE. Changing
  // a commission's exposure kind would also clear this refusal and no control on
  // this surface sends that command, so `일반 노광으로 바꾸세요` is advice they
  // cannot act on; the kind is a fact about the run they are asking for, and
  // 정렬 노광 is aligned because the pattern has to land on one already written.
  // Picking another window is the thing they can do, so the sentence says it.
  //
  // A second reader read the sentence without it and went looking for a seat
  // count on the slot cards, which none of them carries. The figures below this
  // sentence say which ceiling refused; they do not say where to go instead.
  betaBookBlockThicknessApart: {
    ko: "기판 두께가 다른 칩은 한 윈도우에 고정할 수 없어, 이 슬롯에는 이 칩이 들어갈 윈도우가 없습니다. 다른 슬롯을 골라 주세요.",
    en: "Chips of different substrate thickness cannot share a window, and this slot has no window left for this chip. Choose another one.",
  },
  betaBookBlockThicknessMissing: {
    ko: "기판 두께를 적지 않아 윈도우에 넣을 수 있는지 알 수 없습니다. 칩 준비 스텝에 적어 주세요.",
    en: "There is no telling which window takes this chip without its substrate thickness. Fill it in on the chip prep step.",
  },
  // The same refusal on a flow with no prep step before the exposure, where the
  // sentence above sent the reader to a step that is not there.
  betaBookBlockThicknessNoPrep: {
    ko: "노광 앞에 칩 준비 스텝이 없어 기판 두께를 알 수 없습니다.",
    en: "There is no chip prep step before the exposure, so the substrate thickness is unknown.",
  },
  // In place of a verdict, once a value it was read at has changed.
  betaBookValuesChanged: {
    ko: "슬롯을 확인한 뒤 값이 바뀌었습니다. 슬롯을 다시 고르면 바뀐 값으로 확인합니다.",
    en: "A value changed after the slot was checked. Pick the slot again to check it with the new value.",
  },
  // The last value typed is not on the row a booking is priced from. The step's
  // number and name follow on the next line.
  betaBookUnsavedHeld: {
    ko: "아래 스텝에 저장할 수 없는 값이 있어 슬롯을 확인하지 않았습니다. 빈칸이나 잘못된 값을 고친 뒤 슬롯을 다시 골라 주세요.",
    en: "The slot was not checked, because the step below holds a value that cannot be saved. Fix the empty or wrong value, then pick the slot again.",
  },
  betaBookUnsavedFailed: {
    ko: "아래 스텝의 값이 저장되지 않아 슬롯을 확인하지 않았습니다. 잠시 뒤 슬롯을 다시 고르면 저장부터 다시 합니다.",
    en: "The slot was not checked, because the step below did not save. Pick the slot again in a moment and the save is tried first.",
  },
  // Under the sentence above, in place of the button: a flow at its limit, and a
  // commission some step of which is marked done.
  betaBookFlowFull: {
    ko: "스텝 수가 한도에 차서 칩 준비 스텝을 더 넣을 수 없습니다. 필요 없는 스텝을 지우면 넣을 수 있습니다.",
    en: "This flow has as many steps as one can hold, so a chip prep step cannot be added. Delete a step you do not need to make room.",
  },
  betaBookPrepBehindDone: {
    ko: "이 의뢰 공정에 완료로 표시한 스텝이 있어, 그 앞에 칩 준비를 넣으면 진행도가 되돌아갑니다. 내 공정에서 이 의뢰 공정의 완료 표시를 먼저 풀어 주세요.",
    en: "A step of this commission is marked done, and adding a chip prep before it would set the flow back. Take that mark off in My process first.",
  },
  // The buttons under a refusal, one per place it can be put right. The one
  // that creates a step says so.
  betaBookFixOpenPrep: { ko: "칩 준비 스텝 열기", en: "Open the chip prep step" },
  betaBookFixAddPrep: { ko: "칩 준비 스텝 추가", en: "Add a chip prep step" },
  betaBookFixOpenExposure: { ko: "노광 스텝 열기", en: "Open the exposure step" },
  betaBookFixChooseLayout: { ko: "레이아웃 고르기", en: "Choose a layout" },
  betaBookThicknessThis: { ko: "이 칩", en: "This chip" },
  betaBookThicknessSeated: { ko: "이미 의뢰된 칩", en: "Chips already in" },
  betaBookBlockLoadingFull: {
    ko: "이 슬롯에는 이 의뢰가 들어갈 자리가 없습니다. 다른 슬롯을 골라 주세요.",
    en: "This slot has no seat left for this commission. Choose another one.",
  },
  betaBookSeats: { ko: "자리", en: "Seats" },
  betaBookSeatsTaken: { ko: "이미 찬 자리", en: "Seats taken" },
  // The same words as betaSlotsSeatsAll below, because it is the same ceiling
  // seen from the other screen. It read `로딩 전체` against that one's `전체
  // 자리` until a reader met both and had to work out they were one thing.
  betaBookSeatsAll: { ko: "전체 자리", en: "All seats" },

  // What a slot is holding, which is the first thing on this surface a 공정
  // 관리자 reads about other people's work. 의뢰 rather than 예약, because the
  // heading is about what came in rather than about what the designer did.
  betaSlotsHoldingsHeading: { ko: "이 슬롯에 들어온 의뢰", en: "What this slot is holding" },
  /* D231. The owner's own word for the press and for the page behind it: `상세
     정보 클릭하면 안쪽 페이지에 의뢰 공정 플로우들이 카드 형식으로 뜨고`. It is
     deliberately not a verb. One press leads to the commission list, the Job
     builder, the deferral and the pen, and no one of those could name it without
     being the only one a reader expected to find. */
  betaSlotsDetailLink: { ko: "상세 정보", en: "Details" },
  /* `이 슬롯 관리` STOOD HERE FOR ONE ROUND AND IS GONE WITH ITS TILE. It was
     written because the pen and the can are glyph cells with no text and, given
     a tile of their own at the foot of the page, nothing on screen said what
     either one did. `수정/삭제/다음 런 미루기 버튼은 ... 위쪽 제목 오른쪽에` put
     them against the slot's own name instead, so the heading they needed is the
     one the page already had and a second one would be a word about a toolbar
     rather than about a slot. */
  // NO `아직`, which it carried until a reader met it on a run that had just been
  // emptied by a deferral. `아직 ... 없습니다` says nothing has come in yet, which
  // is true of a new window and false of one whose work the lab has just moved
  // out, and those are the two states this box actually appears in.
  betaSlotsHoldingsNone: {
    ko: "들어온 의뢰가 없습니다.",
    en: "No commissions in it.",
  },
  betaSlotsSeatsAll: { ko: "전체 자리", en: "All seats" },
  // Said in words rather than as a 0 or an invented 1, because a window whose
  // operator left the box empty rations no seats at all. 0025 made that state
  // representable on purpose and this is the sentence it needs.
  betaSlotsSeatsUnlimited: {
    ko: "로딩 횟수를 정하지 않아 자리를 제한하지 않습니다.",
    en: "No loading count is set, so seats are not limited.",
  },

  // 미루기. `장비에 문제가 생겼을 경우, 슬롯에 의뢰한 공정들을 다음으로 미뤄야
  // 하는 경우가 발생할 수 있음.`
  betaSlotsDefer: { ko: "다음 런으로 미루기", en: "Postpone to the next run" },
  // IT SAYS WHAT THE GESTURE DOES TO OTHER PEOPLE'S WORK rather than asking for
  // a name typed back. Nothing is deleted and the move is reversible by
  // deferring the slot it landed in, so this is the close question's weight and
  // not the chip's: a box saying what will happen, and no confirmation phrase.
  //
  // ONE SENTENCE PER CHOICE IN THE SELECT ABOVE IT, because each does something
  // different: filling every later slot in turn, going to this run's own next
  // slot, going to the one picked, and nothing yet.
  //
  // The first names the order and the spill, because those are the two things an
  // operator cannot see from the card: which designer goes first and what
  // happens when the next slot fills. The order it says is the order the lab is
  // worked through, which is what `의뢰받은 시간순에 따라` asks for; it is
  // deliberately not a promise that an earlier asker ends up on an earlier day,
  // which first fit does not give.
  //
  // `자리나 시간이` RATHER THAN `자리가`. A window rations both and either one
  // can be what spills a commitment onto a later slot.
  betaSlotsDeferWarning: {
    ko: "의뢰받은 순서대로 뒤 슬롯에 넣고, 자리나 시간이 모자라면 다음 슬롯으로 넘어갑니다.",
    en: "Later slots fill in request order. If space or time runs short, the next slot is tried.",
  },
  // An oxide day rations nothing, so everything goes to the first one.
  betaSlotsDeferWarningRun: {
    ko: "고른 의뢰를 모두 같은 정기 run의 바로 다음 슬롯으로 옮깁니다.",
    en: "This moves all the chosen commitments to the next slot of the same standing run.",
  },
  betaSlotsDeferWarningOne: {
    ko: "고른 의뢰가 하나라도 이 슬롯에 들어가지 못하면 아무것도 옮기지 않습니다.",
    en: "If any chosen commitment does not fit in this slot, none will move.",
  },
  betaSlotsDeferWarningChoose: {
    ko: "이 슬롯이나 뒤 슬롯이 어느 장비로 진행되는지 확실하지 않아 차례로 넣지 않습니다. 옮길 슬롯을 고르세요.",
    en: "It is not certain which machine this slot or the later ones run on, so they are not filled in turn. Choose the slot to move to.",
  },
  betaSlotsDeferWarningAgain: { ko: "옮길 슬롯을 다시 고르세요.", en: "Choose the slot to move to again." },
  betaSlotsDeferReprices: {
    ko: "빔 전류나 레이아웃 규약이 다르면 예상 노광 시간을 다시 계산합니다.",
    en: "Exposure time is recalculated if beam current or layout rules differ.",
  },
  betaSlotsDeferTarget: { ko: "옮길 슬롯", en: "Slot to move to" },
  betaSlotsDeferTargetChoose: { ko: "슬롯을 고르세요", en: "Choose a slot" },
  betaSlotsDeferInTurn: { ko: "차례로 넣기", en: "Fill the slots in turn" },
  betaSlotsDeferOpenedByHand: { ko: "직접 연 슬롯", en: "Opened by hand" },
  // After a figure: `120 분 남음`, in the slot's name in that select.
  betaSlotsDeferMinutesLeft: { ko: "분 남음", en: "min left" },
  // Where a flow's minutes in the picked slot would stand: `7 분 → 계산할 수 없음`.
  betaSlotsDeferUnpriceable: { ko: "계산할 수 없음", en: "cannot be calculated" },
  betaSlotsDeferConfirm: { ko: "옮기기", en: "Move" },
  // The ellipsis every other in-flight label on this surface carries, from
  // `저장 중...` down.
  betaSlotsDeferring: { ko: "옮기는 중...", en: "Moving..." },
  betaSlotsDeferCancel: { ko: "미루기 취소", en: "Cancel the move" },
  // `뒤 슬롯` AND NOT `다음 런`, WHICH IS A SENTENCE THAT WAS FALSE. A deferral
  // spills, so what a commitment lands in is often not the next run at all, and
  // it may be a slot no run placed. It is the past tense that cannot be loose,
  // because a claim about what just happened is checkable.
  betaSlotsDeferredDone: { ko: "뒤 슬롯으로 옮겼습니다.", en: "Moved to later slots." },
  betaSlotsDeferredNone: { ko: "옮길 의뢰가 없었습니다.", en: "There was nothing to move." },
  // The two figures under that sentence, which D112 is the measurement of: it
  // said the same words for three commissions into one run and for three into
  // three, and both numbers were already on the wire. A label and its value,
  // the way every facts line on this surface is written, because the dictionary
  // holds no interpolation and splicing a figure into a sentence needs a
  // different splice per language.
  betaSlotsDeferredCommissions: { ko: "옮긴 의뢰", en: "Commissions moved" },
  betaSlotsDeferredRuns: { ko: "받은 슬롯", en: "Slots they went to" },
  // `옮기기 전 슬롯` AND NOT `옮겨진 런`, which parsed both ways: a reader took
  // it as the run that was moved rather than the run it came out of, and read
  // the pair backwards. It also says 슬롯 like the row directly above it, where
  // it said 런, so two adjacent rows no longer give one kind of thing two names.
  betaBookDeferredFrom: { ko: "옮기기 전 슬롯", en: "Moved from" },
  // NO CAUSE IN IT, deliberately. The operator pressed 미루기 and nothing
  // recorded why, so a sentence naming the equipment would be the page asserting
  // something nobody stored. What it does say is the part a designer has to be
  // told: their request is unchanged, and when the minutes above it are not.
  //
  // IT USED TO PROMISE THE MINUTES NEVER MOVE. A slot at another current or
  // under other layout rules prices them again, so the sentence says when.
  //
  // `예상 노광 시간` RATHER THAN `예약한 시간`, because the row two lines above
  // it on this same card is labelled that and holds the minutes. A day that
  // rations none has no such row, so its sentence does not mention one.
  betaBookDeferredNote: {
    ko: "공정 관리자가 이 예약을 뒤 슬롯으로 옮겼습니다. 의뢰 내용은 그대로입니다. 예상 노광 시간은 새 슬롯의 빔 전류나 레이아웃 규약이 다르면 그 슬롯에 맞춰 다시 계산되고, 같으면 그대로입니다.",
    en: "The process manager moved this booking to a later slot. The request itself is unchanged. The estimated exposure time is calculated again if the new slot has another beam current or other layout rules, and is unchanged if not.",
  },
  //
  // Nor does it say the day changed. A later slot of the same run may have been
  // moved onto the day this one was, and the two rows above say which days.
  betaBookDeferredNoteDay: {
    ko: "공정 관리자가 이 예약을 뒤 슬롯으로 옮겼습니다. 의뢰 내용은 그대로입니다.",
    en: "The process manager moved this booking to a later slot. The request itself is unchanged.",
  },
  // OPENING A SLOT IS THE REMEDY, and until 2026-12-28 it could not be: only a
  // run's own later slots took deferred work. Any later slot does now, whoever
  // opened it. The page says this before the press as well as after a refusal.
  betaErrDeferralNoNextRun: {
    ko: "뒤 날짜에 옮길 수 있는 슬롯이 없습니다. 같은 공정의 슬롯을 뒤 날짜에 직접 연 뒤에 다시 미루세요.",
    en: "There is no slot on a later day to move this to. Open a slot of the same process on a later day, then try again.",
  },
  // `의뢰받은 순서대로 ... 넣을 자리가 없습니다` AND NOT `자리가 없습니다`, which
  // claimed more than is true. The runs are filled in the order the lab was
  // asked, and that order can strand a commitment on a set another order would
  // have placed: measured, five commitments into two occurrences strand one when
  // the three plain bodies are asked for first and none when the two aligned
  // ones are. So the refusal names the order it tried, rather than telling an
  // operator there is no room when there may be room in some other arrangement.
  //
  // The second sentence is every way in, and each is said as what it is rather than
  // by its causes. A thickness can keep a chip out with seats to spare, whether it
  // differs from the ones in or nobody has said it; and a time that cannot be
  // calculated may want a dose, a layout or a layer to expose.
  betaErrDeferralNextRunFull: {
    ko: "고른 의뢰를 의뢰받은 순서대로 뒤 슬롯에 모두 넣을 수 없습니다. 자리나 시간이 모자라거나, 기판 두께 때문에 함께 넣을 수 없거나, 그 슬롯의 노광 시간을 계산할 수 없는 의뢰가 있습니다. 뒤 슬롯을 늘리거나 하나 더 연 뒤에 다시 미루세요.",
    en: "Taking them in the order they were requested, the slots ahead cannot hold everything chosen. Seats or minutes run out, a substrate thickness keeps one from going in with the others, or an exposure time cannot be calculated for the slot. Extend a later slot or open another one, then try again.",
  },
  betaErrDeferralTargetFull: {
    ko: "고른 의뢰를 이 슬롯에 모두 넣을 수 없어 아무것도 옮기지 않았습니다. 자리나 시간이 모자라거나, 기판 두께 때문에 함께 넣을 수 없거나, 이 슬롯의 노광 시간을 계산할 수 없는 의뢰가 있습니다. 의뢰를 덜 고르거나 다른 슬롯을 고르세요.",
    en: "This slot cannot hold everything chosen, so nothing was moved. Seats or minutes run out, a substrate thickness keeps one from going in with the others, or an exposure time cannot be calculated here. Choose fewer commitments or another slot.",
  },
  betaErrDeferralChooseSlot: {
    ko: "이 슬롯이나 뒤 슬롯이 어느 장비로 진행되는지 확실하지 않아 차례로 넣을 수 없습니다. 페이지를 새로 열고 옮길 슬롯을 고르세요.",
    en: "It is not certain which machine this slot or the later ones run on, so they cannot be filled in turn. Reopen the page and choose the slot to move to.",
  },
  // betaErrBookingChanged for a move, and it ends on the same thing to do.
  betaErrDeferralMinutesChanged: {
    ko: "고른 슬롯에서 잡힐 시간이 화면에 보여 준 것과 달라져 아무것도 옮기지 않았습니다. 슬롯을 다시 골라 시간을 확인해 주세요.",
    en: "Nothing was moved, because the time it takes in that slot is no longer the one shown. Pick the slot again to see the new time.",
  },
  betaErrDeferralTargetGone: {
    ko: "고른 슬롯으로는 이제 옮길 수 없어 아무것도 옮기지 않았습니다. 그 사이 닫혔거나 지났거나, 날짜나 공정이 바뀌었을 수 있습니다. 페이지를 새로 열고 다른 슬롯을 고르세요.",
    en: "The slot you chose can no longer take this work, so nothing was moved. It may have closed or passed, or its day or process may have changed. Reopen the page and choose another slot.",
  },

  // Unit 87, editing 의뢰 시 유의사항 on the site. One contiguous block,
  // appended, so a parallel unit editing this file merges beside it rather than
  // through it.
  //
  // 사이트에 맞는 형식의 작성폼을 생각해 보면 좋을듯? 너무 많은 자유도를 줄 필요는
  // 없어. The form offers a sentence in each language, which order it sits in,
  // and for the design rules one select naming what hangs off it. Nothing names
  // a section, nothing adds one, and nothing types the field pitch.
  betaNoticeAdminHeading: { ko: "의뢰 시 유의사항 관리", en: "Commissioning notices" },
  betaNoticeAdminIntro: {
    ko: "의뢰 시 유의사항 페이지에 그대로 나가는 문장들입니다. 저장하면 다음 방문부터 바로 반영됩니다.",
    en: "These are the sentences the commissioning notices page shows, word for word. A save reaches the next page load.",
  },
  // What the form cannot do, said once at the top rather than implied by the
  // absence of controls. The admin is the person who would otherwise go looking
  // for a way to add a fourth machine.
  betaNoticeAdminScope: {
    ko: "장비별 섹션과 제목은 고정입니다. 섹션을 추가하거나 이름을 바꾸려면 공정 종류부터 늘려야 합니다.",
    en: "The sections and their headings are fixed. Adding one or renaming it starts at the process step types, not here.",
  },
  betaNoticeMarkerHint: {
    ko: "**굵게** 처럼 별 두 개로 감싸면 그 부분만 굵게 나옵니다. 그 밖의 서식은 쓸 수 없습니다.",
    en: "Wrap a run in two stars, as in **like this**, to bold it. No other formatting is read.",
  },
  betaNoticeFieldKo: { ko: "한국어 문장", en: "Korean sentence" },
  betaNoticeFieldEn: { ko: "영어 문장", en: "English sentence" },
  betaNoticeFieldAttachment: { ko: "문장에 붙일 것", en: "Hangs off this line" },
  betaNoticeAttachmentNone: { ko: "없음", en: "Nothing" },
  betaNoticeAttachmentBaseGds: { ko: "base.gds 내려받기", en: "The base.gds download" },
  // Named as what it is rather than as a number, because the number itself is
  // the one thing the admin cannot type here.
  betaNoticeAttachmentFieldPitch: { ko: "필드 블록 한 변 (자동)", en: "The field block pitch (read from the slot rules)" },
  betaNoticeLineAdd: { ko: "문장 추가", en: "Add a sentence" },
  betaNoticeLineRemove: { ko: "문장 삭제", en: "Remove this sentence" },
  betaNoticeMoveUp: { ko: "위로", en: "Move up" },
  betaNoticeMoveDown: { ko: "아래로", en: "Move down" },
  betaNoticeEmpty: {
    ko: "문장이 없습니다. 비워 두면 유의사항 페이지에 이 섹션 자체가 나오지 않습니다.",
    en: "No sentences. Left empty, this section does not appear on the notices page at all.",
  },
  betaNoticeFull: {
    ko: "한 섹션에는 문장을 20개까지 넣을 수 있습니다.",
    en: "A section holds up to 20 sentences.",
  },
  betaNoticeSaving: { ko: "저장 중...", en: "Saving..." },
  betaNoticeSaved: { ko: "저장했습니다.", en: "Saved." },
  // The three the form refuses on its own terms, each naming what to do about
  // it. The route refuses all three as well; these exist so the admin reads the
  // remedy beside the box rather than after a round trip.
  betaNoticeBlank: {
    ko: "두 언어 모두 채워야 합니다. 한쪽만 쓰면 반대쪽 언어로 보는 사람에게는 빈 줄이 됩니다.",
    en: "Both languages have to be filled in. One of them alone is a blank line for everybody reading in the other.",
  },
  betaNoticeUnbalanced: {
    ko: "별 두 개가 짝이 맞지 않는 문장이 있습니다. 굵게 시작한 곳은 끝에서도 닫아야 합니다.",
    en: "A sentence has an odd number of stars. A bold run has to be closed where it ends.",
  },
  betaNoticeAttachmentTwice: {
    ko: "같은 것을 두 문장에 붙일 수 없습니다. 한 문장에서 없음으로 바꾸세요.",
    en: "One thing cannot hang off two sentences. Set one of them back to nothing.",
  },

  // Unit 88, the slot picker as a dialog. One contiguous block, appended, so a
  // parallel unit editing this file merges beside it rather than through it.
  betaBookPickDialogHeading: { ko: "슬롯 고르기", en: "Pick a slot" },
  // IT SAYS WHAT A PRESS DOES, because one gesture selects and expands: a reader
  // who does not know that reads six rows of two facts and concludes the dialog
  // is withholding the conditions the cards used to show.
  betaBookPickDialogIntro: {
    ko: "슬롯을 누르면 상세 조건이 아래로 펼쳐집니다. 확인을 누르면 그 슬롯으로 정해집니다.",
    en: "Pressing a slot opens its conditions below it. Confirm settles on that slot.",
  },
  betaBookPickDialogConfirm: { ko: "확인", en: "Confirm" },
  betaBookPickDialogCancel: { ko: "취소", en: "Cancel" },
  betaBookNoSlotChosenYet: { ko: "아직 슬롯을 고르지 않았습니다.", en: "No slot chosen yet." },
  // `남은 가용시간`, the owner's own phrase. It duplicates betaBookRemaining's
  // `남은 시간` on purpose; the split is a finding, not a fix.
  betaBookSlotChipSquare: { ko: "칩 크기", en: "Chip size" },
  betaBookSlotHoldsThisChip: {
    ko: "이 칩이 이미 의뢰한 슬롯입니다.",
    en: "This chip already has work in this slot.",
  },
  // `자리` AND NOT `시간` IN THE SECOND: the two ceilings are separate, and a
  // designer told the wrong one shortens an exposure that was never too long.
  betaBookIntakeNoTime: {
    ko: "남은 가용시간이 없어 더 받을 수 없습니다.",
    en: "No available time left, so this slot can take no more.",
  },
  betaBookIntakeNoWindow: {
    ko: "기판 두께가 다른 칩이 있어 들어갈 윈도우가 없습니다.",
    en: "No window left, because the chips already in have another substrate thickness.",
  },
  betaBookIntakeNoSeat: {
    ko: "이 조건으로 들어갈 자리가 남지 않았습니다.",
    en: "No seat left that takes this kind of exposure.",
  },

  // Unit 89, editing 의뢰 시 유의사항 at the page that shows it. One contiguous
  // block, appended, so a parallel unit's keys merge beside these rather than
  // through them. 유의사항 관리 left the bar, so betaNoticeAdminNav went with it.
  betaNoticeEditOpen: { ko: "내용 수정", en: "Edit the content" },
  betaNoticeEditClose: { ko: "읽기 화면", en: "The read view" },
  // The section names follow this, composed at the call site: the dictionary has
  // no interpolation and a list of headings is not a sentence to translate.
  betaNoticeUnsaved: { ko: "저장하지 않은 변경", en: "Unsaved changes" },

  betaHeldBack: { ko: "공정 슬롯", en: "Process slots" },
  // `수정할 수 없습니다` and not `읽기 전용`. 플로우 수정은 불가 is a sentence
  // about what the reader may do, and 읽기 전용 is a label on the page; a
  // manager who has just been given somebody else's recipe is asking the first
  // question. The second clause says whose it is to change, because the answer
  // `nobody here` would leave them wondering who to ask.
  betaHeldReadOnly: {
    ko: "의뢰받은 공정 내용입니다. 이 페이지에서는 수정할 수 없고, 변경은 의뢰자만 할 수 있습니다.",
    en: "This is the process as it was commissioned. Nothing here can be changed; only the requester can change it.",
  },
  betaHeldRequester: { ko: "의뢰자", en: "Requested by" },
  betaHeldSlot: { ko: "공정 슬롯", en: "Slot" },
  // The words the booking's own card uses for this figure, which is the whole
  // of why this entry exists rather than the page inventing its own. It said
  // `확보한 시간` for as long as that card did.
  //
  // IT HAD TO FOLLOW THAT CARD RATHER THAN BEING LEFT. BookingWarningBox is
  // shared by both pages and prints the figure under betaBookEstimate, so this
  // page's own facts row would have said 확보한 시간 directly above a warning
  // box saying 예상 노광 시간 about the same minutes.
  betaHeldReserved: { ko: "예상 노광 시간", en: "Estimated exposure" },
  // Unit 102
  //
  // The operator's half of the layout-rule warning, which says what the broken
  // rule costs the reader of this page rather than restating the rule.
  //
  // `위의`, because the figure it is about is the 예상 노광 시간 row immediately
  // above this box. It is the one consequence the operator cannot see from the
  // rules themselves: the minutes the window gave up were computed over the
  // measured area of a pattern that may not fit a write field, so for an
  // oversize layout the estimate prices a job somebody has to stitch.
  betaHeldRulesUnmetReserved: {
    ko: "위의 예상 노광 시간은 이 위반을 그대로 두고 계산한 값입니다.",
    en: "The estimated exposure above was computed with that violation left in.",
  },
  betaHeldExposureKind: { ko: "노광 종류", en: "Exposure" },
  betaHeldLayoutHeading: { ko: "레이아웃", en: "Layout" },
  // A commissioned e-beam body always has one, so this sentence is for the CVD
  // and dicing requests that reach this page. It says the chip has no pattern
  // rather than that the download failed, because those read identically on an
  // empty section and only one of them is true.
  betaHeldLayoutNone: {
    ko: "이 공정에 연결된 레이아웃이 없습니다.",
    en: "No layout is attached to this process.",
  },
  // 미루기, NAMED FOR THIS BOOKING. The page is about one commitment and its
  // press moves that one alone; choosing among the slot's others is the slot
  // page's popup.
  betaHeldDeferHeading: { ko: "이 의뢰 미루기", en: "Postponing this commitment" },
  // The scope as a sentence, because it used to be the opposite: the press here
  // moved everything the slot held, and an operator who learned that reading
  // must not carry it over.
  betaHeldDeferScope: {
    ko: "이 의뢰만 뒤 슬롯으로 옮깁니다. 같은 슬롯의 다른 의뢰는 그대로 둡니다.",
    en: "Only this commitment moves to a later slot. The slot's other commitments stay where they are.",
  },
  betaHeldFlowHeading: { ko: "공정 플로우 전체", en: "The whole process flow" },
  betaHeldCommitted: { ko: "이 슬롯에서 진행", en: "run in this slot" },
  betaHeldStepBlank: {
    ko: "의뢰자가 아직 이 스텝의 조건을 적지 않았습니다.",
    en: "The requester has not written this step's conditions yet.",
  },
  // The heading of the run of box names under it. The operator reading the
  // holding page cannot open a step, so a count alone would leave them with
  // nothing to ask the requester for.
  //
  // SAID ON TWO SURFACES OFF THIS ONE KEY, which is D323 and which is why it
  // keeps a `betaHeld` name it has outgrown. The flow editor's detail pane names
  // the same boxes, off the same judge, through `owedSays`. A second key holding
  // the same sentence is how the manager on the phone and the designer at the
  // screen come to be reading two different words for one thing.
  //
  // `아직` because nothing here has been refused. The booking stands, the slot
  // is held, and what this line reports is a request that is not finished being
  // written.
  //
  // THE PREFIX MOVED FROM `betaHeld` TO `betaFlow` AT D342 AND THE STRING DID
  // NOT. It was named for the holding page because that page was the only one
  // saying it. D323 put the same sentence on the flow editor's detail pane, and
  // a key prefixed for one of two surfaces reads as if the other one were
  // borrowing it. Nothing about the sentence belongs to either page: it is the
  // flow's own unfinished boxes, named wherever somebody is looking at them.
  //
  // `Lead` BECAUSE `betaFlowOwedBoxes` WAS ALREADY TAKEN, AND BY ITS PAIR. That
  // key is the rail badge's own short label, `칸 미입력`, which goes after a
  // figure. This one is the lead of the list that names which boxes those are.
  // The collision is the two keys asking to be read together: one counts and the
  // other names, both off `owedBoxesOf`, and a reader who finds one finds the
  // other beside it.
  betaFlowOwedBoxesLead: { ko: "아직 비어 있는 칸", en: "Boxes still empty" },

  // Unit 93
  //
  // The tail of `[날짜] [슬롯이름] 슬롯 예약됨`, which is the owner's own shape.
  // The dictionary holds no interpolation, so the date and the slot's name are
  // composed onto this at the call site, exactly as betaLayoutRulesFieldPitch's
  // caller composes a number onto a label.
  //
  // `예약됨` AND NOT `예약함`. The designer did ask for the window, and what the
  // spine is telling them is the state the step is in rather than the act they
  // performed: the sentence has to read the same on the step they booked last
  // month and the one they booked a minute ago.
  // D247. The third reading of the slot axis, two words beside the booked one's
  // two.
  //
  // `슬롯 닫힘` AND NOT A SENTENCE, which is what u195 asked for and why. The
  // tail sits inside one fact, after the day and the machine, and the fact is
  // bound with NBSP so a reader cannot read one fact as two. A whole sentence
  // there makes that bound token wider than a record is at 320, and
  // `overflow-wrap: anywhere` then breaks it mid-glyph, which is D339's measured
  // trap. Two words keep the bind affordable.
  //
  // NOT `betaChipsUnslotted`. That is the phrase for a step nobody has given a
  // window to, and the lab owes those two different things: one needs a window,
  // the other needs a new day for a window it already had. Collapsing them is
  // the whole defect D247 exists to stop.
  //
  // `닫힘` and not `철회` because the operator's own action on that surface is
  // 공정 슬롯 닫기, and a reader who closed it should meet their own word.
  betaChipsSlotWithdrawn: { ko: "슬롯 닫힘", en: "slot withdrawn" },
  betaChipsSlotBooked: { ko: "슬롯 예약됨", en: "slot booked" },
  // What a step whose background is tinted is, said in words for the reader who
  // gets no colour. 의뢰 공정 is the owner's own noun for it and the one the rest
  // of this surface uses. The flow editor's badge says the same fact about the
  // whole chip and reads this same string, which is why it has no badge key of
  // its own.
  betaChipsCommissioned: { ko: "의뢰 공정", en: "Commissioned" },
  // The other half of that badge, which had no noun before D29: the English for
  // 직접 공정 was `I run it myself`, an answer to a question nobody is being
  // asked beside a chip's title.
  betaChipsSelfRun: { ko: "직접 공정", en: "Self-run" },
  // Unit 96
  //
  // 공정 플로우에서 각 공정별로 저장 버튼 누르는거 번거롭다. 자동 저장되게 해줘,
  // and 플로우 편집기 안에서 연결된 레이아웃을 바꿀 수 있어야 하고, 제목 옆에
  // 레이아웃 이름이 보여야 해.
  //
  // The autosave line is a word per state and never one word for two of them.
  // A designer who has stopped typing needs the difference between `nothing has
  // been sent yet`, `it is on its way` and `the server has it`, because autosave
  // took away the press that used to say all three.
  betaFlowSavePending: { ko: "저장 대기", en: "Waiting to save" },
  betaFlowSaved: { ko: "저장됨", en: "Saved" },
  // Unit 100. 저장 대기 used to cover this too, and it was a promise nothing
  // was keeping: an edit the server would refuse is not queued, so there is no
  // write for the designer to be waiting on. It says what makes it go, because
  // the state ends the moment the value is storable and nothing is pressed.
  betaFlowSaveHeld: {
    ko: "저장 보류 · 값을 고치면 저장됩니다",
    en: "Save held · it saves once the value is fixed",
  },
  // The lead on a refusal nobody pressed for. The sentence after it is the
  // server's own code turned into words by ACCOUNT_ERROR_KEYS, and without this
  // lead a designer reads it as the answer to a press they did not make.
  betaFlowSaveFailed: { ko: "자동 저장 실패", en: "Autosave failed" },
  // The pen beside the layout name in the flow editor's head. It says what the
  // form behind it does rather than 이름 바꾸기, because what it changes is
  // which file the chip is drawn from and not what that file is called.
  betaFlowLayoutEdit: { ko: "레이아웃 바꾸기", en: "Change the layout" },
  betaFlowLayoutSaving: { ko: "바꾸는 중...", en: "Changing..." },
  // A chip whose layout row is a tombstone. deleteLayout soft-deletes and never
  // clears chips.layout_id, so a designer reaches this by deleting a layout a
  // chip still names, and 레이아웃 없음 there would be a lie about a different
  // thing. SELECT_CHIP_SUMMARIES argues the same case for the listing.
  betaFlowLayoutDeleted: { ko: "삭제된 레이아웃", en: "Deleted layout" },
  betaErrChipLayoutBooked: {
    ko: "예약이 이 칩의 레이아웃 면적으로 잡혀 있어서 레이아웃을 바꿀 수 없습니다. 예약을 먼저 취소하세요.",
    en: "A booking was priced from this chip's layout, so the layout cannot change. Cancel that booking first.",
  },

  // The e-beam step's own card: the doses it writes, each with the layers that
  // dose writes. 전자빔리소그래피 스텝 하나에 도즈 여러개 지정할 수 있고 각
  // 도즈마다 레이어 지정해주는 식으로. The photolitho keys below are the other
  // card and stay as they are, because one mask aligner exposure is one dose.
  betaFlowFieldExposures: { ko: "노광 도즈", en: "Exposure doses" },
  betaFlowExposures: { ko: "개 도즈", en: "doses", enOne: "dose" },
  // The bare word, which is the prefix every box inside one group answers to.
  // `betaFlowFieldDoseUcCm2` carries the unit and is the box's own label, so it
  // cannot double as the prefix: `도즈 (µC/cm²) 1 · 레이어 1` reads as two
  // units in one name.
  betaFlowExposureWord: { ko: "도즈", en: "Dose" },
  betaFlowAddExposure: { ko: "도즈 추가", en: "Add a dose" },
  betaFlowRemoveExposure: { ko: "도즈 빼기", en: "Remove dose" },
  betaFlowExposuresNote: {
    ko: "도즈마다 노광할 레이어를 고릅니다. 같은 레이어를 여러 도즈에 넣으면 도즈마다 한 번씩 노광합니다. 레이어를 고르지 않은 도즈는 패턴 레이어를 모두 노광합니다.",
    en: "Each dose names the layers it writes. A layer in several doses is written once at each of them. A dose with no layers chosen writes every pattern layer.",
  },
  // Which layers the step writes more than once, under the doses. A dose test
  // means to; a dose added and left on every pattern layer may not, and its
  // minutes are otherwise the only sign.
  betaFlowExposureRepeated: {
    ko: "여러 도즈로 노광하는 레이어: {layers}",
    en: "Layers written at more than one dose: {layers}",
  },
  // What makes this card unstorable, said where the designer can act on it. The
  // server can only answer that the values are wrong.
  betaFlowExposureDoseRequired: {
    ko: "도즈마다 값을 적어야 합니다.",
    en: "Every dose needs a value.",
  },
  // The dose's layers as the card now says them, which is one line and a pen
  // rather than a select per layer: 노광 레이어: [레이어1], [레이어2], ... 이런
  // 식으로 보이게 하는 게 좋을 것 같아. 그리고 그 오른쪽에 수정 버튼(펜
  // 아이콘)이 있어서, 그걸 누르면 노광 레이어 리스트에서 선택할 수 있게 하는거지.
  // The mark over a dose that is still the one its recipe publishes: 노광
  // 도즈값이 레시피의 기본 도즈 값과 일치할 경우 ... "레시피 표준 도즈"(볼드체)로
  // 표준 도즈임을 사용자가 알 수 있도록. Per dose and not per step, because a
  // step holds up to eight and only some of them need be standard.
  //
  // 표준 rather than 기본, which the owner writes both ways in one sentence. 기본
  // is what a box opens at and `betaFlowExposuresNote` is already about the add;
  // what the designer is reading here is whether the figure in front of them is
  // the lab's published condition, and 표준 is that claim.
  betaFlowExposureStandardDose: { ko: "레시피 표준 도즈", en: "Recipe standard dose" },
  betaFlowExposureLayersLabel: { ko: "노광 레이어", en: "Exposure layers" },
  // The pen's action half. The subject half is the dose, so a step with two
  // doses has two pens whose names differ: `도즈 1 · 노광 레이어 고르기`.
  betaFlowExposureLayersEdit: { ko: "노광 레이어 고르기", en: "Choose exposure layers" },
  betaFlowExposureLayersPickIntro: {
    ko: "이 도즈로 노광할 레이어를 고릅니다. 다른 도즈로 노광하는 레이어도 고를 수 있습니다.",
    en: "Tick the layers this dose writes. A layer another dose writes can be ticked here too.",
  },
  // Beside such a layer on that list. `{doses}` is the card's own names for
  // them, `도즈 1, 도즈 3`.
  betaFlowExposureLayerAlso: { ko: "{doses}에서도 노광", en: "Also written by {doses}" },
  /**
   * The same opening sentence on the photolitho card, which has no other dose.
   *
   * The e-beam one above names a dose and the step's other doses, because that
   * step holds up to eight. A photolitho step holds one dose and one run, so both
   * halves of that sentence are about something that cannot exist there.
   *
   * The dialog's own doc already held this rule for the line under the list and
   * the opening line was outside it. Both are the caller's now.
   */
  betaFlowExposedLayersPickIntro: {
    ko: "이 스텝으로 노광할 레이어를 고릅니다.",
    en: "Tick the layers this step writes.",
  },
  // Said whenever nothing is ticked, including the moment the designer unticks
  // the last box, because that gesture is how a dose gets back to every pattern
  // layer and has to read as a choice rather than as an emptied form.
  betaFlowExposureLayersPickEvery: {
    ko: "아무것도 고르지 않았습니다. 이 도즈는 패턴 레이어를 모두 노광합니다.",
    en: "Nothing is ticked. This dose writes every pattern layer.",
  },
  /* TWO SENTENCES FOR TWO FIGURES, because the same words over both would be
     false over one of them. The dialog draws the layout's own per-layer polygon
     document when 0041 kept one for it and falls back to a rectangle per layer
     when it did not, and a reader cannot be left to work out which they are
     looking at.

     The fallback's sentence is the one that was here, and it says what the
     rectangles are not. lib/beta/exposure-layer-pick.ts's `layerExtentSvg`
     carries the count of when it is still reached. */
  betaFlowExposureLayersFigureNote: {
    ko: "레이어마다 패턴이 놓인 범위를 사각형으로 그립니다. 패턴 모양 자체는 아닙니다.",
    en: "Each rectangle is the area one layer's pattern spans. It is not the shape of the pattern itself.",
  },
  /* The pattern figure's own, and what it says is the one thing the picture
     leaves out: the tick list offers the field-block layer and the figure never
     draws it, because the blocks cover whole patterns. #141 asked for that of
     the preview images, 이미지에서 안 보이게 빼주면 좋겠어. 물론 gds 파일 안에는
     포함되어 있게.

     IN THE OWNER'S WORDS, `100번 레이어(필드 블록)은 나타나지 않습니다`, with
     는 for 은: the particle follows 레이어, which ends in a vowel, and the
     parenthesis does not change that. */
  betaFlowExposureLayersPatternNote: {
    ko: "100번 레이어(필드 블록)는 나타나지 않습니다.",
    en: "Layer 100 (field blocks) is not shown.",
  },
  // The line above the figure's caption, where the pointer is in the layout's
  // own µm. At rest it keeps its place with the no-value mark the recipe
  // tables print, so the caption does not jump as the pointer comes and goes.
  betaFigureCursorAt: { ko: "커서 위치 ({x}, {y}) µm", en: "Cursor position ({x}, {y}) µm" },
  betaFigureCursorNone: { ko: "커서 위치 —", en: "Cursor position —" },
  /* The blank figure's own sentence, which exists because the list and the
     figure disagree in exactly one state. Ticking the field blocks and nothing
     else leaves the list counting a layer over an empty frame, and the true
     reading is that this dose writes nothing the figure can show. The booking
     gate's `exposedGroups` reaches the same answer; this is the dialog saying it
     before a designer has to guess.

     IT NAMED BOTH TEMPLATE LAYERS UNTIL THE OWNER SPLIT THEM. A ticked marker
     is written and is now drawn, so a frame that is blank is a frame whose dose
     took the field blocks, or whose layout draws nothing but the template. */
  betaFlowExposureLayersAllTemplate: {
    ko: "그릴 패턴이 없습니다. 이 도즈가 가져가는 레이어가 모두 레이아웃 템플릿이 그린 것입니다.",
    en: "There is no pattern to draw. Every layer this dose takes was drawn by the layout template.",
  },
  // Unit 98, as unit D leaves it and as the photolitho step still reads it. The
  // card chooses which layers the step's one dose writes, and after unit H it
  // is the photolitho card alone: 포토리소그래피의 경우 단일 dose만 선택되므로.
  betaFlowFieldExposedLayers: { ko: "노광할 레이어", en: "Layers to expose" },
  betaFlowExposedLayersHeading: { ko: "노광할 레이어", en: "Layers to expose" },
  betaFlowExposedLayers: { ko: "개 레이어", en: "layers", enOne: "layer" },
  /* Either lithography card's line when nothing is chosen, which is the short
     form of betaFlowExposedLayersAll below. 패턴 레이어 전부 and never 없음: a
     label with nothing after it reads as a step that exposes nothing, which is
     the opposite of what the row means. On the e-beam card it stands on each
     dose, and a dose's empty list is every pattern layer whatever the other
     doses write.

     FOUR KEYS STOOD HERE AND WENT WITH THE SELECTS. 레이어, 노광 레이어 빼기,
     줄마다 레이어를 골라야 합니다 and 레이어 추가 named one select, its remove
     button, the notice for a row that chose nothing, and the add control.
     ExposureLayersField draws a line and a pen now, and the dialog behind it
     offers the layout's own layers as ticks, so none of the four has anything
     left to name: a half-chosen layer is unreachable rather than refused. */
  betaFlowExposedLayersEvery: { ko: "패턴 레이어 전부", en: "Every pattern layer" },
  // What the absent state means, said where the designer can act on it rather
  // than left for them to infer from an empty card.
  // NO SPATIAL WORD FOR THE DOSE BOX, WHICH WAS MEASURED AND WAS WRONG. Both of
  // these said `위에 적은 노광량`, and the dose box renders below this card
  // rather than above it. The pane draws the material boxes, then the list
  // cards, then the parameter pack the dose is in. Shot on a photolitho step at
  // 1440, the card ends at y=568 and 노광량 (mJ/cm²) opens at y=593. A sentence
  // that names where another box is is a sentence the next layout change
  // falsifies, so neither says it now.
  betaFlowExposedLayersAll: {
    ko: "고르지 않으면 레이아웃의 패턴 레이어를 모두 노광합니다. 정렬 마커와 필드 블록 레이어는 패턴이 아닙니다.",
    en: "With none chosen, every pattern layer the layout draws is exposed. The align-marker and field-block layers are not pattern.",
  },
  /* WHAT THE TWO TEMPLATE LAYERS DO NOW DIFFERS, so one sentence about "the
     align-marker and field-block layers" cannot be said any more. It read
     정렬 마커와 필드 블록 레이어는 골라도 노광하지 않습니다 until the owner split them:
     필드 블록인 100/0 레이어는 아예 선택을 할 수 없도록 하는거지 ... 99/0 레이어는 마커
     레이어인데 ... 고를 수 있게 하고. The field-block half is now a locked row and
     this sentence is the marker half, which is the one a reader cannot see from
     the list: a ticked marker is priced and an unticked one is not, and neither
     is what "고르지 않으면 전부" would suggest. */
  betaFlowExposedLayersNote: {
    ko: "정렬 마커 레이어는 골랐을 때만 노광 시간에 들어갑니다. 레이어를 하나도 고르지 않으면 들어가지 않습니다.",
    en: "The align-marker layer counts towards the time only when you tick it. It is never part of what an empty list takes.",
  },
  /* The locked row's own clause, beside the layer key and the area rather than
     under the list, because the one thing a reader must be able to tell is this
     row from an unticked one. `대신에 회색으로 처리해서 보여주고 선택은 안되게 해
     해당 레이어가 존재는 한다는것만 알려주면 될듯.` Both halves in one clause,
     because a greyed row says it cannot be pressed and says nothing about why,
     and the why is the whole reason the row is still shown. */
  betaFlowExposureLayerFieldBlock: {
    ko: "필드 블록 레이어라 고를 수 없습니다",
    en: "A field-block layer, so it cannot be chosen",
  },
  // Said in both states rather than once in each, because a designer who has
  // chosen nothing needs it as much as one who has chosen three. It is the
  // photolitho card's sentence and it is true there: 포토리소그래피의 경우 단일
  // dose만 선택되므로 여러 레이어를 선택할 수 있도록 하되 1개 도즈만이 단일
  // 스텝에 적용되도록 함. The e-beam card says `betaFlowExposuresNote` instead,
  // because a second dose there is another group and not another step.
  betaFlowExposedLayersOneDose: {
    ko: "고른 레이어는 모두 이 스텝의 노광량 하나로 노광합니다. 노광량이 다른 패턴은 노광 스텝을 따로 만드세요.",
    en: "Every layer this step writes runs at its one dose. A pattern that needs a different dose needs an exposure step of its own.",
  },
  betaFlowExposedLayersNoLayout: {
    ko: "이 칩에 연결된 레이아웃이 없어서 고를 레이어가 없습니다. 먼저 GDS를 올리고 칩에 연결하세요.",
    en: "This chip names no layout, so there are no layers to choose from. Upload a GDS and link it to the chip first.",
  },
  betaBookBlockNoExposedLayer: {
    ko: "노광할 레이어가 하나도 없어서 예상 시간을 낼 수 없습니다. 아래 스텝에서 레이어를 고르세요.",
    en: "This exposure writes no layer, so it cannot be priced. Choose a layer on the step below.",
  },

  // Unit F2, what an entry in the one coating vocabulary is and which way it
  // develops. Appended as one block so a parallel unit's keys merge beside
  // these rather than through them.
  //
  // 기타 보호제 AND NOT 보호막, because the owner's own word is 기타 보호제 and
  // the two answers have to read as the pair they are. The two tone words are
  // left in English, which is how this lab writes them and how every resist
  // datasheet does.
  betaCatalogFieldCoatClass: { ko: "분류", en: "Class" },
  betaCatalogCoatClassResist: { ko: "레지스트", en: "Resist" },
  betaCatalogCoatClassProtectant: { ko: "기타 보호제", en: "Protectant" },
  betaCatalogFieldResistTone: { ko: "레지스트 타입", en: "Resist tone" },
  betaCatalogResistToneNegative: { ko: "Negative", en: "Negative" },
  betaCatalogResistTonePositive: { ko: "Positive", en: "Positive" },
  // On the row, for the reason betaCatalogNoSpinCurve is: the manager cannot
  // otherwise learn that nobody has said. An unclassified entry is read as a
  // resist and so is still offered to every exposure step, which is the safe
  // default and is silent, so the row is where it stops being silent.
  betaCatalogNoResistClass: {
    ko: "분류 미지정(레지스트로 취급)",
    en: "Class unset (treated as resist)",
  },
  // Two ticks and not a pick, at the owner's own word: 전자빔 레지스트와
  // 포토레지스트 둘 다 속하는 경우도 있으니까, 체크박스로 고르게 하는 게 나을 듯.
  // So neither label says 전용, because a resist carrying both ticks is the case
  // the pair exists for.
  betaCatalogFieldEbeamResist: { ko: "전자빔 레지스트", en: "E-beam resist" },
  betaCatalogFieldPhotoResist: { ko: "포토레지스트", en: "Photoresist" },
  // The standard hard bake, which an etch step masked by this resist opens its
  // own two boxes with. 레지스트 공정 항목 관리부터 하드베이크 옵션을 미리
  // 적어두고 이게 디폴트로 뜨게 하면 좋겠는데.
  //
  // THE TWO FIGURES REUSE THE ETCH STEP'S OWN LABELS, which is the other half of
  // their keys being the step's own parameter names: the manager types 하드
  // 베이크 (°C) into the resist entry and the designer reads the same words on
  // the step it opens, so one bake is one phrase on both screens.
  betaCatalogFieldHardBake: { ko: "하드 베이크 여부", en: "Hard bake" },
  betaCatalogHardBakeYes: { ko: "함", en: "Yes" },
  betaCatalogHardBakeNo: { ko: "안 함", en: "No" },
  // On the row, for betaCatalogNoResistClass' reason: the manager cannot
  // otherwise learn that nobody has said, and the etch step quietly opens its
  // boxes empty, which reads the same as a resist nobody bakes.
  betaCatalogNoHardBake: {
    ko: "하드 베이크 미지정(식각 시 기본값 없음)",
    en: "Hard bake unset (no default for etching)",
  },
  // On the row for betaCatalogNoResistClass' reason, which the generous default
  // makes the same reason: an entry with neither tick is offered to both
  // lithography steps, and a default nothing says out loud is one the manager
  // never learns about.
  betaCatalogNoResistExposure: {
    ko: "노광 미지정(전자빔·포토 모두 표시)",
    en: "Exposure unset (shown for both e-beam and photolithography)",
  },
  // The pair that said a solution's figures were a default is gone with the
  // figures themselves. 이거는 완전히 레시피 쪽에 위임하자: a bottle is a name,
  // and a clean's time and temperature are the recipe's, typed into the stage
  // that names the bottle.
  // Unit 125, the dicing request example. 의뢰 시 유의사항 hands out three
  // documents now rather than one, so the two strings that spelled base.gds
  // inside their own text are one string each with the name put in front of
  // them out of design-rule-documents.ts. Rendered, both read exactly as the
  // base.gds strings they replace, and a fourth document needs neither of them
  // written again.
  betaNoticeDocumentDownload: { ko: "내려받기", en: "Download" },
  betaNoticeDocumentAbsent: {
    ko: "아직 서버에 올라오지 않았습니다. 공정 관리자에게 요청하세요.",
    en: "not on the server yet. Ask the process manager for it.",
  },
  // Each document's own name, printed beside its download and saved as. The
  // English half is the file's disk name, so an English reader is handed a
  // Latin name for the lab's Korean form.
  betaDesignRuleDocumentBaseGds: { ko: "base.gds", en: "base.gds" },
  betaDesignRuleDocumentDicingExamplePptx: { ko: "다이싱_의뢰서_예시.pptx", en: "dicing_request_example.pptx" },
  betaDesignRuleDocumentDicingExamplePdf: { ko: "다이싱_의뢰서_예시.pdf", en: "dicing_request_example.pdf" },
  betaDesignRuleDocumentMarkGds: { ko: "mark.gds", en: "mark.gds" },
  // The form the designer fills in, and the same form as a PDF for a reader who
  // only wants to see it. The extension is in the name because the two options
  // in that select differ in nothing else.
  betaNoticeAttachmentDicingRequestExamplePptx: {
    ko: "다이싱 의뢰서 예시 (pptx) 내려받기",
    en: "The dicing request example (pptx) download",
  },
  betaNoticeAttachmentDicingRequestExamplePdf: {
    ko: "다이싱 의뢰서 예시 (pdf) 내려받기",
    en: "The dicing request example (pdf) download",
  },

  // Unit 150, the page where the lab changes when its standing runs go out.
  // `슬롯 규약(주기·시간·요일)을 관리자가 고칠 수 있게.` One contiguous block,
  // appended, so a parallel unit's keys merge beside these rather than through
  // them.
  //
  // The two 돌아가기 keys and the beam current and loading count labels are the
  // ones already on this surface rather than new copies: the destination of the
  // back link is the same page, and a current and a loading count are the same
  // facts the slot form names. A second name for either would be two names for
  // one thing, which slot-timetables.test.ts already refuses about the run
  // labels.
  betaTimetableHeading: { ko: "정기 run 일정", en: "The standing runs" },
  // What the page is for and, in the second sentence, the one consequence an
  // operator has to know before they touch a box. It is a page-level fact rather
  // than a per-card one, because it is true of every card.
  //
  // IT PROMISED A BOX THAT UNIT 148 REMOVED, which verification caught on the
  // rendered page in both languages. It read `주기와 시간과 요일` while the form
  // below it had lost every clock box, so a manager read the lead sentence and
  // went looking for the time. That unit deleted four time keys about twenty
  // lines below this one and missed the sentence that introduces them, which is
  // the owner's own complaint surviving in prose after the data model stopped
  // holding it: 전자빔리소그래피는 어차피 날짜 지정만 하고 시작 시각 지정을
  // 안하는데 뭐하러 시간을 넣었어.
  betaTimetableIntro: {
    ko: "우리 연구실이 정기적으로 내보내는 run의 주기와 요일입니다. 요일은 시작일이 정합니다.",
    en: "How often each of our lab's standing runs goes out. The weekday is the start date's.",
  },
  // WHAT A SAVE DOES, AND NOTHING ABOUT WHAT TO DO AFTERWARDS.
  //
  // It said `필요하면 닫거나 미뤄 주세요.` and that is sound advice about one of
  // the two things a save leaves behind and wrong about the other. Closing a
  // slot keeps the row, so 0025's unique index refuses the reinsertion and that
  // occurrence's date is spent for good: correct for a day the lab has stopped
  // running, and the wrong instrument entirely for a slot that is still going to
  // run on the right day holding an old figure. Each card now carries the advice
  // that fits the number it is reporting, so the page-level sentence says only
  // what is true of every card.
  betaTimetableScope: {
    ko: "저장하면 다음 배치부터 날짜가 바뀝니다. 이미 열린 슬롯은 어느 것도 움직이지 않습니다. 무엇이 남는지는 카드마다 아래에 적습니다.",
    en: "A save changes the dates from the next placement run onward, and moves no slot that is already open. Each card says below what it would leave behind.",
  },
  betaSlotsTimetableEditLink: { ko: "정기 run 일정 고치기", en: "Edit the standing runs" },

  betaTimetableFieldAnchor: { ko: "시작일", en: "Start date" },
  // The weekday is not a field, so the hint is where that is said. A manager
  // moving a run to Thursday has to be told that the box they want is this one.
  betaTimetableFieldAnchorHint: {
    ko: "이 날짜의 요일에 run이 나갑니다. 요일을 바꾸려면 날짜를 그 요일로 옮기세요.",
    en: "The run goes out on this date's weekday. To change the weekday, move the date to it.",
  },
  betaTimetableFieldEveryWeeks: { ko: "주기 (주)", en: "Every (weeks)" },
  betaTimetableFieldEveryWeeksHint: { ko: "1은 매주, 2는 격주입니다.", en: "1 is weekly, 2 is fortnightly." },
  // `시작 시각` and its hint stood here and unit 148 removed them with the box.
  // `뭐하러 시간을 넣었어. 그냥 날짜만 하자.`
  // 가용시간 AND NOT 사용시간, WHICH IS ONE QUANTITY THAT HAD TWO NAMES. The slot
  // form calls `duration_minutes` 가용시간 and so do the card and the booking
  // panel's 남은 가용시간; this form alone called it 사용시간. Harmless while the
  // two forms asked for different things, and not harmless after unit 148 gave
  // them the same two facts, because a manager now meets both words about one
  // column. 0043's own header quotes the owner on the distinction that is not
  // there: 사용 시간과 슬롯으로 열어줄 시간을 구분 지을 이유가 없음. 가용시간 wins
  // on count, three surfaces against one.
  betaTimetableFieldDuration: { ko: "가용시간 (분)", en: "Available time (minutes)" },

  // WHAT IS WRONG WITH ONE BOX, IN THIS PAGE'S OWN LANGUAGE.
  //
  // The browser was doing this and it does not. `abc` typed into a number box is
  // discarded by Chromium and the box goes empty, with no bubble and no sentence
  // anywhere; `10:15` typed into the start time passed `checkValidity()`
  // outright, because `step` is a picker interval and refuses no value, so it
  // was posted and came back as a bare 400. What a bubble does appear says what
  // it says in the browser's own UI language, which is nobody here's choice.
  //
  // That second measurement was taken on a box unit 148 removed, and it is kept
  // because the lesson is about browsers rather than about a time control: the
  // `가용시간` box below is a number box on the same thirty-minute grid and
  // `step` refuses nothing there either.
  //
  // Each one names the rule rather than the refusal, and gives an example where
  // the rule has a shape worth copying. slot-timetable-fields.ts is where each
  // is decided and is the same schema the route refuses by.
  betaTimetableProblemAnchor: {
    ko: "시작일을 달력에 있는 날짜로 골라 주세요.",
    en: "Choose a start date the calendar has.",
  },
  // THIS ONE CARRIES NO EXAMPLE, BECAUSE ITS OWN BOX ALREADY GIVES ONE. D234
  // bound `betaTimetableFieldEveryWeeksHint` to the box as a description rather
  // than leaving it in the name, and a refusal is read after the hint and never
  // instead of it, so a cadence refused while restating the hint was heard
  // twice: `1은 매주, 2는 격주입니다. 주기는 1 이상의 정수입니다. 1은 매주, 2는
  // 격주입니다.` in Chrome's own accessibility tree, measured on this page. The
  // refusal states the rule and leaves the example where the reader had it.
  // field-sentence-overlap.test.ts holds that apart for every box.
  betaTimetableProblemEveryWeeks: {
    ko: "주기는 1 이상의 정수입니다.",
    en: "The cadence is a whole number of weeks, 1 or more.",
  },
  betaTimetableProblemDuration: {
    ko: "가용시간은 30분의 배수입니다. 30, 60, 90처럼 적어 주세요.",
    en: "A length is a whole number of half hours: 30, 60, 90.",
  },
  betaTimetableProblemBeamCurrent: {
    ko: "빔 전류를 목록에서 골라 주세요.",
    en: "Choose a beam current from the list.",
  },
  // ITS SECOND CLAUSE WAS ABOUT A STATE THAT CANNOT RAISE IT. This said
  // `로딩 횟수는 1 이상의 정수이거나, 비워 두면 지정하지 않은 것입니다.`, and
  // slot-timetable-fields.ts reads the box with `namesLoading` first: an empty
  // box is nobody's answer and never reaches the parse, so a reader who sees
  // this sentence has written something, and the half telling them what an
  // empty box would mean is a half they cannot have got here by. That fact is
  // already held, by `takes an empty loading count as nobody's answer` in
  // slot-timetable-fields.test.ts, so the day an empty box does raise a problem
  // the test fails rather than this sentence quietly becoming true again.
  //
  // It is also the half `betaSlotsFieldLoadingCountHint` says on the form that
  // sets the figure: `비워 두면 아직 정하지 않은 것으로 남습니다.` The two are a
  // paraphrase rather than a quotation, which is why
  // field-sentence-overlap.test.ts never saw it. That gate reads whole
  // inclusion and a paraphrase is not mechanically detectable in either
  // language, so the gate is deliberately unchanged. D309 was this same shape
  // one box over.
  betaTimetableProblemLoadingCount: {
    ko: "로딩 횟수는 1 이상의 정수입니다.",
    en: "Loadings is a whole number of 1 or more.",
  },
  betaTimetableProblemSummary: {
    ko: "표시된 칸을 고친 뒤 다시 저장해 주세요.",
    en: "Fix the boxes marked below and save again.",
  },

  // The preview. Two things an operator cannot work out from the boxes: what the
  // cadence produces, and what it leaves behind.
  betaTimetableNextDates: { ko: "다음 일정", en: "Coming up" },
  betaTimetableNextDatesUnknown: {
    ko: "시작일과 주기를 채우면 다음 일정이 나옵니다.",
    en: "Fill in the start date and the cadence to see the dates.",
  },
  // THE ALL-CLEAR, AND IT NOW ANSWERS BOTH QUESTIONS RATHER THAN ONE.
  //
  // It said `이미 열린 슬롯은 전부 이 일정에 그대로 있습니다.` while seven placed
  // windows held a start time this schedule had stopped naming, because the only
  // thing it was reading was whether the dates still matched. Shorter as well as
  // true: three date runs each print it, so it reads as a column of statuses
  // rather than as three paragraphs.
  betaTimetableStrandedNone: {
    ko: "이 일정과 어긋나는 슬롯은 없습니다.",
    en: "No slot disagrees with this schedule.",
  },
  // Composed at the call site with the two counts, because the dictionary holds
  // no interpolation and two numbers are not a sentence to translate.
  //
  // LABEL THEN NUMBER ON BOTH HALVES, which it was on one. The line read
  // `이 일정에 없는 열린 슬롯 · 6 · 1그중 예약이 걸린 것`, and `· 1of those with a
  // reservation` in English: the count ran into the label with no separator at
  // all, and the second half put the number where the first half puts the label.
  betaTimetableStranded: { ko: "이 일정에 없는 열린 슬롯", en: "Open slots this schedule drops" },
  betaTimetableStrandedBooked: { ko: "그중 예약", en: "of those, reserved" },
  betaTimetableStrandedAdvice: {
    ko: "이 슬롯들은 닫거나 미뤄 주세요. 닫으면 그 날짜는 영구히 소모되어, 다음 배치가 그 날짜를 다시 열지 않습니다.",
    en: "Close or defer these. A close spends that date for good, and no later placement run will offer it again.",
  },
  betaTimetableStrandedWarning: {
    ko: "예약이 걸린 슬롯이 남습니다. 저장한 뒤 그 슬롯의 의뢰를 다음 run으로 미뤄 주세요.",
    en: "A slot somebody has reserved into would be left behind. After saving, defer its work to the next run.",
  },

  // THE OTHER THING A SAVE LEAVES BEHIND, which this page said nothing about.
  //
  // An occurrence's identity is its run and its date, so an edit to the clock
  // time, the length, the current or the loading count moves no date: every
  // occurrence in the horizon already holds its row, the placer's insert for it
  // is refused as a duplicate, and the slots go on carrying the figures the old
  // schedule placed. The lab's decision is that a save moves none of them, so
  // this run of lines is the work it hands the operator, and each line carries
  // the way to the slot it is about.
  betaTimetableStale: {
    ko: "이 일정과 값이 다른 깔린 슬롯",
    en: "Placed slots this schedule no longer matches",
  },
  betaTimetableStaleFix: { ko: "고치기", en: "Fix" },
  betaTimetableStaleBooked: { ko: "예약", en: "reserved" },
  betaTimetableStaleAdvice: {
    ko: "저장해도 이 슬롯들의 값은 바뀌지 않습니다. 날짜는 이 일정이 명시하는 날짜 그대로이므로 닫지 마세요. 줄마다 있는 링크로 슬롯을 직접 고치세요.",
    en: "A save leaves these values as they are. Their dates are the ones this schedule names, so do not close them: follow each line's link and edit the slot itself.",
  },
  betaTimetableStaleWarning: {
    ko: "예약이 걸린 슬롯이 있습니다. 날짜가 바뀌지 않으니 미룰 일은 없고, 슬롯을 고칠 때 그 예약이 새 시각에 들어가는지 확인하세요.",
    en: "Somebody has reserved into one of these. The day does not move, so there is nothing to defer; check the reservation still fits when you edit the slot.",
  },
  /** A figure the slot or the schedule does not name. The loading count is the one of the four that may be nobody's answer. */
  betaTimetableDriftNone: { ko: "없음", en: "none" },
  // Said only once the cadence is readable, so this and the dates line are never
  // two `fill in the boxes` sentences at the same time.
  betaTimetableImpactUnknown: {
    ko: "칸을 모두 채우면 이 일정이 무엇을 남기는지 알려줍니다.",
    en: "Fill in every box to see what this schedule would leave behind.",
  },

  // RUNNING THE PLACER FROM HERE.
  //
  // Measured: nothing else ran it. No crontab, no timer, no route; the generator
  // is a command somebody types into a shell, so a save on this page changed
  // what the next run would lay and the next run was nobody's job. The figures
  // are what the CLI's own last line prints, because `0 placed, 31 already
  // there` is the right answer on a second press and a tick could not tell it
  // from the first press's.
  betaTimetablePlaceNow: { ko: "지금 배치하기", en: "Place slots now" },
  betaTimetablePlacing: { ko: "배치 중", en: "Placing" },
  betaTimetablePlaceHint: {
    ko: "중단한 run을 빼고 저장한 일정대로 12주치를 깝니다. 직접 연 슬롯이 있는 날에도 따로 깝니다. 두 번 눌러도 기존 정기 슬롯은 그대로입니다.",
    en: "Places 12 weeks per active schedule, even on days with manual slots. Pressing twice leaves existing scheduled slots intact.",
  },
  betaTimetablePlacedCount: { ko: "새로 깐 슬롯", en: "Newly placed" },
  betaTimetableAlreadyCount: { ko: "이미 있던 슬롯", en: "Already there" },
  // In front of the names of the runs a placement skipped.
  betaTimetableHaltedRuns: { ko: "중단됨", en: "Stopped" },

  // STOPPING ONE RUN. 전자빔 공정의 정기 run 배치를 중단하면 규칙대로 배치하는게
  // 아니라 담당자가 알아서 열도록 해야하는거지. The word for the run is 중단
  // everywhere and never 닫기, which is what happens to a slot. A stop does close
  // slots, 그래 함께 닫는 방향으로 가자, so the two words stand side by side here.
  betaTimetablePlacingState: { ko: "정기 배치 중", en: "Placement active" },
  betaTimetableHaltedState: { ko: "정기 배치 중단됨", en: "Placement stopped" },
  betaTimetableHalt: { ko: "정기 배치 중단", en: "Stop placement" },
  betaTimetableResume: { ko: "정기 배치 다시 시작", en: "Resume placement" },
  betaTimetableSwitching: { ko: "바꾸는 중", en: "Changing" },
  betaTimetableHaltedNote: {
    ko: "담당자가 공정 슬롯에서 직접 슬롯을 엽니다. 자동 배치를 다시 시작하면 저장한 일정을 씁니다.",
    en: "The process manager opens slots manually on Process slots. Automatic placement resumes with the saved schedule.",
  },
  // The question in front of a stop, asked only when it would close something.
  // THE SLOT AND NOT ITS DATE. What the placer will not lay again is the run's own
  // named day, and a slot somebody moved to another day is closed on that other
  // day, where a changed schedule may still lay a new one.
  betaTimetableHaltWarning: {
    ko: "중단하면 앞으로의 정기 슬롯 가운데 예약이 없는 것을 함께 닫습니다. 닫은 슬롯은 정기 배치를 다시 시작해도 열리지 않습니다.",
    en: "Stopping also closes this run's coming slots that nobody has reserved. A slot it closes does not reopen when placement resumes.",
  },
  betaTimetableHaltCloses: {
    ko: "닫힐 슬롯 {count}개",
    en: "{count} slots to close",
    enOne: "{count} slot to close",
  },
  betaTimetableHaltStays: {
    ko: "예약이 있어 남는 슬롯 {count}개",
    en: "{count} reserved slots stay open",
    enOne: "{count} reserved slot stays open",
  },
  betaTimetableHaltConfirm: { ko: "중단하고 닫기", en: "Stop and close" },
  betaTimetableHaltClosed: { ko: "이번에 닫은 정기 슬롯", en: "Placed slots just closed" },
  // What a stop left open. It says the rule and not why each one is here: a
  // reservation may have been withdrawn since, and a run stopped before a stop
  // closed anything has empty ones too.
  betaTimetableStanding: { ko: "아직 열려 있는 정기 슬롯", en: "Placed slots still open" },
  betaTimetableStandingNote: {
    ko: "예약이 있는 슬롯은 중단해도 닫지 않습니다. 그 뒤 예약이 취소되어도 저절로 닫히지 않고, 열려 있는 동안 예약을 계속 받습니다.",
    en: "A stop leaves reserved slots open. They do not close by themselves if the reservation is cancelled later, and they take reservations while they are open.",
  },
  betaTimetableStandingNone: {
    ko: "앞으로 열려 있는 정기 슬롯은 없습니다.",
    en: "No placed slot is still open ahead.",
  },
  betaTimetableResumed: {
    ko: "다시 시작했습니다. 지금 배치하기를 누르면 저장한 일정대로 새 슬롯을 깔고, 이미 닫은 슬롯은 다시 열지 않습니다.",
    en: "Resumed. Place slots now lays new slots by the saved schedule and does not reopen the ones already closed.",
  },

  // The long process descriptions on /steps/<type>. One contiguous block,
  // appended, so a parallel unit's additions merge beside it rather than through
  // it.
  //
  // THE DOCUMENTS THEMSELVES ARE NOT HERE AND THAT IS THE POINT. This file's own
  // docblock scopes it to static UI chrome, and `dictionary` demands a ko/en pair
  // per key, and the prose is lab material this public repository must not carry.
  // It lives in docs/<type>/step-descriptions.md, with its English translation
  // beside it as step-descriptions.en.md, both gitignored, and
  // lib/beta/step-descriptions.ts reads them off disk per request. What is here is the four words the page says *around* that
  // document, which are chrome and do have both languages. It was five: a
  // sentence admitting that the formulas were still LaTeX source went when KaTeX
  // started drawing them.
  betaStepDescKoreanOnly: {
    ko: "아래 상세 설명은 한국어로만 제공됩니다.",
    en: "The detailed description below is in Korean only.",
  },
  /** For a figure the owner gave no caption, which is six of the NNFC screenshots. */
  betaStepDescPhotoAlt: { ko: "공정 설명 사진", en: "Process description photo" },
  /**
   * Where the site admin's name would be when nobody holds the office.
   * `site_admin` ships empty and only ./admin_account fills it, so this is a real
   * state rather than a guard.
   */
  betaStepDescAdminUnset: { ko: "미지정", en: "unassigned" },
  /**
   * The link out of the flow editor's step pane. 각 공정별로 편집 step이 있잖아?
   * 거기서 각 공정 설명 페이지로 가는 링크만 걸어주면 될 것 같아. It leads to the
   * reference page for this step's type, and the way back is the browser's own
   * back button, which is what the owner asked for.
   *
   * THE WORDS DID NOT CHANGE AND THE SENTENCE AROUND THEM DID. This was a
   * paragraph of its own under the step's summary and is now the tail of that
   * summary, so 칩 준비 reads `기판을 고르고 알맞은 크기의 칩을 준비합니다. 이
   * 공정 자세히 알아보기`. It therefore has to end as a sentence can be ended by
   * a clause, which `이 공정 자세히 알아보기` already does, and it carries no
   * full stop of its own because the summary before it brought one.
   */
  betaFlowStepTypeLink: { ko: "이 공정 자세히 알아보기", en: "More about this process" },
  /* The way into the Job builder, worn by a button on the flow editor's step
     pane and by the same button under a slot's commission list.

     ONE KEY FOR BOTH, WHICH IS WHY IT IS NO LONGER `betaFlow`-prefixed.
     The slot's own way in read `이 슬롯의 e-beam Job 미리 짜 보기` until the
     owner struck it: `"이 슬롯의 e-beam Job 미리 짜 보기" 라는 거 말고 "모의
     JobMaker" 버튼을 만들라니깐.` Two controls that land on the same tool and say
     the same thing are one string, and a `betaFlow` prefix on a string the slots
     surface spends is a name the next reader has to disbelieve.

     `이 슬롯의` WAS NOT WRONG WHERE IT WAS WRITTEN, which is worth keeping
     because the argument for it was made and accepted. On the day panel several
     slots stand in a column and `이 슬롯의` is the whole of which run the press
     is about. The panel does not carry this control any more: it lives on a page
     that draws one slot and says which one in its heading.

     IT NAMES THE DESTINATION AND NO LONGER NARRATES THE TRIP.
     `e-beam Job 미리 짜 보기` was four words doing the work of one, and the
     owner struck them for it: `이것도 너무긴 것 같아. 어차피 전자빔 페이지에
     있으니까, "모의 JobMaker" 라고 두고 하는게 좋아보여.` The pane it sits on is
     an e-beam step, carrying that step's name in its own heading, so `e-beam`
     was the screen telling the reader where they already were. `모의` is what
     `미리 짜 보기` was for, in one word.

     `JobMaker` IS ROMAN IN BOTH LANGUAGES AND IS A NAME HERE, not a translation
     of `Job 빌더`. `Job` and `Batch` are already the machine's words on this
     surface and stay unbent; the owner's own spelling of the tool joins them.
     English takes `Mock` for `모의`, which is the word English spends on a
     rehearsal that is run in earnest, as in a mock exam.

       THE PRESS IS ABOUT THIS STEP SINCE 0052 WHEN A STEP SENDS IT, AND THE LABEL
       STILL DOES NOT SAY SO. From the step pane it lands on the builder with this
       step named and a loading made there is filed under it, which is what `모의
       JobMaker로 Job을 만들면 그 정보가 공정 플로우에 저장되도록` asked for. From a
       slot's own page it lands on that slot. One string serves both because they go
       to the same screen and say the same thing, and a label naming either one
       would be a lie on the other surface.

       The label also stays plain across the empty case: under the step pane the
       list below it is what says this step has rehearsals, and a button that
       renamed itself by whether that list is empty would be two labels for one
       press. Two paragraphs stood here before. One said the press could not claim
       to be about the step, because it landed on whatever Batch held it or on the
       front door; the step parameter ended that. The other explained the rename
       away from `betaFlow`, which the slot surface forced. */
    betaJobBuilderLink: { ko: "모의 JobMaker", en: "Mock JobMaker" },
  /* THE SAVED REHEARSALS, UNDER THAT PRESS. `이렇게 저장한 Job 목록은
     전자빔리소그래피 편집 페이지에서 볼 수 있고.`

     `Job 목록` IS WHAT EACH LINE PRINTS AND NOT WHAT EACH LINE IS. A line is one
     cassette loading, because a Job away from the loading around it cannot be
     reopened: its chips, its patterns and its cassette are all the loading's. The
     Jobs in it are named on the line, which is the list the owner asked to see. */
  betaFlowSavedLoadings: { ko: "저장된 Job", en: "Saved Jobs" },
  betaFlowSavedLoadingNoJobs: { ko: "Job 없음", en: "no Jobs" },

  /* What a commissioned step's designer is told before they press that button.
     `의뢰 공정인 경우는 모의 JobMaker를 실행했을 때 실제 Job은 전자빔 공정
     담당자가 진행한다는 주의문구를 띄워주면 좋을 것 같아.`

     IT TAKES NOTHING AWAY, WHICH IS WHY IT IS A SENTENCE AND NOT A GUARD. The
     owner was explicit that the rehearsal stays available on a commissioned step
     -- `실행할 수 있는 건 좋은데` -- so this says who owns the real Job and stops
     there.

     IT PROMISES NOTHING ABOUT WHAT THE REHEARSAL STORES. A Batch built here is a
     real row either way, so a sentence calling it unsaved or temporary would be
     false. What it is not is the facility's own Job, and that is the whole of
     what it says. */
  betaFlowJobBuilderCommissioned: {
    ko: "의뢰한 공정이라 실제 Job은 전자빔 공정 담당자가 진행합니다. 여기서 짜 보는 Job은 담당자의 Job을 대신하지 않습니다.",
    en: "This process is commissioned, so the e-beam owner runs the actual Job. A Job you rehearse here does not stand in for theirs.",
  },

  betaTimetableSaved: { ko: "저장했습니다", en: "Saved" },
  betaTimetableSaving: { ko: "저장 중", en: "Saving" },
  betaTimetableUnsaved: { ko: "저장하지 않은 변경", en: "Unsaved changes" },

  // The dicing mark download, on the layout rules. The file is in the label
  // because the admin's select offers it beside base.gds and the two differ in
  // nothing else a reader of that select can see.
  betaNoticeAttachmentMarkGds: {
    ko: "mark.gds 내려받기",
    en: "The mark.gds download",
  },

  // Unit 238, the pattern preview. The Batch row's own press and the popup it
  // opens, which draws the shapes the beam will write rather than the boxes they
  // sit in.
  betaLoadingPatternPreview: { ko: "패턴 미리보기", en: "Pattern preview" },
  // The select's one option that is not a window letter. Spelled as the owner
  // spelled it rather than translated, because `overview` is the word in the
  // request and the other options are the machine's own letters.
  betaLoadingPreviewOverview: { ko: "overview (카세트 전체)", en: "overview (whole cassette)" },
  betaLoadingPreviewAlt: {
    ko: "각 window 안에서 실제로 노광될 패턴의 모양",
    en: "The shapes that will actually be exposed inside each window",
  },
  // Over a pattern drawn with no layer revealed. The figure cannot say this for
  // itself: an empty place on the drawing is otherwise the same picture as a
  // pattern whose shapes have not arrived, and those are opposite facts.
  betaLoadingPreviewNothingExposed: { ko: "노광 없음", en: "nothing exposed" },
  betaLoadingPreviewCursorInWindow: {
    ko: "커서 위치 Window {window} ({x}, {y}) µm",
    en: "Cursor position Window {window} ({x}, {y}) µm",
  },
  betaLoadingPreviewFetching: {
    ko: "패턴 {count}개의 도형을 불러오는 중입니다. 그때까지는 자리와 크기만 점선으로 표시합니다.",
    en: "Fetching the shapes of {count} patterns. Until they land only the position and the size are drawn, as a dashed box.",
    enOne: "Fetching the shapes of {count} pattern. Until they land only the position and the size are drawn, as a dashed box.",
  },
  betaLoadingPreviewNonePlaced: {
    ko: "이 Batch에는 배치된 패턴이 없습니다. 패턴 목록에서 고른 뒤 window로 끌어다 놓으세요.",
    en: "Nothing is placed in this Batch yet. Pick a pattern from the list and drag it into a window.",
  },
  betaLoadingPreviewNoneInWindow: {
    ko: "이 window에는 노광될 패턴이 없습니다. overview에서 카세트 전체를 확인하세요.",
    en: "Nothing will be exposed in this window. Check the whole cassette on the overview.",
  },

  // Unit 242, the selected Job's exposure time, as unit 247 left it. `그 JobMaker에
  // Job 쪽에 뜨는 노광 관련 잡다한 정보들 없애달라니깐.` The heading, the pattern
  // count and the two Job-scoped refusals went with the breakdown they labelled;
  // the two below survive because the BAND draws them now.
  //
  // Neither is reachable from this page -- `ebeam_jobs` carries a
  // `CHECK (current_na > 0)` and a `CHECK (dose_uc_cm2 > 0)` -- and both are here
  // because the table is keyed on the answer's arms and a missing one is a type
  // error. A hand-edited row is what would print either.
  betaLoadingJobExposureNoCurrent: {
    ko: "current가 0 이하인 Job이 있어 노광 시간을 계산할 수 없습니다. Job 수정에서 고치세요.",
    en: "A Job's current is not positive, so there is no exposure time to compute. Fix it under that Job's pen.",
  },
  betaLoadingJobExposureNoDose: {
    ko: "dose가 0 이하인 Job이 있어 노광 시간을 계산할 수 없습니다. Job 수정에서 고치세요.",
    en: "A Job's dose is not positive, so there is no exposure time to compute. Fix it under that Job's pen.",
  },

  // Unit 243, the Batch's exposure time, as unit 247 left it. The charged Job
  // count, the note about how the minutes are made and the selected Job's whole
  // write-time line were all deleted with the breakdown: `Job 쪽에 뜨는 노광 관련
  // 잡다한 정보들 없애달라니깐.` lib/beta/batch-exposure.ts still computes every
  // one of those figures and its own test still pins them; nothing on the page
  // prints them.
  //
  // The state every Batch is born in. A Batch with no Job and a Batch whose Jobs
  // are all empty are one ask, which is why they are one sentence.
  betaLoadingBatchExposureNoPattern: {
    ko: "이 Batch에는 노광할 패턴이 없습니다. Job을 만들고 패턴 목록에서 골라 window로 끌어다 놓으세요. 목록에서 뺀 패턴은 장비가 쏘지 않으므로 시간에도 세지 않습니다.",
    en: "This Batch has no pattern to write. Add a Job, then pick a pattern from the list and drag it into a window. A pattern taken out of the list is not shot and is not counted here either.",
  },
  betaLoadingBatchExposureNoLayer: {
    ko: "이 Batch의 Job들이 고른 노광 레이어가 모두 정렬 마커나 필드 블록이라 노광할 패턴이 없습니다. 패턴 목록에서 레이어를 다시 고르세요.",
    en: "There is no pattern to write: every layer this Batch's Jobs expose is an align marker or a field block. Pick the layers again from the pattern list.",
  },

  // Unit 245, the Batch line read as a Job row. `이름이랑 카세트는 그냥 뜨게 하고
  // 수정 버튼을 오른쪽에 달아두는 식이 좋을것같아.` One contiguous block at the
  // end, which is where this file takes a feature.
  betaLoadingEditBatch: { ko: "Batch 수정", en: "Edit Batch" },
  /* THE ONE SENTENCE THE WIRE CANNOT SAY, which is `betaLoadingCurrentPositive`'s
     own argument one list up. `rename_loading` takes `z.string().trim().min(1)`,
     so an empty box fails the parse, and a parse failure is one generic
     `bad_request` with no arm to name the box it was about. The name box used to
     commit on blur, where an empty one simply sent nothing and the reader saw
     the stored name come back; behind a 확인 there is a press to refuse and a
     reader owed a reason. */
  betaLoadingNameRequired: {
    ko: "이름을 비워 둘 수 없습니다.",
    en: "A Batch needs a name.",
  },
  /* `betaLoadingBatchExposureUnknown`, `계산 불가 (아래 참고)`, STOOD HERE AND UNIT
     247 DELETED IT. It was what the band said where the minutes would be, and the
     parenthesis pointed at the breakdown in the Job card -- the card the owner's
     `노광 관련 잡다한 정보들 없애달라니깐` emptied. With nothing below to point
     at, a placeholder standing in front of a reason is a line that says only that
     a line is missing, so the row carries the arm's own sentence instead. */

  // Unit 305, the machine registry. `공정 장비 탭을 신설… 11개 공정 기준으로
  // 정리`. One contiguous block at the end, which is where this file takes a
  // feature. The labels are the owner's words.
  betaEquipmentEmpty: {
    ko: "등록된 장비가 없으니 필요한 장비는 관리자에게 등록을 요청하세요.",
    en: "Ask an administrator to register the first machine.",
  },
  betaEquipmentEmptyEdit: {
    ko: "제목 옆 +를 눌러 첫 장비를 등록하세요.",
    en: "Select + beside the heading to add the first machine.",
  },
  betaEquipmentNav: { ko: "공정 장비", en: "Equipment" },
  betaEquipmentAdd: { ko: "장비 추가", en: "Add equipment" },
  betaEquipmentGroupMeasurement: { ko: "측정", en: "Measurement" },
  betaEquipmentFieldGroup: { ko: "공정", en: "Process" },
  betaEquipmentFieldName: { ko: "장비 이름", en: "Equipment name" },
  betaEquipmentFieldInstitution: { ko: "보유 기관", en: "Institution" },
  betaEquipmentFieldInfo: { ko: "정보", en: "Information" },
  betaEquipmentSpec: { ko: "스펙", en: "Specifications" },
  betaEquipmentSpecItem: { ko: "항목", en: "Item" },
  betaEquipmentSpecValue: { ko: "값", en: "Value" },
  betaEquipmentStatus: { ko: "상태", en: "Status" },
  betaEquipmentAvailable: { ko: "사용 가능", en: "Available" },
  betaEquipmentUnavailable: { ko: "사용 불가", en: "Unavailable" },
  betaEquipmentReason: { ko: "사유", en: "Reason" },
  betaEquipmentEdit: { ko: "수정", en: "Edit" },
  betaEquipmentChangeStatus: { ko: "상태 변경", en: "Change status" },
  betaEquipmentDeleteWarning: {
    ko: "장비 정보와 함께 사진과 사용법 PDF도 삭제되며 되돌릴 수 없습니다.",
    en: "Deleting this machine permanently removes its details, photo and PDF manual.",
  },
  betaEquipmentDelete: { ko: "삭제", en: "Delete" },
  betaEquipmentPhotoUpload: { ko: "사진 올리기", en: "Upload photo" },
  betaEquipmentPhotoReplace: { ko: "사진 바꾸기", en: "Replace photo" },
  betaEquipmentPhotoDelete: { ko: "사진 삭제", en: "Delete photo" },
  betaEquipmentManual: { ko: "사용법 PDF", en: "Manual (PDF)" },
  betaEquipmentManualDownload: { ko: "사용법 PDF 내려받기", en: "Download manual (PDF)" },
  betaEquipmentManualUpload: { ko: "사용법 PDF 올리기", en: "Upload manual (PDF)" },
  betaEquipmentManualReplace: { ko: "사용법 PDF 바꾸기", en: "Replace manual (PDF)" },
  betaEquipmentManualDelete: { ko: "사용법 PDF 삭제", en: "Delete manual (PDF)" },
  betaEquipmentFileUploading: { ko: "올리는 중...", en: "Uploading..." },
  betaEquipmentBackAria: { ko: "공정 장비로 돌아가기", en: "Back to equipment" },
  betaErrEquipmentExists: {
    ko: "같은 공정에 같은 기관의 같은 이름 장비가 이미 있습니다.",
    en: "This process already has equipment of that name at that institution.",
  },
  betaErrEquipmentSpecHalfRow: {
    ko: "스펙의 항목과 값을 모두 입력하세요.",
    en: "Fill in both the item and the value of every spec row.",
  },

  // Unit 306, the machine on a flow step.
  betaFlowEquipment: { ko: "장비", en: "Equipment" },
  betaErrEquipmentInUse: {
    ko: "공정 플로우에서 쓰는 장비는 삭제할 수 없습니다.",
    en: "Equipment a process flow uses cannot be deleted.",
  },
  betaErrEquipmentGroupInUse: {
    ko: "공정 플로우에서 쓰는 장비는 다른 공정으로 옮길 수 없습니다.",
    en: "Equipment a process flow uses cannot move to another process.",
  },
  betaErrEquipmentManualUnreadable: {
    ko: "PDF를 읽을 수 없습니다. 확장자가 .pdf이고 내용도 PDF인 파일만 올릴 수 있습니다.",
    en: "That file could not be read as a PDF. The name has to end in .pdf and the bytes have to be a PDF.",
  },
  betaErrEquipmentManualTooLarge: {
    ko: "PDF가 너무 큽니다. 64 MiB까지 올릴 수 있습니다.",
    en: "That PDF is too large. Up to 64 MiB.",
  },

  // Unit 307, what a machine can run and the pane's warning when a step's
  // choices do not fit it.
  betaEquipmentCapabilityRecipe: { ko: "전용 레시피", en: "Dedicated recipes" },
  betaEquipmentNoRestriction: { ko: "제한 없음", en: "No restriction" },
  betaEquipmentMethodUnstated: { ko: "지정 안 함", en: "Not stated" },
  betaEquipmentMetals: { ko: "증착 가능 금속", en: "Depositable metals" },
  betaEquipmentMismatch: { ko: "맞지 않음", en: "Does not fit" },
  betaEquipmentFitRecipeElsewhere: { ko: "이 장비 전용 레시피가 아닙니다", en: "Not a recipe for this equipment" },
  betaEquipmentFitUnsupported: {
    ko: "이 장비가 지원하지 않는 {catalog}: {name}",
    en: "{catalog} this equipment does not support: {name}",
  },
  betaEquipmentFitMethod: {
    ko: "증착 방식이 다릅니다: 장비 {machine} · 레시피 {step}",
    en: "Deposition method differs: equipment {machine} · recipe {step}",
  },

  // Unit 308, slice 3: the 측정 장비 beside a step's 실측값 and each machine's
  // 사용 이력, read off finished flows.
  betaFlowMeasuringEquipment: { ko: "측정 장비", en: "Measuring equipment" },
  betaEquipmentUsage: { ko: "사용 이력", en: "Usage history" },
  betaEquipmentUsageEmpty: { ko: "아직 사용 이력이 없습니다.", en: "No usage yet." },
  // The etcher's 식각 실측 section: every measured etch run on the machine,
  // grouped by recipe and the film it went into, with the lab's fit above each
  // group. 이 값이 있으면 해당 레시피의 resist selectivity와 식각률을 알 수 있음.
  betaEquipmentUsageNote: { ko: "메모", en: "Note" },
  betaEquipmentEtchMeasured: { ko: "식각 실측", en: "Measured etches" },
  betaEquipmentEtchMeasuredNote: {
    ko: "피팅은 막 안에서 멈춘 식각만 씁니다. full etch와 마스크가 다 깎인 기록은 값이 하한이라 피팅에서 빠지고 표에는 남습니다. 다만 공정 운영 권한이 있으면 그래프에서 기록을 직접 넣거나 뺄 수 있고, 그렇게 정한 것이 우선합니다.",
    en: "The fit uses only etches that stopped inside their film. A full etch, or a record whose mask cleared, gives bounds, so it is left out of the fit and kept in the table. Anyone who can operate processes can still put a record in or take it out by hand on the graph, and that choice comes first.",
  },
  betaEquipmentEtchFit: { ko: "피팅", en: "Fit" },
  betaEquipmentEtchFitNone: { ko: "피팅할 기록 없음", en: "nothing to fit" },
  betaEquipmentEtchRecipeValue: { ko: "레시피 값", en: "recipe value" },
  betaEquipmentEtchSelectivityFit: { ko: "선택비 ({mask})", en: "Selectivity ({mask})" },
  betaEquipmentEtchNoRecipe: { ko: "레시피 없음", en: "No recipe" },
  betaEquipmentEtchUnknownFilm: { ko: "막 모름", en: "Film unknown" },
  betaEquipmentEtchSubstrateTop: { ko: "{name} 최상층", en: "top layer of {name}" },
  betaEquipmentEtchDate: { ko: "날짜", en: "Date" },
  betaEquipmentEtchFlow: { ko: "공정 플로우", en: "Flow" },
  betaEquipmentEtchChipSize: { ko: "칩 크기 (mm)", en: "Chip size (mm)" },
  betaEquipmentEtchSubstrate: { ko: "기판", en: "Substrate" },
  betaEquipmentEtchMask: { ko: "마스크", en: "Mask" },
  betaEquipmentEtchFilm: { ko: "식각 막", en: "Etched film" },
  betaEquipmentEtchTime: { ko: "시간 (s)", en: "Time (s)" },
  betaEquipmentEtchBefore: { ko: "strip 전 (nm)", en: "Before strip (nm)" },
  betaEquipmentEtchAfter: { ko: "strip 후 (nm)", en: "After strip (nm)" },
  betaEquipmentEtchRate: { ko: "식각률 (nm/min)", en: "Etch rate (nm/min)" },
  betaEquipmentEtchMaskRate: { ko: "마스크 식각률 (nm/min)", en: "Mask rate (nm/min)" },
  betaEquipmentEtchSelectivity: { ko: "선택비", en: "Selectivity" },
  betaEquipmentEtchNoteColumn: { ko: "비고", en: "Remark" },
  betaEquipmentEtchMaskCleared: { ko: "마스크 소진", en: "mask cleared" },
  betaEquipmentEtchNoResult: { ko: "계산 불가", en: "not computable" },
  betaEquipmentEtchTakenOut: { ko: "피팅 제외", en: "taken out of the fit" },
  betaEquipmentEtchPutIn: { ko: "피팅 포함", en: "put in the fit" },
  // Its graph, in each group with a time and a depth to draw.
  betaEquipmentEtchGraph: { ko: "식각 시간에 따른 깊이", en: "Depth against etch time" },
  betaEquipmentEtchGraphTime: { ko: "식각 시간 (s)", en: "Etch time (s)" },
  betaEquipmentEtchGraphDepth: { ko: "깊이 (nm)", en: "Depth (nm)" },
  betaEquipmentEtchInFit: { ko: "피팅에 쓴 기록", en: "In the fit" },
  betaEquipmentEtchLeftOut: { ko: "피팅에서 뺀 기록", en: "Left out of the fit" },
  // An equipment editor's press on a point of it.
  betaEquipmentEtchPressNote: {
    ko: "점을 누르면 그 기록을 피팅에 넣거나 뺄 수 있습니다.",
    en: "Press a point to put its record in the fit or take it out.",
  },
  betaEquipmentEtchPressed: { ko: "누른 점의 기록", en: "Records at the pressed point" },
  betaEquipmentEtchUseInFit: { ko: "피팅에 넣기", en: "Use in the fit" },
  // The time for a depth, under it.
  betaEquipmentEtchTargetDepth: { ko: "목표 깊이 (nm)", en: "Target depth (nm)" },
  betaEquipmentEtchTimeAsk: {
    ko: "목표 깊이를 적으면 식각 시간을 계산합니다.",
    en: "Type a depth to get the etch time.",
  },
  betaEquipmentEtchTimeAnswer: { ko: "식각 시간", en: "Etch time" },
  // {span} is the shortest to the longest time in the fit, with its unit.
  betaEquipmentEtchTimeOutside: {
    ko: "피팅에 쓴 기록은 {span}입니다. 이 시간은 그 밖이라 오차가 더 클 수 있습니다.",
    en: "The etches in the fit ran {span}. This time is outside that, so it may be further off.",
  },
  betaEquipmentNoRecipe: { ko: "없음", en: "None" },

  // Units 309 and 320: a flow's tags, which are what research projects become,
  // and the listing's search by them.
  betaChipTag: { ko: "태그", en: "Tag" },
  betaChipTagAdd: { ko: "+태그추가", en: "+Add tag" },
  betaChipTagRemove: { ko: "태그 빼기", en: "Remove tag" },
  betaChipTagSearchLabel: { ko: "태그 검색", en: "Search tags" },
  betaChipTagSearchEmpty: { ko: "검색 결과 없음", en: "No matches" },

  // Unit 326: the listing's three orders, and a closed flow's line under its chain.
  betaChipsSortCreated: { ko: "만든 날짜순", en: "Created" },
  betaChipsSortUpdated: { ko: "수정 날짜순", en: "Modified" },
  betaChipsSortName: { ko: "이름순", en: "Name" },
  betaChipsSortAsc: { ko: "오름차순", en: "ascending" },
  betaChipsSortDesc: { ko: "내림차순", en: "descending" },
  betaChipsChipMade: { ko: "칩 제작 완료", en: "Chip complete" },
  // Unit 342: the same line on a flow marked to the end and not closed. Both
  // are the owner's own words.
  betaChipsCloseHeld: { ko: "완료 보류됨", en: "Closing on hold" },
  betaChipsCloseHeldPress: { ko: "완료 처리", en: "Close" },

  // Unit 311: 다음 런으로 미루기 chooses which flows move.
  betaSlotsDeferPickAll: { ko: "전체 선택", en: "Select all" },

  // Unit 322: what a machine takes and who may run it, and where to look one up.
  betaEquipmentDirectUse: { ko: "직접사용 가능", en: "Direct use" },
  betaEquipmentSampleSize: { ko: "대응 가능 사이즈", en: "Sample sizes" },
  betaEquipmentSizePiece: { ko: "조각시편", en: "Pieces" },
  betaEquipmentSize4in: { ko: "4인치", en: "4 inch" },
  betaEquipmentSize6in: { ko: "6인치", en: "6 inch" },
  betaEquipmentSize8in: { ko: "8인치", en: "8 inch" },
  betaEquipmentSize12in: { ko: "12인치", en: "12 inch" },
  betaEquipmentSubstrates: { ko: "대응 가능 기판", en: "Substrates" },
  betaEquipmentSubstrateGlass: { ko: "Glass", en: "Glass" },
  betaEquipmentSubstrateSapphire: { ko: "Sapphire", en: "Sapphire" },
  betaEquipmentSubstrateSilicon: { ko: "Silicon", en: "Silicon" },
  betaEquipmentEtchMaterials: { ko: "식각 가능 물질", en: "Etchable materials" },
  // Unit 327: the list as process tabs and machine cards.
  betaEquipmentTabs: { ko: "공정별 장비", en: "Equipment by process" },
  betaEquipmentNoPhoto: { ko: "사진 없음", en: "No photo" },
  betaEquipmentSpecMain: { ko: "카드에 표시", en: "Show on card" },
  betaEquipmentSpecMainLimit: {
    ko: "목록의 카드에는 스펙을 {max}개까지 표시합니다.",
    en: "A card in the list shows up to {max} specifications.",
  },
  betaEquipmentGuide: { ko: "공정 장비 알아보는 법", en: "How to look up equipment" },
  betaEquipmentGuideLead: {
    ko: "장비 정보는 아래 사이트에서 장비 이름이나 공정으로 검색하면 찾을 수 있습니다.",
    en: "Search the sites below by equipment name or process to find equipment information.",
  },
  betaEquipmentGuideNnfc: { ko: "NNFC 보유장비 및 담당자", en: "NNFC 보유장비 및 담당자" },
  betaEquipmentGuideKanc: { ko: "KANC 장비안내", en: "KANC 장비안내" },
  betaEquipmentGuideMoafab: { ko: "모아팹", en: "모아팹" },
  betaEquipmentGuideZeus: {
    ko: "ZEUS (국가연구시설장비 종합정보시스템)",
    en: "ZEUS (국가연구시설장비 종합정보시스템)",
  },
  betaEquipmentGuideCompanies: {
    ko: "공공기관이 아닌 기업체 장비는 따로 검색해서 찾아야 합니다.",
    en: "Equipment at companies rather than public institutions has to be searched for separately.",
  },
  // Flow share: the 링크 공유 press on a flow's page, its popup, the mark on 내 공정
  // and the page the link opens. {days} is FLOW_SHARE_DAYS and {when} the moment
  // the link ends.
  betaShareOpen: { ko: "링크 공유", en: "Share link" },
  betaShareHeading: { ko: "읽기 전용 링크로 공유", en: "Share a read-only link" },
  betaShareScope: {
    ko: "이 플로우의 최신 계획값, 장비, 메모, 진행 상황, 실측값과 레이아웃 미리보기를 볼 수 있습니다. GDS 원본, 다이싱 의뢰서, 모의 Job, 다른 공정은 공유하지 않습니다.",
    en: "Viewers can see the latest plans, equipment, notes, progress, measurements and layout preview. The GDS file, dicing request, mock Jobs and other flows stay private.",
  },
  betaShareNeeds: {
    ko: "공용 비밀번호와 승인된 계정이 필요합니다. 링크는 {days}일 동안 유효합니다.",
    en: "Viewers need the shared password and an approved account. The link expires in {days} days.",
  },
  betaShareReading: { ko: "공유 링크를 확인하는 중...", en: "Checking the link..." },
  betaShareReadAgain: { ko: "다시 확인", en: "Check again" },
  betaShareMake: { ko: "링크 만들기", en: "Create link" },
  betaShareMaking: { ko: "만드는 중...", en: "Creating..." },
  betaShareLink: { ko: "공유 링크", en: "Share link" },
  betaShareCopy: { ko: "링크 복사", en: "Copy link" },
  betaShareCopied: { ko: "링크를 복사했습니다.", en: "Link copied." },
  betaShareCopyBlocked: {
    ko: "복사가 차단됐습니다. 선택한 주소를 직접 복사하세요.",
    en: "Your browser blocked copying. Copy the selected address manually.",
  },
  betaShareEnds: { ko: "{when}까지 유효합니다.", en: "Expires {when}." },
  betaShareStop: { ko: "공유 중단", en: "Stop sharing" },
  betaShareStopping: { ko: "중단하는 중...", en: "Stopping..." },
  betaShareStopSays: {
    ko: "공유를 중단하면 링크가 바로 닫힙니다. 다시 공유하면 새 링크가 생깁니다.",
    en: "Stopping disables this link immediately. Sharing again creates a new link.",
  },
  betaShareStopped: { ko: "공유를 중단했습니다.", en: "Sharing stopped." },
  betaShareChanged: {
    ko: "다른 창에서 새 링크가 만들어져 중단하지 않았습니다. 아래는 새 링크입니다.",
    en: "Another window created a new link. It is still active and appears below.",
  },
  betaShareUnsaved: {
    ko: "아직 저장되지 않은 값이 있습니다. 저장한 내용만 공유합니다.",
    en: "Some changes are unsaved. Only saved values are shared.",
  },
  betaShareMark: { ko: "공유 중", en: "shared" },
  betaShareReadOnly: { ko: "공유받은 공정 플로우 · 읽기 전용", en: "Shared process flow · Read only" },
  betaShareOwner: { ko: "공유한 사람", en: "Shared by" },
  betaShareMode: { ko: "전자빔 공정", en: "E-beam work" },
  betaShareSubstrate: { ko: "기판", en: "Substrate" },
  betaShareLinkEnds: { ko: "링크 만료", en: "Expires" },
  betaShareFlowHeading: { ko: "공정 플로우", en: "Process flow" },
  betaShareClosedHeading: { ko: "열 수 없는 링크입니다", en: "Link unavailable" },
  betaShareClosedReason: {
    ko: "링크를 보낸 분에게 새 링크를 받으세요.",
    en: "Ask the person who sent it for a new one.",
  },
  // The first-use guides. lib/beta/guides.ts says which card each line is on.
  betaGuideChips: { ko: "내 공정 안내", en: "My process guide" },
  betaGuideLayouts: { ko: "내 레이아웃 안내", en: "My layouts guide" },
  betaGuideSlots: { ko: "공정 슬롯 안내", en: "Process slots guide" },
  betaGuideLoadings: { ko: "모의 JobMaker 안내", en: "Mock JobMaker guide" },
  betaGuideBack: { ko: "이전", en: "Back" },
  betaGuideNext: { ko: "다음", en: "Next" },
  betaGuideDone: { ko: "알겠습니다", en: "Got it" },
  // Paired quotes identify the control to emphasise, wherever it falls in the translation.
  betaGuideChipsStart: { ko: "칩마다 공정 순서를 계획하세요", en: "Plan the process for each chip" },
  betaGuideChipsStartWho: {
    ko: "칩을 만들 때 전자빔 공정을 누가 맡을지 고르세요.",
    en: "Choose who will run the e-beam process.",
  },
  betaGuideChipsStartNoFile: {
    ko: "파일이 아직 없다면 ‘레이아웃 없음’으로 시작하세요.",
    en: "If your file isn’t ready, start with “No layout”.",
  },
  betaGuideChipsFlow: { ko: "기본 순서부터 불러오세요", en: "Start with the standard flow" },
  betaGuideChipsFlowGenerate: {
    ko: "빈 플로우에서 ‘추천 공정 생성’을 누르면 스텝이 순서대로 채워집니다.",
    en: "In an empty flow, select “Generate the flow” to add the steps in order.",
  },
  betaGuideChipsFlowSaves: {
    ko: "스텝을 열고 값을 바꾸면 자동으로 저장됩니다.",
    en: "Changes to a step’s settings are saved automatically.",
  },
  betaGuideChipsProgress: { ko: "완료한 스텝과 실측값을 기록하세요", en: "Record progress and measurements" },
  betaGuideChipsMark: {
    ko: "목록에서 마친 스텝의 점을 누르면 그 스텝까지 완료로 표시됩니다.",
    en: "In the list, select a step’s dot to mark it and all earlier steps as done.",
  },
  betaGuideChipsMeasure: {
    ko: "식각이나 CVD처럼 측정하는 스텝은 완료하면 ‘실측’ 칸이 열립니다.",
    en: "Steps you measure, such as etching or CVD, show a “Measured” section once they’re done.",
  },
  betaGuideChipsFinish: {
    ko: "마지막 스텝까지 마치면 ‘공정 최종 완료’로 마무리하세요.",
    en: "After the last step, select “Close the flow” to finish.",
  },
  // Administrators edit the rules in the notices. Point to the current text.
  betaGuideLayoutsRules: { ko: "레이아웃 디자인 규약을 꼭 지켜 주세요", en: "Follow the layout design rules" },
  betaGuideLayoutsRulesRead: {
    ko: "그리기 전에 목록 제목 아래 ‘레이아웃 디자인 규약’을 읽어 보세요.",
    en: "Before you draw, read “Layout design rules” below the list heading.",
  },
  betaGuideLayoutsRulesRequired: {
    ko: "규약을 지키지 않은 레이아웃은 담당자가 전자빔 공정을 진행하지 않습니다.",
    en: "The process manager won’t run the e-beam process if your layout breaks the rules.",
  },
  betaGuideLayoutsUpload: { ko: "레이아웃을 올려 노광 시간을 가늠하세요", en: "Upload a layout to estimate exposure time" },
  betaGuideLayoutsUploadAnalysis: {
    ko: "파일을 고르면 업로드와 분석이 바로 시작됩니다.",
    en: "Choosing a file starts the upload and analysis.",
  },
  betaGuideLayoutsUploadTools: {
    ko: "분석이 끝나면 이름 옆 ⁝ 메뉴에서 ‘노광 시간 계산’을 열어 보세요.",
    en: "Once it’s ready, open the ⁝ menu beside the file name and select “Estimate exposure time”.",
  },
  betaGuideLayoutsMarks: { ko: "정렬 노광에는 정렬 마크를 넣으세요", en: "Add marks for aligned exposure" },
  betaGuideLayoutsMarksAdd: {
    ko: "이름 옆 ⁝ 메뉴에서 ‘정렬 마크 추가’를 열고 마크 두 개 이상의 중심 좌표를 입력하세요.",
    en: "Open “Add alignment marks” from the ⁝ menu beside the file name. Enter at least two mark centres.",
  },
  betaGuideLayoutsMarksChoose: {
    ko: "마크를 넣은 새 레이아웃이 목록에 생깁니다. 칩에는 이 레이아웃을 고르세요.",
    en: "A new layout with the marks appears in your list. Choose it for the chip.",
  },
  betaGuideLayoutsMarksStep: {
    ko: "전자빔 스텝에도 같은 좌표를 적어 주세요.",
    en: "Enter the same coordinates on the e-beam step.",
  },
  betaGuideSlotsCalendar: { ko: "예약할 수 있는 공정 날짜를 찾으세요", en: "Find an open process slot" },
  betaGuideSlotsCalendarDay: {
    ko: "공정 이름이나 막대가 표시된 날짜를 누르면 접수 조건이 보입니다.",
    en: "Select a date marked with a process name or a bar to see the slot details.",
  },
  betaGuideSlotsCalendarStep: {
    ko: "예약하려면 ‘내 공정’에서 해당 스텝을 여세요.",
    en: "To book it, open the matching step in “My process”.",
  },
  betaGuideSlotsBook: { ko: "날짜를 고른 뒤 예약을 마쳐 주세요", en: "Finish your booking" },
  betaGuideSlotsBookPick: {
    ko: "‘슬롯 고르기’에서 날짜를 고르고 ‘확인’을 누르세요.",
    en: "Open “Pick a slot”, choose a date and select “Confirm”.",
  },
  betaGuideSlotsBookFinish: {
    ko: "조건이 맞으면 ‘이 슬롯에 예약’을 눌러야 예약이 끝납니다.",
    en: "If you meet the requirements, select “Book into this slot” to finish.",
  },
  betaGuideLoadingsJob: { ko: "전자빔 노광을 미리 연습하세요", en: "Rehearse an e-beam exposure" },
  betaGuideLoadingsPractice: {
    ko: "여기서 만든 Job은 실제 장비로 전송되지 않습니다.",
    en: "Jobs you create here are never sent to the machine.",
  },
  betaGuideLoadingsJobAdd: { ko: "새 Batch에서 ‘Job 추가’를 누르세요.", en: "In a new Batch, select “Add Job”." },
  betaGuideLoadingsJobMarkers: {
    ko: "정렬 마커의 길이와 폭, P와 Q의 좌표를 채우면 ‘확인’을 누를 수 있습니다.",
    en: "Enter the marker length and width and the coordinates of P and Q to enable “Confirm”.",
  },
  betaGuideLoadingsPattern: { ko: "내 레이아웃을 패턴으로 쓰세요", en: "Use your layout as a pattern" },
  betaGuideLoadingsPatternImport: {
    ko: "‘패턴 불러오기’에서 ‘내 패턴 가져오기’를 누르세요.",
    en: "Open “Load a pattern” and select “Import my pattern”.",
  },
  betaGuideLoadingsPatternLayers: {
    ko: "레이아웃을 고른 뒤 노광할 레이어를 지정하세요.",
    en: "Choose your layout, then select the layers to expose.",
  },
  betaGuideSuggested: { ko: "노광 연습용 추천 Job을 확인하세요", en: "Review your suggested practice Job" },
  betaGuideSuggestedJob: { ko: "Job에서 빔 전류와 도즈를 확인하세요.", en: "Check the beam current and dose under Jobs." },
  betaGuideSuggestedPatterns: {
    ko: "패턴 목록에는 노광할 레이어가 표시됩니다.",
    en: "Look under Patterns to see which layers will be exposed.",
  },

  // The three PDF downloads: a flow's own, a slot's e-beam Jobs and one Batch.
  // Everything the documents say that no screen already has a word for is here;
  // the rest is printed out of the key the screen itself uses, so the paper and
  // the page cannot come to call one thing two names. Screens: FlowEditor's
  // head, the slot page under the holdings, and the 모의 JobMaker's Batch line.
  betaPdfDownload: { ko: "플로우 PDF", en: "Flow PDF" },
  betaPdfSave: { ko: "PDF 받기", en: "Download PDF" },
  betaPdfBatch: { ko: "Batch PDF", en: "Batch PDF" },
  betaPdfDownloadJobs: { ko: "슬롯 Job PDF", en: "Slot Jobs PDF" },
  betaPdfMaking: { ko: "만드는 중...", en: "Making..." },
  betaPdfFailed: {
    ko: "PDF를 만들지 못했습니다. 잠시 뒤 다시 눌러 주세요.",
    en: "The PDF could not be made. Try again in a moment.",
  },
  betaPdfOffline: {
    ko: "서버에 연결하지 못했습니다. 연결을 확인하고 다시 눌러 주세요.",
    en: "The server could not be reached. Check your connection and try again.",
  },
  betaPdfUnsaved: {
    ko: "아직 저장되지 않은 값이 있습니다. 저장된 뒤 다시 받아 주세요.",
    en: "Some values are not saved yet. Try again once they are.",
  },
  betaPdfIncludeJobs: { ko: "저장된 전자빔 Job 포함", en: "Include saved e-beam Jobs" },
  betaPdfSlotNoBatch: {
    ko: "아직 저장된 Job이 없습니다. ‘모의 JobMaker’를 누르면 이 슬롯의 추천 Job을 만들 수 있습니다.",
    en: "No Job is saved yet. Select “Mock JobMaker” to make this slot's suggested Jobs.",
  },
  betaPdfFlowName: { ko: "공정 플로우", en: "process flow" },
  betaPdfMadeOn: { ko: "만든 날짜", en: "Made on" },
  betaPdfOwner: { ko: "소유자", en: "Owner" },
  betaPdfMode: { ko: "전자빔 공정", en: "E-beam work" },
  betaPdfChipSize: { ko: "칩 크기", en: "Chip size" },
  betaPdfTags: { ko: "태그", en: "Tags" },
  betaPdfDoneOf: { ko: "{total}개 스텝 중 {done}개 완료", en: "{done} of {total} steps done" },
  betaPdfStepList: { ko: "스텝 목록", en: "Steps" },
  betaPdfNumber: { ko: "번호", en: "No." },
  betaPdfDone: { ko: "완료", en: "Done" },
  betaPdfStepType: { ko: "종류", en: "Type" },
  betaPdfSummary: { ko: "핵심", en: "Summary" },
  betaPdfStepsInFull: { ko: "스텝별 파라미터", en: "Step parameters" },
  betaPdfNote: { ko: "메모", en: "Note" },
  betaPdfBookedSlot: { ko: "예약한 슬롯", en: "Booked slot" },
  betaPdfSavedJobs: { ko: "저장된 Job", en: "Saved Jobs" },
  betaPdfMark: { ko: "마크", en: "Mark" },
  betaPdfCassette: { ko: "카세트", en: "Cassette" },
  betaPdfSlotCurrent: { ko: "슬롯 빔 전류", en: "Slot beam current" },
  betaPdfCurrent: { ko: "전류", en: "Current" },
  betaPdfCentreXMm: { ko: "중심 X (mm)", en: "Centre X (mm)" },
  betaPdfCentreXUm: { ko: "중심 X (µm)", en: "Centre X (µm)" },
  betaPdfCentreYUm: { ko: "중심 Y (µm)", en: "Centre Y (µm)" },
  betaPdfThicknessUm: { ko: "기판 두께 (µm)", en: "Substrate thickness (µm)" },
  betaPdfUnknown: { ko: "모름", en: "unknown" },
  betaPdfLetter: { ko: "글자", en: "Letter" },
  betaPdfFileName: { ko: "파일 이름", en: "File name" },
  betaPdfNoLayout: { ko: "레이아웃 없음", en: "no layout" },
  betaPdfRegionSize: { ko: "영역 크기 (µm)", en: "Region size (µm)" },
  betaPdfRegionCentre: { ko: "영역 중심 (µm)", en: "Region centre (µm)" },
  betaPdfPatternOrigin: { ko: "어느 칩의 패턴", en: "Pattern of" },
  betaPdfOwnUpload: { ko: "올린 레이아웃", en: "uploaded layout" },
  betaPdfNthStep: { ko: "{n}번째 스텝", en: "step {n}" },
  betaPdfPatternsNone: { ko: "불러온 패턴이 없습니다.", en: "No patterns loaded." },
  betaPdfMarker: { ko: "마커", en: "Marker" },
  betaPdfMarkerArm: { ko: "마커 길이", en: "Marker arm" },
  betaPdfMarkerWidth: { ko: "마커 폭", en: "Marker width" },
  betaPdfMarkArm: { ko: "길이", en: "arm" },
  betaPdfMarkWidth: { ko: "폭", en: "width" },
  betaPdfChipMarks: { ko: "칩 마크 (배치 중심 기준, µm)", en: "Chip marks (from the placement's centre, µm)" },
  betaPdfFigureKey: {
    ko: "회색은 칩, 글자가 있는 테두리는 그 패턴이 불러올 영역, 십자는 마커입니다. 원점 (0, 0)은 window 중심이고 X는 오른쪽, Y는 위쪽이 +입니다.",
    en: "Grey is a chip, an outline with a letter is the region that pattern loads and a cross is a marker. The origin (0, 0) is the window's centre; X grows to the right and Y upward.",
  },
  betaPdfOffFigure: {
    ko: "window에서 너무 멀어 그림에 없는 배치: {placements}. 좌표는 아래 Job 표에 있습니다.",
    en: "Placements too far from the window to be drawn: {placements}. Their coordinates are in the Job tables below.",
  },
  betaPdfUnnamedPattern: { ko: "(지금 확인할 수 없는 패턴)", en: "(a pattern not readable now)" },
  betaPdfUnnamedPlacements: {
    ko: "지금 확인할 수 없는 패턴의 배치: {count}개. 글자와 크기를 알 수 없어 그림에는 없고 Job 표에 좌표만 있습니다.",
    en: "Placements of a pattern that is not readable now: {count}. Its letter and size are not known, so they are not drawn; the Job tables hold their coordinates.",
  },
  betaPdfNotRequestedPlacing: { ko: "지금 이 슬롯의 의뢰가 아닙니다", en: "not a request of this slot now" },
  betaPdfNotRequestedLetters: {
    ko: "지금 이 슬롯의 의뢰가 아닌 패턴이 놓여 있습니다: {letters}. 노광하기 전에 확인해 주세요.",
    en: "Patterns placed here that are not requests of this slot now: {letters}. Check before exposing them.",
  },
  betaPdfOffWindowPlacing: { ko: "window 밖", en: "outside the window" },
  betaPdfOffChipPlacing: { ko: "칩 밖", en: "off the chips" },
  betaPdfOffWindowPlacements: {
    ko: "window 밖에 놓인 패턴이 있습니다: {placements}. 노광하기 전에 확인해 주세요.",
    en: "Patterns are placed outside the window: {placements}. Check before exposing them.",
  },
  betaPdfOffChipPlacements: {
    ko: "칩 밖에 놓인 패턴이 있습니다: {placements}. 노광하기 전에 확인해 주세요.",
    en: "Patterns are placed off every chip in the window: {placements}. Check before exposing them.",
  },
  betaPdfPatternNotInFile: {
    ko: "패턴 {letter}: 지금 파일에 없는 레이어를 고르고 있습니다({layers}). 파일에 없는 레이어는 노광되지 않습니다.",
    en: "Pattern {letter} chooses layers that are not in the file now ({layers}). A layer that is not in the file is not exposed.",
  },
  betaPdfNoLayer: { ko: "없음", en: "none" },
  betaPdfLayerNotInFile: { ko: "파일에 없음", en: "not in the file" },
  betaPdfLayerNeverWritten: { ko: "노광하지 않음", en: "never exposed" },
  betaPdfProcess: { ko: "공정", en: "Process" },
  betaPdfLayoutRules: { ko: "레이아웃 규약", en: "Layout rules" },
  betaPdfSavedBatches: { ko: "저장된 Batch", en: "Saved Batches" },
  betaPdfRequests: { ko: "의뢰", en: "Requests" },
  betaPdfChip: { ko: "칩", en: "Chip" },
  betaPdfStep: { ko: "스텝", en: "Step" },
  betaPdfReserved: { ko: "예약 (분)", en: "Booked (min)" },
  betaPdfDoseAndLayers: { ko: "도즈와 노광 레이어", en: "Dose and layers" },
  betaPdfAllPlaced: {
    ko: "의뢰한 노광이 모두 아래 Batch에 놓여 있습니다.",
    en: "Every requested exposure is placed in the Batches below.",
  },
  betaPdfChecks: {
    ko: "이 문서대로 노광하기 전에 확인할 것이 {count}건 있습니다: {kinds}.",
    en: "{count} to check before working from this document: {kinds}.",
  },
  betaPdfChecksGoOn: { ko: "목록은 다음 쪽으로 이어집니다.", en: "The list continues on the next page." },
  betaPdfCheckState: { ko: "상태", en: "Status" },
  betaPdfCheckWhat: { ko: "내용", en: "What" },
  betaPdfStateMissing: { ko: "빠짐", en: "Not placed" },
  betaPdfStateUnsure: { ko: "확인 필요", en: "Unclear" },
  betaPdfStateNotInFile: { ko: "파일에 없는 레이어", en: "Layer not in the file" },
  betaPdfStateNeverWritten: { ko: "노광하지 않는 레이어", en: "Layer never exposed" },
  betaPdfStateNotRequested: { ko: "이 슬롯의 의뢰 아님", en: "Not a request of this slot" },
  betaPdfStateUnnamed: { ko: "확인할 수 없는 패턴", en: "Pattern not readable" },
  betaPdfDoubtWhose: {
    ko: "놓인 횟수나 도즈가 의뢰와 달라 어느 의뢰의 것인지 알 수 없음",
    en: "the Jobs differ from these requests in number or dose, so which of them is placed is not known",
  },
  betaPdfDoubtRegion: {
    ko: "불러온 영역이 이 레이어를 다 담지 않음",
    en: "the loaded region does not hold all of this layer",
  },
  betaPdfDoubtOffWindow: { ko: "패턴이 window 밖에 놓임", en: "the pattern is placed outside the window" },
  betaPdfDoubtOffChip: { ko: "패턴이 칩 밖에 놓임", en: "the pattern is placed off every chip in the window" },
  betaPdfDoubtUnmeasured: { ko: "레이아웃의 레이어를 알 수 없음", en: "the layout's layers are not known" },
  betaPdfDoubtNoLayer: { ko: "파일에 노광할 레이어가 없음", en: "the file holds no layer to expose" },
  betaPdfDoubtNoDose: { ko: "의뢰에 도즈가 없음", en: "the request names no dose" },
  betaPdfPatternLetter: { ko: "패턴 {letter}", en: "pattern {letter}" },
  betaPdfPlacingsOfJob: { ko: "{job}: {count}개", en: "{job}: {count}" },
  betaPdfUnplacedWhole: { ko: "스텝 전체", en: "the whole step" },
  // ── 플로우 파일 (flow-file) ────────────────────────────────────────────────
  // Everything the flow file says: its two dialogs, the problems a file is
  // refused for, and the guide an assistant reads. `{...}` is filled by
  // lib/beta/flow-file-says.ts.
  betaFlowFileMarkP: { ko: "마크 P", en: "Mark P" },
  betaFlowFileMarkQ: { ko: "마크 Q", en: "Mark Q" },
  betaFlowFileMarkR: { ko: "마크 R", en: "Mark R" },
  betaFlowFileMarkS: { ko: "마크 S", en: "Mark S" },
  betaFlowFileMarkX: { ko: "X 좌표 (µm)", en: "X (µm)" },
  betaFlowFileMarkY: { ko: "Y 좌표 (µm)", en: "Y (µm)" },
  // What the keys outside a step's own parameters are called.
  betaFlowFileKeyFormat: { ko: "형식 이름", en: "Format" },
  betaFlowFileKeyVersion: { ko: "형식 판 번호", en: "Format version" },
  betaFlowFileKeyName: { ko: "플로우 이름", en: "Flow name" },
  betaFlowFileKeyEbeam: { ko: "전자빔 노광 방식", en: "Who runs the e-beam" },
  betaFlowFileKeySubstrate: { ko: "기판", en: "Substrate" },
  betaFlowFileKeyLayout: { ko: "레이아웃 파일 이름", en: "Layout file name" },
  betaFlowFileKeyTags: { ko: "태그", en: "Tags" },
  betaFlowFileKeySteps: { ko: "스텝", en: "Steps" },
  betaFlowFileKeyType: { ko: "스텝 종류", en: "Step type" },
  betaFlowFileKeyNote: { ko: "메모", en: "Note" },
  betaFlowFileKeyEquipment: { ko: "장비", en: "Equipment" },
  betaFlowFileKeyMaterials: { ko: "레시피와 재료", en: "Recipe and materials" },
  betaFlowFileKeyParams: { ko: "파라미터", en: "Parameters" },
  // Where a problem is.
  betaFlowFileWhereFile: { ko: "파일 전체", en: "The file" },
  betaFlowFileWhereLine: { ko: "{line}번째 줄", en: "Line {line}" },
  betaFlowFileWhereStep: { ko: "{n}번째 스텝({process})", en: "Step {n} ({process})" },
  betaFlowFileWhereStepUnknown: { ko: "{n}번째 스텝", en: "Step {n}" },
  // A text that is not JSON.
  betaFlowFileJsonEmpty: { ko: "내용이 비어 있습니다", en: "There is nothing in it" },
  betaFlowFileJsonNotJson: { ko: "JSON은 {로 시작해야 합니다", en: "JSON has to begin with {" },
  betaFlowFileJsonCutOff: { ko: "글이 중간에서 끊겼습니다. 닫히지 않은 괄호나 따옴표가 있습니다", en: "The text stops partway. A bracket or a quote is never closed" },
  betaFlowFileJsonTrailingComma: { ko: "마지막 항목 뒤에는 쉼표를 쓰지 않습니다", en: "There is a comma after the last item" },
  betaFlowFileJsonMissingComma: { ko: "항목 사이에 쉼표가 빠졌습니다", en: "A comma is missing between two items" },
  betaFlowFileJsonMissingColon: { ko: "열쇠 뒤에 쌍점(:)이 빠졌습니다", en: "A colon is missing after a key" },
  betaFlowFileJsonComment: { ko: "JSON에는 주석을 쓸 수 없습니다", en: "JSON cannot hold a comment" },
  betaFlowFileJsonWrongQuote: { ko: "큰따옴표(\")로 감싸야 합니다", en: "It has to be in straight double quotes (\")" },
  betaFlowFileJsonBadText: { ko: "따옴표 안에 쓸 수 없는 글자가 있습니다. 줄바꿈은 \\n으로 적습니다", en: "The text in quotes holds a character JSON does not allow. Write a line break as \\n" },
  betaFlowFileJsonBadNumber: { ko: "숫자를 읽을 수 없습니다", en: "The number cannot be read" },
  betaFlowFileJsonAfterEnd: { ko: "JSON이 끝난 뒤에 다른 글이 있습니다", en: "There is more text after the JSON ends" },
  betaFlowFileJsonTooDeep: { ko: "괄호가 너무 깊게 겹쳤습니다", en: "The brackets are nested too deep" },
  betaFlowFileJsonSeveralFiles: { ko: "파일이 둘 이상 들어 있습니다. 하나만 남깁니다", en: "There is more than one file in it. Leave only one" },
  betaFlowFileJsonUnexpected: { ko: "JSON으로 읽을 수 없습니다", en: "This is not JSON" },
  // A value that is not what its key takes. `{rule}` is one of the rules below.
  betaFlowFileTooBig: { ko: "파일은 {max}까지 넣을 수 있습니다", en: "A file can be at most {max}" },
  betaFlowFileMustBe: { ko: "{rule}여야 합니다", en: "This has to be {rule}" },
  betaFlowFileMustBeIn: { ko: "{rule}여야 합니다 ({bounds})", en: "This has to be {rule} ({bounds})" },
  // The same two after a noun that closes on a consonant, 목록이어야. English asks nothing of it.
  betaFlowFileMustBeClosed: { ko: "{rule}이어야 합니다", en: "This has to be {rule}" },
  betaFlowFileMustBeInClosed: { ko: "{rule}이어야 합니다 ({bounds})", en: "This has to be {rule} ({bounds})" },
  betaFlowFileRuleFigure: { ko: "숫자", en: "a number" },
  betaFlowFileRuleWhole: { ko: "정수", en: "a whole number" },
  betaFlowFileRuleText: { ko: "글", en: "text" },
  betaFlowFileRuleFlag: { ko: "true 또는 false", en: "true or false" },
  betaFlowFileRuleName: { ko: "이름을 적은 글", en: "a name, as text" },
  betaFlowFileRuleLayer: { ko: "\"1/0\" 같은 레이어/데이터타입", en: "a layer/datatype such as \"1/0\"" },
  betaFlowFileRuleList: { ko: "[ ] 목록", en: "a [ ] list" },
  betaFlowFileRuleGroup: { ko: "{ } 묶음", en: "a { } group" },
  betaFlowFileBoundOver: { ko: "{at}보다 큼", en: "over {at}" },
  betaFlowFileBoundFrom: { ko: "{at} 이상", en: "{at} or more" },
  betaFlowFileBoundTo: { ko: "{at} 이하", en: "{at} or less" },
  betaFlowFileBoundItems: { ko: "{min}~{max}개", en: "{min} to {max} items" },
  betaFlowFileBoundLayer: { ko: "두 수 모두 0~{max}", en: "both numbers 0 to {max}" },
  betaFlowFileBoundLetters: { ko: "{max}자까지", en: "up to {max} characters" },
  betaFlowFileMustPick: { ko: "다음 중 하나여야 합니다: {values}", en: "This has to be one of: {values}" },
  betaFlowFileMissing: { ko: "꼭 적어야 합니다", en: "This has to be there" },
  betaFlowFileBlankText: { ko: "빈 글은 쓸 수 없습니다", en: "This cannot be blank" },
  betaFlowFileTextLong: { ko: "{max}자까지 쓸 수 있습니다", en: "This can be at most {max} characters" },
  betaFlowFileListShort: { ko: "하나 이상 적거나 열쇠를 지웁니다", en: "Write at least one, or take the key out" },
  betaFlowFileLayersShort: {
    ko: "레이어를 하나 이상 적습니다. 열쇠를 지우면 전체 패턴 레이어에 쏩니다",
    en: "Write at least one layer. With the key taken out, every pattern layer is exposed",
  },
  betaFlowFileLayerLocked: {
    ko: "필드 블록 레이어라 노광할 수 없습니다",
    en: "This is the field-block layer, which cannot be exposed",
  },
  betaFlowFileLayerRepeated: {
    ko: "한 번의 노광에 같은 레이어를 두 번 적었습니다. 하나만 남깁니다",
    en: "One exposure names this layer twice. Leave one",
  },
  betaFlowFileHalfLetter: {
    ko: "깨진 글자가 들어 있습니다. 그 글자를 다시 적습니다",
    en: "This holds a broken character. Type that character again",
  },
  betaFlowFileNumberUnread: {
    ko: "사이트가 그대로 담을 수 없는 숫자입니다. 너무 크거나 작지 않게, 유효숫자 15자리 안으로 적습니다",
    en: "The site cannot keep this number as it is written. Use at most 15 significant digits, and nothing extremely large or small",
  },
  betaFlowFileListLong: { ko: "{max}개까지 적을 수 있습니다", en: "There can be at most {max}" },
  betaFlowFileUnknownKey: { ko: "여기에 쓸 수 없는 열쇠입니다. 쓸 수 있는 열쇠: {keys}", en: "This key does not belong here. Keys that do: {keys}" },
  betaFlowFileUnknownKeyNone: { ko: "여기에 쓸 수 없는 열쇠입니다. 여기에는 아무 열쇠도 쓰지 않습니다", en: "This key does not belong here. Nothing is written here" },
  betaFlowFileMisplacedKey: { ko: "이 열쇠는 여기가 아니라 {places}에 적습니다", en: "This key goes in {places}, not here" },
  betaFlowFileRepeatedKey: { ko: "\"{key}\" 열쇠가 같은 묶음에 두 번 나옵니다", en: "The key \"{key}\" is written twice in one group" },
  betaFlowFileGated: { ko: "{conditions}일 때만 적습니다", en: "This is written only when {conditions}" },
  betaFlowFileOr: { ko: " 또는 ", en: " or " },
  betaFlowFileAnd: { ko: "이고 ", en: " and " },
  betaFlowFileProtectantStage: {
    ko: "보호제를 올리는 단계에는 적지 않는 칸입니다",
    en: "This is not written on a stage that puts down a protectant",
  },
  // A name that means more than one thing. The three are joined, each where there is something for it to list.
  betaFlowFileSeveral: { ko: "둘 이상을 가리키는 이름입니다", en: "This name means more than one thing" },
  betaFlowFileSeveralNames: { ko: "하나만 가리키는 이름: {names}", en: "Names that mean only one: {names}" },
  betaFlowFileSeveralUnnamed: {
    ko: "이름만으로는 고를 수 없는 것: {names}. 이것을 쓰려면 열쇠를 지우고 만든 뒤 화면에서 고릅니다",
    en: "No name picks these out: {names}. To use one, take the key out and choose it on the page afterwards",
  },
  betaFlowFileTypedNotHere: {
    ko: "직접 입력을 받지 않는 칸입니다. 고를 수 있는 이름: {names}",
    en: "This box takes no typed name. Names you can use: {names}",
  },
  betaFlowFileNotListed: { ko: "목록에 없는 이름입니다. 고를 수 있는 이름: {names}", en: "This name is not on the list. Names you can use: {names}" },
  betaFlowFileRecipeNotListed: { ko: "지금 제공하는 레시피에 없는 이름입니다. 레시피 없이 넣으려면 이 열쇠를 지웁니다. 고를 수 있는 이름: {names}", en: "No recipe offered now has this name. Take the key out to go without a recipe. Names you can use: {names}" },
  betaFlowFileNoneListed: { ko: "목록에 없는 이름입니다. 지금은 고를 수 있는 이름이 없으니 이 열쇠를 지웁니다", en: "This name is not on the list. Nothing is offered here right now, so take the key out" },
  betaFlowFileNotForStep: { ko: "이 스텝에서는 고를 수 없는 이름입니다. 고를 수 있는 이름: {names}", en: "This step does not offer this name. Names you can use: {names}" },
  betaFlowFileNoEquipment: { ko: "이 스텝에는 장비를 적지 않습니다", en: "This step takes no equipment" },
  betaFlowFileFormatWrong: { ko: "\"fab-flow\"여야 합니다. 이 사이트의 플로우 파일이 아닙니다", en: "This has to be \"fab-flow\". The file is not a flow file of this site" },
  betaFlowFileVersionWrong: { ko: "이 사이트는 판 번호 {version}만 읽습니다", en: "This site reads version {version} only" },
  betaFlowFileStepType: { ko: "모르는 스텝 종류입니다. 쓸 수 있는 종류: {values}", en: "This step type is unknown. Types you can use: {values}" },
  betaFlowFileStepsLong: { ko: "스텝은 {max}개까지 넣을 수 있는데 {count}개입니다", en: "A flow holds at most {max} steps, and this has {count}" },
  betaFlowFileCommissionSelfRun: { ko: "의뢰 묶음은 \"ebeam\"이 \"commissioned\"일 때만 넣을 수 있습니다", en: "A commission goes only in a flow whose \"ebeam\" is \"commissioned\"" },
  betaFlowFileCommissionBody: { ko: "의뢰 묶음의 \"steps\"에는 {types} 세 스텝이 이 순서로 들어가야 합니다", en: "The \"steps\" of a commission have to be {types}, in this order" },
  betaFlowFileCommissionInside: { ko: "의뢰 묶음 안에 의뢰 묶음을 넣을 수 없습니다", en: "A commission cannot hold a commission" },
  betaFlowFileQuantityRepeated: { ko: "같은 파라미터 이름이 두 번 나옵니다", en: "One parameter name is written twice" },
  betaFlowFilePrefixAlone: { ko: "단위를 적을 때만 접두사를 적습니다", en: "A prefix is written only beside a unit" },
  betaFlowFileRecipeRetired: { ko: "이 레시피의 단계에 지금 제공하지 않는 재료가 있습니다. \"params\"에 \"stages\"를 직접 적습니다", en: "A stage of this recipe uses a material no longer offered. Write \"stages\" under \"params\" yourself" },
  betaFlowFileRecipeNotForStep: { ko: "레시피 {recipe}에서 채우는 {box} 이름({name})을 이 스텝에서는 고를 수 없습니다. 다른 레시피를 적거나 \"{key}\"를 직접 적습니다", en: "The recipe {recipe} fills in {box} {name}, which this step does not offer. Name another recipe, or write \"{key}\" yourself" },
  betaFlowFileNamesHere: { ko: "고를 수 있는 이름: {names}", en: "Names you can use: {names}" },
  betaFlowFileRuleOther: { ko: "이 칸의 규칙에 맞지 않는 값입니다", en: "This value breaks a rule of its box" },
  betaFlowFileTagsLong: { ko: "태그는 {max}개까지, 하나에 {letters}자까지 적을 수 있습니다", en: "There can be at most {max} tags of at most {letters} characters each" },
  betaFlowFileMore: { ko: "이 밖에 {count}곳이 더 있습니다", en: "There are {count} more" },
  // What goes in differently from how the file wrote it. None of these stops a flow.
  betaFlowFileTypedIn: { ko: "목록에 없는 이름이라 직접 입력으로 들어갑니다", en: "This name is not on the list, so it goes in as typed" },
  betaFlowFileTypedListed: {
    ko: "목록에 같은 이름이 있지만 파일에 적힌 대로 직접 입력으로 들어갑니다",
    en: "The list has this name too, and it goes in as typed because the file says so",
  },
  betaFlowFileDoseOpen: {
    ko: "레이어를 적지 않아 전체 패턴 레이어에 쏩니다. 다른 도즈에 적은 레이어에도 적용됩니다",
    en: "No layers specified. This dose applies to every pattern layer, including layers listed for other doses",
  },
  betaFlowFileRecipeDropped: { ko: "레시피와 값이 다른 칸이 있어 레시피 이름 없이 값만 들어갑니다: {slots}", en: "Some values differ from the recipe, so only the values go in and not the recipe name: {slots}" },
  betaFlowFileLockedEmpty: { ko: "비울 수 없는 칸이라 목록에 정해진 값({value})이 들어갑니다", en: "This box cannot be empty: the list fixes it at {value}, so that goes in" },
  betaFlowFileLocked: { ko: "목록에 정해진 값({value})이 들어갑니다", en: "The list fixes this at {value}, so that goes in" },
  betaFlowFileSlotDecides: { ko: "전자빔을 의뢰한 플로우라 슬롯을 예약하면 그 슬롯의 값으로 바뀝니다", en: "The e-beam is commissioned, so booking a slot replaces this with the slot's value" },
  betaFlowFileUnpaired: { ko: "이 스텝의 레지스트와 짝이 아닌 현상액입니다", en: "This developer is not paired with the resist of this step" },
  betaFlowFileTargetOff: { ko: "식각 장비에 적힌 막 이름이 아닙니다. 적은 그대로 들어갑니다", en: "No etch machine lists this film. It goes in as written" },
  betaFlowFileLoneExposure: { ko: "전자빔을 의뢰한 플로우인데 의뢰 묶음 밖에 있습니다. 이 스텝은 슬롯에 예약할 수 없습니다", en: "The e-beam is commissioned but this step is outside a commission, so it cannot be booked into a slot" },
  betaErrFlowFileInvalid: {
    ko: "이 파일로는 플로우를 만들 수 없습니다. 고를 수 있는 이름이 그사이 바뀌었을 수 있으니 다시 검사해 주세요.",
    en: "This file cannot be made into a flow. The names on offer may have changed since, so check it again.",
  },
  betaErrFlowFileChanged: {
    ko: "검사한 뒤 목록이 바뀌어 만들지 않았습니다. 다시 검사해 주세요.",
    en: "Nothing was added, because the lists changed after the check. Check the file again.",
  },
  betaErrBodyTooLarge: { ko: "보낸 내용이 너무 큽니다.", en: "What was sent is too large." },
  betaFlowFileLayoutNone: { ko: "내 레이아웃에 없는 이름입니다. 레이아웃은 아래에서 고릅니다", en: "None of your layouts has this name. Choose the layout below" },
  betaFlowFileLayoutMany: { ko: "같은 이름의 레이아웃이 여럿입니다. 레이아웃은 아래에서 고릅니다", en: "Several of your layouts have this name. Choose the layout below" },
  betaFlowFileLayoutBusy: { ko: "아직 고를 수 없는 레이아웃입니다. 레이아웃은 아래에서 고릅니다", en: "This layout cannot be chosen yet. Choose the layout below" },
  // The guide, a Markdown file for an assistant and the person who uploads it.
  betaFlowFileGuideName: { ko: "플로우 파일 설명서.md", en: "Flow file guide.md" },
  betaFlowFileExampleName: { ko: "플로우 파일 예시.json", en: "Flow file example.json" },
  betaFlowFileGuideTitle: { ko: "공정 플로우 파일 설명서", en: "Process flow file guide" },
  betaFlowFileGuideAsk: {
    ko: "이 문서와 플로우 파일을 AI에 함께 올리고 이렇게 부탁하세요.",
    en: "Upload this document and a flow file to your AI assistant together, and ask it like this.",
  },
  betaFlowFileGuidePrompt: {
    ko: "함께 올린 설명서의 규칙대로 플로우 파일을 고쳐 주세요. 식각 시간을 30초 늘리고, 식각 뒤에 표면 세정 스텝을 하나 넣어 주세요. 고친 파일 전체를 JSON 코드 블록 하나로 주세요.",
    en: "Edit the flow file by the rules in the guide I uploaded with it. Make the etch 30 seconds longer and add a surface cleaning step after it. Give me the whole edited file as one JSON code block.",
  },
  betaFlowFileGuideAfter: {
    ko: "‘내 공정’에서 +를 누른 뒤 ‘파일 입력’을 눌러 받은 파일을 넣습니다. 틀린 곳이 있으면 ‘오류 복사’를 눌러 AI에 그대로 붙여 넣으세요. 고칠 파일이 없으면 ‘예시 받기’로 받은 파일이나 내 플로우의 ⁝ 메뉴에서 ‘JSON 받기’로 받은 파일에서 시작하면 됩니다.",
    en: "In My process, press +, then “From file” and choose the file you get back. If something in it is wrong, press “Copy errors” and paste them to the assistant as they are. With no file to start from, use “Download example”, or “Get JSON” in the ⁝ menu of a flow of yours.",
  },
  betaFlowFileGuideDate: {
    ko: "이름 목록은 {date} 기준입니다. 목록이 바뀌면 설명서를 다시 받으세요.",
    en: "The names listed here are those of {date}. Download the guide again after the lists change.",
  },
  betaFlowFileGuideShape: { ko: "1. 파일의 모양", en: "1. The shape of the file" },
  betaFlowFileGuideShapeSays: {
    ko: "파일은 JSON 묶음 하나입니다. ‘꼭’ 표시가 있는 열쇠는 반드시 적습니다.",
    en: "The file is one JSON group. A key marked “yes” under Required has to be there.",
  },
  betaFlowFileGuideColKey: { ko: "열쇠", en: "Key" },
  betaFlowFileGuideColMeans: { ko: "뜻", en: "Meaning" },
  betaFlowFileGuideColTakes: { ko: "적는 값", en: "Value" },
  betaFlowFileGuideColNeeded: { ko: "필수", en: "Required" },
  betaFlowFileGuideColWhen: { ko: "적는 때", en: "When to write it" },
  betaFlowFileGuideNeeded: { ko: "꼭", en: "yes" },
  betaFlowFileGuideFormat: { ko: "늘 \"fab-flow\"", en: "always \"fab-flow\"" },
  betaFlowFileGuideVersion: { ko: "늘 숫자 {version}", en: "always the number {version}" },
  betaFlowFileGuideLayout: {
    ko: "GDS 파일 이름. 내 레이아웃에 같은 이름이 하나 있으면 미리 골라 둡니다",
    en: "a GDS file name. If exactly one of your layouts has it, it is chosen for you",
  },
  betaFlowFileGuideTags: { ko: "글 목록. {max}개까지, 하나에 {letters}자까지", en: "a list of texts, at most {max} of at most {letters} characters" },
  betaFlowFileGuideSteps: { ko: "스텝 목록. 적은 순서대로 진행합니다. {max}개까지", en: "a list of steps in the order they are run, at most {max}" },
  betaFlowFileGuideStepShape: { ko: "스텝 하나는 이렇게 생겼습니다.", en: "One step looks like this." },
  betaFlowFileGuideStepType: { ko: "4절의 스텝 종류", en: "a step type from section 4" },
  betaFlowFileGuideStepEquipment: { ko: "장비 이름. 장비를 고르는 스텝에만 적습니다", en: "an equipment name, on steps that take one" },
  betaFlowFileGuideStepMaterials: { ko: "{ } 묶음. 열쇠는 4절에 스텝마다 있습니다", en: "a { } group. Section 4 lists the keys for each step" },
  betaFlowFileGuideRules: { ko: "2. 규칙", en: "2. Rules" },
  betaFlowFileGuideRuleKeys: {
    ko: "이 문서에 있는 열쇠만 씁니다. 모르는 열쇠가 있으면 파일이 들어가지 않습니다.",
    en: "Use only the keys in this document. A file with an unknown key is refused.",
  },
  betaFlowFileGuideRuleNames: {
    ko: "재료, 레시피, 장비는 번호가 아니라 이름으로 적습니다. 한국어 이름과 영어 이름 어느 쪽도 됩니다. 한 이름이 둘을 가리키면 파일이 들어가지 않으니 4절에 적힌 이름을 그대로 쓰는 것이 좋습니다. ‘목록의 이름만’이라고 적힌 칸에는 이름을 지어내지 마세요.",
    en: "Write materials, recipes and equipment by name, never by number. The Korean and the English name both work. A name that means two things is refused, so the names as section 4 spells them are the safe ones. Do not make a name up where it says “listed names only”.",
  },
  betaFlowFileGuideRuleTyped: {
    ko: "‘목록에 없는 이름도 됩니다’라고 적힌 칸에 적는 목록에 없는 이름은 {\"typed\": \"이름\"}으로 적습니다. 이렇게 적은 이름은 직접 입력으로 들어가고, 나중에 같은 이름이 목록에 생겨도 바뀌지 않습니다. 목록에 있는 이름은 \"이름\"처럼 글로만 적습니다. {\"typed\": \"이름\"}으로 적으면 목록의 것이 아니라 직접 입력이 됩니다. 식각 대상 막(\"targetFilm\")만 예외입니다. 이 칸은 글로만 적어도 언제나 적은 그대로 남습니다.",
    en: "Where it says “other names are fine”, write a name that is not listed as {\"typed\": \"the name\"}. It goes in as typed and stays that way even if the list gets the same name later. Write a listed name as plain text, \"the name\". Inside {\"typed\": …} it would go in as typed and not as the list's own entry. The film to etch (\"targetFilm\") is the one exception: as plain text it always stays exactly as you wrote it.",
  },
  betaFlowFileGuideRuleUnits: {
    ko: "단위는 열쇠 이름 끝에 있습니다. 값에는 단위 없이 숫자만 적습니다. 예: \"temperatureC\": 90",
    en: "The unit is at the end of the key. Write the number alone, as in \"temperatureC\": 90",
  },
  betaFlowFileGuideRuleBlank: {
    ko: "아직 정하지 않은 값은 열쇠를 빼면 됩니다. \"type\"만 있는 스텝도 괜찮습니다. 노광할 레이어만 예외입니다. \"layers\"(포토는 \"exposedLayers\")를 빼면 정하지 않았다는 뜻이 아니라 전체 패턴 레이어에 쏜다는 뜻입니다.",
    en: "Leave out the key of anything not decided yet. A step with only a \"type\" is fine. The layers to expose are the one exception: leaving out \"layers\" (\"exposedLayers\" for photo) does not mean undecided, it means every pattern layer is exposed.",
  },
  betaFlowFileGuideRuleNull: {
    ko: "null은 비워 두고 레시피에서도 채우지 않는다는 뜻입니다. 칸 하나에도, \"params\", \"materials\", \"stages\" 전체에도 적을 수 있고, 전체에 적으면 그 안의 칸을 모두 비웁니다. 예/아니오나 방식을 묻는 칸을 비우면 화면의 기본 답이 됩니다. \"layers\"에 적은 null은 뺀 것과 같습니다. 목록이 두께를 정해 둔 박막과 기판의 두께 칸은 비울 수 없어서 null을 적어도 정해진 값이 들어갑니다. 식각에서 편집기가 채우는 칸은 4절의 식각에 있습니다.",
    en: "Write null to keep a box empty and stop a recipe filling it. It works on one box and on the whole of \"params\", \"materials\" or \"stages\", where it empties every box inside. A yes-or-no or a which-way question left empty takes the page's default answer. On \"layers\", null is the same as leaving it out. The thickness of a film or a substrate whose list entry fixes it cannot be empty, so null there still gets the fixed value. The boxes the editor fills in on an etch are under the etch in section 4.",
  },
  betaFlowFileGuideRuleRecipe: {
    ko: "레시피 이름을 적고 값을 빼면 그 레시피의 값이 채워집니다. 값을 함께 적으면 적은 값이 들어가고, 그 값이 레시피와 다르면 레시피 이름은 빠집니다. \"stages\"를 적으면 레시피의 단계 전부가 적은 단계로 바뀌고, 적지 않은 단계나 단계 안의 값은 채워지지 않습니다.",
    en: "Name a recipe and leave its values out, and they are filled in from the recipe. A value you do write is the one that goes in, and if it differs from the recipe the recipe's name is dropped. Writing \"stages\" replaces every stage of the recipe, and nothing you leave out of them is filled in.",
  },
  betaFlowFileGuideRuleDose: {
    ko: "전자빔 레시피를 골라도 노광 도즈(\"exposures\")는 채워지지 않습니다. 직접 적습니다.",
    en: "An e-beam recipe does not fill in the exposure doses (\"exposures\"). Write them yourself.",
  },
  betaFlowFileGuideRuleLayer: {
    ko: "레이아웃의 레이어는 \"레이어/데이터타입\" 글로 적습니다. 예: \"1/0\". 한 도즈에 같은 레이어를 두 번 적지 않고, 필드 블록 레이어인 \"{block}\"은 적지 않습니다. 같은 레이어를 다른 도즈에 또 적는 것은 됩니다.",
    en: "Write a layout layer as the text \"layer/datatype\", as in \"1/0\". Do not name one layer twice in a dose, and do not name \"{block}\", the field-block layer. The same layer may be in several doses.",
  },
  betaFlowFileGuideRuleCommission: {
    ko: "전자빔을 의뢰하는 플로우(\"ebeam\": \"commissioned\")에서는 레지스트 도포, 전자빔 노광, 식각 세 스텝을 의뢰 묶음 하나로 적습니다. 세 스텝은 이 순서로 모두 있어야 합니다.",
    en: "In a flow whose e-beam is commissioned (\"ebeam\": \"commissioned\"), write the resist coating, the exposure and the etch as one commission. It holds all three, in this order.",
  },
  betaFlowFileGuideRuleSlot: {
    ko: "의뢰하는 플로우의 칩 크기와 빔 전류는 예약한 슬롯이 정합니다. 적지 않아도 됩니다.",
    en: "In a commissioned flow the booked slot decides the chip size and the beam current, so you can leave them out.",
  },
  betaFlowFileGuideRuleEncoding: { ko: "파일은 UTF-8로 저장합니다.", en: "Save the file as UTF-8." },
  betaFlowFileGuideRuleSize: { ko: "파일은 {max}까지입니다.", en: "A file is at most {max}." },
  betaFlowFileGuideWrong: { ko: "3. 자주 틀리는 것", en: "3. Common mistakes" },
  betaFlowFileGuideWrongUnit: { ko: "\"90 °C\"처럼 단위를 붙인 글 → 숫자 90", en: "a text with a unit such as \"90 °C\" → the number 90" },
  betaFlowFileGuideWrongLayer: { ko: "[1, 0]이나 1처럼 적은 레이어 → \"1/0\"", en: "a layer written as [1, 0] or 1 → \"1/0\"" },
  betaFlowFileGuideWrongGate: {
    ko: "\"peb\": \"yes\" 없이 적은 \"pebC\" → ‘적는 때’ 칸의 답을 먼저 적습니다",
    en: "\"pebC\" without \"peb\": \"yes\" → write the answer in the “When to write it” column first",
  },
  betaFlowFileGuideWrongMethod: {
    ko: "\"method\" 없이 적은 금속 증착 단계의 두께 → 같은 \"params\"에 \"method\": \"ebeam\"이나 \"sputter\"를 함께 적습니다",
    en: "a metal deposition stage's thickness without \"method\" → write \"method\": \"ebeam\" or \"sputter\" in the same \"params\"",
  },
  betaFlowFileGuideWrongPlace: {
    ko: "\"params\" 바로 아래에 적은 단계 값 → \"stages\" 목록의 단계 안에 적습니다",
    en: "a stage's value written straight under \"params\" → it goes inside a stage of the \"stages\" list",
  },
  betaFlowFileGuideWrongJson: {
    ko: "주석(//), 마지막 항목 뒤의 쉼표, 작은따옴표 → JSON에는 쓸 수 없습니다",
    en: "comments (//), a comma after the last item, single quotes → JSON takes none of them",
  },
  betaFlowFileGuideWrongPart: {
    ko: "바뀐 부분만 적은 답이나 ‘…’로 줄인 답 → 언제나 파일 전체를 적습니다",
    en: "only the changed part, or a part cut short with “…” → always write the whole file",
  },
  betaFlowFileGuideTypes: { ko: "4. 스텝 종류", en: "4. Step types" },
  betaFlowFileGuideTypesSays: {
    ko: "점은 ‘그 안의’라는 뜻이고 []는 목록이라는 뜻입니다. `params.stages[].temperatureC`는 \"params\" 안의 \"stages\" 목록에 있는 단계마다 적는 \"temperatureC\"입니다.",
    en: "A dot means “inside” and [] marks a list. `params.stages[].temperatureC` is the \"temperatureC\" of each stage in the \"stages\" list inside \"params\".",
  },
  betaFlowFileGuideEach: { ko: "{rule}. 하나하나는 {each}", en: "{rule}. Each one is {each}" },
  // Conditions the tables carry beside a key, for the ones no answer of the step decides.
  betaFlowFileGuideWhenResist: { ko: "보호제가 아닌 단계", en: "on a stage that is not a protectant" },
  betaFlowFileGuideWhenUnit: { ko: "\"unit\"을 적을 때", en: "beside a \"unit\"" },
  betaFlowFileGuideWhenLayers: { ko: "빼면 전체 패턴 레이어", en: "left out, every pattern layer" },
  betaFlowFileGuideOnce: { ko: "한 스텝에서 겹치지 않게", en: "each name once in a step" },
  betaFlowFileGuideNoKeys: { ko: "적을 파라미터가 없습니다.", en: "This step has no parameters." },
  betaFlowFileGuideListed: { ko: "목록의 이름만", en: "listed names only" },
  betaFlowFileGuideOpen: { ko: "목록에 없는 이름도 됩니다", en: "other names are fine" },
  betaFlowFileGuideNone: { ko: "지금은 목록이 비어 있습니다", en: "nothing is listed right now" },
  betaFlowFileGuideEtchFill: {
    ko: "레지스트를 마스크로 쓰는 식각에서 하드 베이크와 \"resistThicknessNm\"을 비워 두면 편집기가 레지스트 목록에 적힌 하드 베이크와, 같은 레지스트를 올린 앞 도포 스텝의 두께로 채웁니다. null을 적어도 채웁니다. 다르게 하려면 값을 적고, 하드 베이크를 하지 않으려면 \"hardBake\": \"no\"를 적습니다.",
    en: "In an etch masked by a resist, if you leave the hard bake and \"resistThicknessNm\" empty, the editor fills in the hard bake listed for the resist and the thickness of the coat above it in the same resist. It does so for null as well. Write the values to have others, and \"hardBake\": \"no\" for no hard bake.",
  },
  betaFlowFileGuideNoEquipment: { ko: "\"equipment\"를 적지 않는 스텝입니다.", en: "This step takes no \"equipment\"." },
  betaFlowFileGuideExample: { ko: "5. 예시", en: "5. An example" },
  betaFlowFileGuideExampleSays: {
    ko: "그대로 넣어도 만들어지는 파일입니다. 이름과 값은 지어낸 것입니다.",
    en: "This file works as it is. Its names and values are made up.",
  },
  // The names in that example. Made up, so no list has them and the file goes in on any day.
  betaFlowFileExampleFlow: { ko: "예시 플로우", en: "Example flow" },
  betaFlowFileExampleTag: { ko: "예시 과제", en: "Example project" },
  betaFlowFileExampleSubstrate: { ko: "예시 기판", en: "Example substrate" },
  betaFlowFileExampleSolvent: { ko: "예시 세정액", en: "Example solvent" },
  betaFlowFileExampleRinse: { ko: "예시 헹굼액", en: "Example rinse" },
  betaFlowFileExampleResist: { ko: "예시 레지스트", en: "Example resist" },
  betaFlowFileExampleDeveloper: { ko: "예시 현상액", en: "Example developer" },
  betaFlowFileExampleChemistry: { ko: "예시 식각 조건", en: "Example etch" },
  betaFlowFileExampleFilm: { ko: "예시 막", en: "Example film" },
  betaFlowFileExampleNote: { ko: "세정 뒤 질소로 말립니다.", en: "Blow dry with nitrogen after cleaning." },
  betaFlowFileExampleCustom: { ko: "현미경 확인", en: "Microscope check" },
  betaFlowFileExampleQuantity: { ko: "배율", en: "Magnification" },
  // The two dialogs.
  betaFlowFileDownload: { ko: "JSON 받기", en: "Get JSON" },
  betaFlowFileDownloadUnsaved: {
    ko: "아직 저장되지 않은 값이 있습니다. 저장된 뒤 다시 받아 주세요.",
    en: "Some values are not saved yet. Try again once they are.",
  },
  betaFlowFileImport: { ko: "파일 입력", en: "From file" },
  betaFlowFileReturn: { ko: "양식으로 돌아가기", en: "Back to form" },
  betaFlowTools: { ko: "플로우 도구", en: "Flow tools" },
  betaFlowToolsMaking: { ko: "{formats} 만드는 중…", en: "Making {formats}…" },
  betaFlowFilePreview: { ko: "새 플로우 미리보기", en: "Preview new flow" },
  betaFlowFileImportSays: {
    ko: "설명서를 플로우 파일과 함께 AI에 주고, AI가 써 준 JSON을 여기에 넣으세요. 미리 본 뒤 새 플로우로 만들고, 기존 플로우는 바뀌지 않습니다.",
    en: "Give your AI assistant the guide with a flow file, then put the JSON it writes here. You preview the steps before a new flow is made, and existing flows stay unchanged.",
  },
  betaFlowFileNotUtf8: {
    ko: "UTF-8로 저장한 파일이 아니라 글자를 읽을 수 없습니다. UTF-8로 저장해서 다시 넣어 주세요",
    en: "The file is not saved as UTF-8, so its letters cannot be read. Save it as UTF-8 and put it in again",
  },
  betaFlowFileGetGuide: { ko: "설명서 받기", en: "Download guide" },
  betaFlowFileGetExample: { ko: "예시 받기", en: "Download example" },
  betaFlowFilePick: { ko: "파일 고르기", en: "Choose a file" },
  betaFlowFileDrop: { ko: "이 창에 파일을 놓아도 됩니다.", en: "Or drop a file here." },
  betaFlowFileDropNow: { ko: "놓으면 바로 검사합니다.", en: "Drop it to check it." },
  betaFlowFileText: { ko: "파일 내용", en: "File contents" },
  betaFlowFileTextHint: { ko: "AI가 준 답을 그대로 붙여 넣어도 됩니다.", en: "You can paste the full reply from your AI assistant." },
  betaFlowFileCheck: { ko: "검사", en: "Check" },
  betaFlowFileChecking: { ko: "검사하는 중...", en: "Checking..." },
  betaFlowFileProblems: { ko: "오류 {count}건", en: "Issues to fix ({count})" },
  betaFlowFileCopy: { ko: "오류 복사", en: "Copy errors" },
  betaFlowFileCopied: { ko: "복사했습니다. AI에 붙여 넣으세요.", en: "Copied. Paste the errors into your AI chat." },
  betaFlowFileCopyFailed: { ko: "복사하지 못했습니다. 아래 글을 직접 복사해 주세요.", en: "Could not copy. Copy the text below yourself." },
  betaFlowFileValueNow: { ko: "지금 값: {value}", en: "now {value}" },
  betaFlowFileReportAsk: {
    ko: "플로우 파일에 고칠 곳이 있습니다. 설명서의 규칙대로 아래를 모두 고치고, 고친 파일 전체를 JSON 코드 블록 하나로 다시 주세요.",
    en: "The flow file has things to fix. Fix all of these by the rules in the guide, and give me the whole file again as one JSON code block.",
  },
  // What a flow could not be written down as it is.
  betaFlowFileDownloadNotices: {
    ko: "받은 JSON 파일에서 달라진 부분을 확인해 주세요.",
    en: "Check these differences in the downloaded JSON file.",
  },
  betaFlowFileMachineUnwritten: {
    ko: "이름과 기관이 같은 장비가 여럿이라 장비를 적지 못했습니다",
    en: "Equipment omitted because several machines share this name and institution",
  },
  betaFlowFileRecipeUnwritten: {
    ko: "목록의 다른 레시피와 이름이 겹쳐 레시피 이름을 적지 못했습니다. 값은 적었습니다",
    en: "The recipe's name is left out, because it is also another recipe's. Its values are there",
  },
  betaFlowFileWrittenTyped: {
    ko: "목록의 다른 이름과 겹쳐 직접 입력으로 적었습니다",
    en: "This is written as a typed name, because it is also another entry's name",
  },
  betaFlowFileWrittenTooBig: {
    ko: "{max}를 넘어 다시 넣을 수 없는 파일입니다",
    en: "The file is over {max}, so it cannot be put back in",
  },
  betaFlowFileFilledRecipe: { ko: "레시피에서 채운 칸: {boxes}", en: "Filled in from the recipe: {boxes}" },
  // A figure the row does not hold yet, so the line carries it: 비워 둔 칸 is one left out and one written null.
  betaFlowFileFilledEditor: { ko: "비워 둔 칸에 편집기가 채울 값: {values}", en: "Left empty, so the editor fills in: {values}" },
  betaFlowFileTypedMark: { ko: "직접 입력", en: "typed in" },
  betaFlowFileFilledList: { ko: "목록이 정한 값: {boxes}", en: "Fixed by the list: {boxes}" },
  betaFlowFileChanged: {
    ko: "검사한 뒤 목록이 바뀌어 내용이 달라졌습니다. 아직 만들지 않았으니 다시 확인해 주세요.",
    en: "The lists changed after the check, and this is what the file makes now. Nothing has been added yet, so look it over again.",
  },
  betaFlowFileLayersNotDrawn: {
    ko: "고른 레이아웃에 없는 레이어입니다. 이 레이어는 노광되지 않습니다",
    en: "The chosen layout does not draw these layers, so they are not exposed",
  },
  betaFlowFileMoreNames: {
    ko: "목록에 없는 이름이 이 밖에 {count}곳 더 있습니다",
    en: "Names that are on no list: {count} more",
  },
  betaFlowFileNotices: { ko: "만들기 전에 확인할 것", en: "Check before you add this flow" },
  betaFlowFileOther: { ko: "다른 파일 넣기", en: "Choose another file" },
} as const;

export type DictKey = keyof typeof dictionary;

export function translate(key: DictKey, lang: Lang): string {
  return dictionary[key][lang];
}

/** A noun whose English has a singular as well, which is every noun printed beside a count. */
export type CountedKey = {
  [K in DictKey]: (typeof dictionary)[K] extends { readonly enOne: string } ? K : never;
}[DictKey];

const ENGLISH_PLURAL = new Intl.PluralRules("en");

/**
 * A count and the noun it counts: `1 box missing`, `2 boxes missing`. Korean
 * does not inflect, so its phrase is the figure, a space and the entry. A form
 * holding `{count}` places the figure itself.
 */
export function countPhrase(count: number, key: CountedKey, lang: Lang): string {
  const entry = dictionary[key];
  const form = lang === "en" && ENGLISH_PLURAL.select(count) === "one" ? entry.enOne : entry[lang];
  return form.includes("{count}") ? form.replace("{count}", String(count)) : `${count} ${form}`;
}
