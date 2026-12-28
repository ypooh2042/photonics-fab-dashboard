import { Fragment } from "react";
import { useLanguage } from "@/components/LanguageContext";
import { weekdayName } from "@/lib/beta/slot-calendar";

/** Wrap between dates, never at the hyphens or before the weekday. */
export default function TimetableDates({ dates }: { readonly dates: readonly string[] }) {
  const { lang } = useLanguage();
  return dates.map((date, index) => (
    <Fragment key={index}>
      {index === 0 ? null : ", "}
      <time className="equipment-when" dateTime={date}>
        {`${date} (${weekdayName(date, lang)})`}
      </time>
    </Fragment>
  ));
}
