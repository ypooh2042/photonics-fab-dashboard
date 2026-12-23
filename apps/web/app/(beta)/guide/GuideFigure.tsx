import { FACT_SEPARATOR } from "@/lib/beta/fact-run";
import { useLanguage } from "@/components/LanguageContext";
import type { GuideFigureName } from "@/lib/beta/guides";

/** The same invented waveguides follow the chip from its file to the pattern list. */
function Layout({ x, y }: { readonly x: number; readonly y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect className="guide-selection" width="72" height="78" rx="8" />
      <path d="M6 9h6m-3-3v6m51-3h6m-3-3v6" />
      {[18, 31, 44, 57].map((row) => (
        <g key={row} transform={`translate(0 ${row})`}>
          <path d="M9 0h12q5 0 9 4t9 4h24" />
          <circle cx="9" r="2.2" />
          <circle cx="63" cy="8" r="2.2" />
        </g>
      ))}
    </g>
  );
}

/** A wider pattern leaves the origin clear and room for marks above the guides. */
function Pattern() {
  return (
    <>
      {[-24, -11, 11, 24].map((row) => (
        <g key={row} transform={`translate(0 ${row})`}>
          <path d="M-48 -4h30q9 0 15 4t15 4h36" />
          <circle cx="-48" cy="-4" r="2.2" />
          <circle cx="48" cy="4" r="2.2" />
        </g>
      ))}
    </>
  );
}

