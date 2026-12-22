import type { Equipment } from "@/lib/beta/equipment";
import type { DictKey } from "@/lib/i18n";
import EquipmentGlyph from "./EquipmentGlyph";

/** A machine's photo, or its process's pictogram over 사진 없음. The container sets the size and the crop. */
export default function EquipmentPhoto({
  machine,
  alt,
  t,
}: {
  readonly machine: Pick<Equipment, "id" | "group" | "photo">;
  /** Empty where the machine's name already stands beside the photo as its link. */
  readonly alt: string;
  readonly t: (key: DictKey) => string;
}) {
  if (machine.photo === null) {
    return (
      <div className="equipment-photo-blank">
        <EquipmentGlyph group={machine.group.key} />
        <span>{t("betaEquipmentNoPhoto")}</span>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className="equipment-photo"
      loading="lazy"
      src={`/api/beta/equipment/${machine.id}/photo?v=${machine.photo.version}`}
      alt={alt}
    />
  );
}
