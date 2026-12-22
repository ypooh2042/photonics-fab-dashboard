"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageContext";
import type { EbeamJobCommand, Job, JobId } from "@/lib/beta/ebeam-jobs";
import BuilderDialog from "./BuilderDialog";
import MarkerFields, { draftOf, markersOf, type MarkerDraft } from "./MarkerFields";

/**
 * Where a reader sets the alignment markers of a Job that already exists.
 *
 * `Job에서 정렬 마커를 추가하는 기능이야. 마커는 기본적으로 P, Q 마커가 들어가고,
 * 십자 형태라서, 마커의 길이와 폭(이건 모든 마커 공통), P마커와 Q마커의 위치를
 * 정해줘야 해(추가로 R, S 마커까지 설정 가능함. 체크박스 누르면 활성화되는 형식).`
 *
 * THE BOXES ARE `MarkerFields` AND ARE NOT SPELLED HERE, because the Job's own
 * popup asks for the same six figures when it creates a Job: `마커 설정을 Job
 * 생성할 때 입력 팝업창에서도 값을 설정할 수 있게 해줘.` That file holds the draft,
 * the parse and the caution sentence; what is left here is the heading, the 확인
 * and the one command this dialog sends.
 *
 * A DIALOG OF ITS OWN AND NOT A SECTION INSIDE THE JOB'S EDIT POPUP. The Job's
 * pen holds four figures the machine takes together, and it refuses on the scan
 * step floor of two of them; markers are six more that no floor couples to, so
 * folding them into that popup would be ten boxes behind one 확인 where the
 * machine asks the two on two screens. The row carries a second glyph instead.
 * The CREATE popup is the exception the owner asked for, and it is a different
 * press: a Job that does not exist yet cannot be reached by the crosshair at all,
 * so the choice there is between stating the markers with everything else and
 * making a Job first only to go back and open a second popup.
 *
 * ITS 확인 IS ONE COMMAND. `set_job_markers` carries the whole set, like the
 * Job's own four figures and for the same reason: two commands behind one press
 * is a state where the arm landed and the positions did not.
 */
export default function MarkerDialog({
  job,
  busy,
  onClose,
  run,
}: {
  readonly job: Job;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly run: (command: EbeamJobCommand, jobId: JobId | null) => Promise<boolean>;
}) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<MarkerDraft>(draftOf(job.markers));

  const markers = markersOf(draft);

  function confirm() {
    if (markers === null) return;
    void run({ type: "set_job_markers", jobId: job.id, markers }, job.id);
  }

  return (
    <BuilderDialog
      open
      heading={`${job.name} · ${t("betaLoadingMarkers")}`}
      canConfirm={markers !== null}
      busy={busy}
      onConfirm={confirm}
      onClose={onClose}
    >
      <MarkerFields
        draft={draft}
        busy={busy}
        onType={(change) => setDraft({ ...draft, ...change })}
      />
    </BuilderDialog>
  );
}