/** Use the actual labels, including their units. Numbers here are examples, never a booking or a setting. */
function Picture({ name }: { readonly name: GuideFigureName }) {
  const { t } = useLanguage();
  switch (name) {
    case "chipWithoutLayout":
      return (
        <>
          <rect x="41" y="23" width="336" height="160" rx="12" />
          <Layout x={62} y={54} />
          <text x="157" y="58">{t("betaChipsFieldName")}</text>
          <text x="157" y="81" className="caption-strong">Iris</text>
          <path className="guide-rule" d="M157 93H353" />
          <text x="157" y="116">{t("betaChipsFieldLayout")}</text>
          <rect x="156" y="125" width="198" height="35" rx="6" className="guide-selection" />
          <text x="169" y="147" className="guide-label">{t("betaChipsLayoutNone")}</text>
          <path d="M329 140l5 5 5-5" />
        </>
      );
    case "standardFlow":
      return (
        <>
          <rect x="18" y="28" width="175" height="150" rx="8" />
          <path className="guide-rule" d="M43 55V149" />
          <rect x="26" y="36" width="159" height="37" rx="6" className="guide-selection" />
          {(["betaStepChipPrep", "betaStepCleaning", "betaStepResistCoating"] as const).map((key, i) => (
            <g key={key} transform={`translate(43 ${55 + i * 47})`}>
              <circle r="4" className={i === 0 ? undefined : "guide-rule"} />
              <text x="14" y="5" className={i === 0 ? "guide-label" : undefined}>{t(key)}</text>
            </g>
          ))}
          <path d="M202 103h27m-6-6 6 6-6 6" />
          <rect x="240" y="43" width="160" height="120" rx="8" />
          <text x="256" y="71">{t("betaFlowFieldChipWidthMm")}</text>
          <rect x="255" y="80" width="130" height="34" rx="5" />
          <text x="267" y="102" className="caption-strong">22</text>
          <path d="M257 137l4 4 8-9" />
          <text x="277" y="142" className="guide-label">{t("betaFlowSaved")}</text>
        </>
      );
    case "stepProgress":
      return (
        <>
          <rect x="38" y="22" width="342" height="162" rx="12" />
          <text x="60" y="52" className="caption-strong">Iris</text>
          <text x="356" y="52" textAnchor="end">5 / 5</text>
          <path className="guide-done" d="M69 78H349" />
          {[69, 139, 209, 279, 349].map((x) => (
            <g key={x} transform={`translate(${x} 78)`}>
              <circle r="11" className="guide-done" />
              <path d="M-5 0l3 3 7-7" className="guide-check" />
            </g>
          ))}
          <path className="guide-rule" d="M60 105H358" />
          <text x="60" y="147">CVD{FACT_SEPARATOR}{t("betaCatalogColThickness")}</text>
          <rect x="218" y="124" width="140" height="36" rx="6" className="guide-selection" />
          <text x="233" y="147" className="guide-label">145 nm</text>
        </>
      );
    case "layoutRules":
      return (
        <>
          <rect x="49" y="15" width="320" height="176" rx="12" />
          <circle cx="82" cy="40" r="10" className="guide-done" />
          <path d="M77 40l3 3 7-7" className="guide-check" />
          <text x="103" y="45" className="caption-strong">{t("betaLayoutRulesHeading")}</text>
          <g transform="translate(209 119)">
            <rect x="-103" y="-46" width="206" height="92" className="guide-selection" />
            <path className="guide-rule" strokeDasharray="4 4" d="M-132 0H132M0 -60V60" />
            <Pattern />
            <circle r="3" />
          </g>
        </>
      );
    case "layoutTools":
      return (
        <>
          <rect x="31" y="25" width="234" height="155" rx="8" />
          <text x="48" y="52" className="caption-strong">Iris</text>
          <rect x="218" y="34" width="28" height="28" rx="14" className="guide-selection" />
          {[42, 48, 54].map((y) => <circle key={y} cx="232" cy={y} r="1.8" />)}
          <path className="guide-rule" d="M47 68H201" />
          <Layout x={66} y={78} />
          <rect x="169" y="70" width="228" height="66" rx="8" />
          <text x="185" y="99" className="guide-label">{t("betaLayoutsExposureTime")}</text>
          <path className="guide-rule" d="M186 115h69m15 0h24" />
        </>
      );
    case "layoutMarks":
      return (
        <>
          {[false, true].map((marked) => (
            <g key={String(marked)} transform={`translate(${marked ? 302 : 116} 103)`}>
              <rect x="-76" y="-78" width="152" height="156" rx="8" />
              <rect x="-63" y="-65" width="126" height="104" rx="6" className="guide-selection" />
              <Pattern />
              {marked ? (
                <>
                  <path d="M-55 -46h18m-9 -9v18M37 -46h18m-9 -9v18" />
                  <text x="-31" y="-41" className="guide-label">P</text>
                  <text x="31" y="-41" textAnchor="end" className="guide-label">Q</text>
                </>
              ) : null}
              <text y="63" textAnchor="middle" className={marked ? "guide-label" : "caption-strong"}>
                {marked ? "Iris_marks.gds" : "Iris.gds"}
              </text>
            </g>
          ))}
          <path d="M198 103h22m-6-6 6 6-6 6" />
        </>
      );
    case "slotCalendar":
      return (
        <>
          <rect x="31" y="29" width="159" height="148" rx="8" />
          <path className="guide-rule" d="M31 61H190M31 96H190M31 131H190M84 61V177M137 61V177" />
          <path d="M51 22V37M171 22V37" />
          <rect x="86" y="98" width="49" height="31" rx="5" className="guide-selection" />
          <text x="110" y="119" textAnchor="middle" className="guide-label">CVD</text>
          <path d="M200 109h27m-6-6 6 6-6 6" />
          <rect x="241" y="55" width="149" height="105" rx="8" />
          <text x="257" y="84" className="caption-strong">CVD</text>
          <path className="guide-rule" d="M257 98h112" />
          <text x="257" y="130" className="guide-label">{t("betaSlotsDetailLink")}</text>
          <path d="M362 120l5 5-5 5" />
        </>
      );
    case "slotBooking":
      return (
        <g textAnchor="middle">
          <rect x="22" y="22" width="374" height="162" rx="12" />
          <path className="guide-rule" d="M78 58H308" />
          {[78, 175, 308].map((x, i) => (
            <g key={x} transform={`translate(${x} 58)`}>
              <circle r="14" className="guide-selection" />
              <text y="5" className="guide-label">{i + 1}</text>
            </g>
          ))}
          <rect x="41" y="91" width="74" height="69" rx="8" />
          <path d="M58 86v10m40-10v10" />
          <path className="guide-rule" d="M41 105H115" />
          <text x="78" y="128" className="caption-strong">15</text>
          <text x="78" y="148" className="guide-label">CVD</text>
          <path d="M121 125h14m-5-5 5 5-5 5M210 125h14m-5-5 5 5-5 5" />
          <path d="M167 109l5 5 11-12" />
          <text x="175" y="143">{t("betaBookPickDialogConfirm")}</text>
          <rect x="230" y="104" width="156" height="42" rx="21" className="guide-selection" />
          <text x="308" y="130" className="guide-label">{t("betaBookCommit")}</text>
        </g>
      );
    case "jobMarkers":
      return (
        <>
          <rect x="50" y="24" width="318" height="158" rx="8" />
          <text x="71" y="55" className="caption-strong">{t("betaLoadingMarkers")}</text>
          <rect x="71" y="73" width="276" height="86" rx="6" className="guide-selection" />
          <path d="M105 116h24m-12-12v24M286 116h24m-12-12v24" />
          <text x="138" y="121" className="guide-label">P</text>
          <text x="267" y="121" className="guide-label">Q</text>
          <path className="guide-rule" d="M162 116H254" />
        </>
      );
    case "jobPattern":
      return (
        <>
          <rect x="39" y="31" width="140" height="144" rx="8" />
          <Layout x={73} y={48} />
          <text x="109" y="151" textAnchor="middle" className="caption-strong">Iris.gds</text>
          <path d="M193 103h27m-6-6 6 6-6 6" />
          <rect x="235" y="54" width="144" height="98" rx="8" />
          <rect x="246" y="63" width="122" height="36" rx="6" className="guide-selection" />
          <path d="M260 81l4 4 9-10" />
          <text x="286" y="86" className="guide-label">1/0</text>
          <rect x="259" y="115" width="14" height="14" rx="3" />
          <text x="286" y="127">99/0</text>
        </>
      );
    case "suggestedJob":
      return (
        <>
          <rect x="47" y="25" width="324" height="156" rx="8" />
          <text x="68" y="58" className="caption-strong">Job1</text>
          <rect x="68" y="70" width="280" height="36" rx="6" className="guide-selection" />
          <text x="83" y="93" className="guide-label">Window D{FACT_SEPARATOR}5 nA{FACT_SEPARATOR}200 µC/cm²</text>
          <path className="guide-rule" d="M68 122H348" />
          <text x="68" y="153" className="caption-strong">{t("betaLoadingPatternsHeading")}</text>
          <text x="345" y="153" className="guide-label" textAnchor="end">Iris{FACT_SEPARATOR}1/0</text>
        </>
      );
  }
}

/** All instructions live in the adjacent paragraphs too. */
export default function GuideFigure({ name }: { readonly name: GuideFigureName }) {
  return (
    <div className="guide-figure" data-figure={name} aria-hidden="true">
      <svg viewBox="0 0 418 206">
        <Picture name={name} />
      </svg>
    </div>
  );
}
