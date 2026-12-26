import type { EquipmentStatus } from "@/lib/beta/equipment";

type BadgeKey = "betaEquipmentAvailable" | "betaEquipmentUnavailable" | "betaEquipmentDirectUse";

/**
 * 사용 가능 or 사용 불가, as the state badge the flow head already wears, and
 * 직접사용 가능 beside 사용 가능 on a machine a lab member runs themselves. An
 * available machine that is not direct use shows nothing there: 없으면 직접사용
 * 안되는 장비. 사용 불가 stands alone whoever usually runs the machine: beside it
 * 직접사용 가능 read as usable now, and the 평상시 직접 사용 that replaced it had
 * the owner asking what it meant. It takes the danger tone, because it is the
 * one a reader acts on.
 */
export default function EquipmentStatusBadge({
  status,
  directUse,
  t,
}: {
  readonly status: EquipmentStatus;
  readonly directUse: boolean;
  readonly t: (key: BadgeKey) => string;
}) {
  if (status.kind === "unavailable") {
    return (
      <span className="state-badge" data-tone="danger">
        {t("betaEquipmentUnavailable")}
      </span>
    );
  }
  return (
    <>
      <span className="state-badge" data-tone="ok">
        {t("betaEquipmentAvailable")}
      </span>
      {directUse ? (
        <span className="state-badge" data-tone="primary">
          {t("betaEquipmentDirectUse")}
        </span>
      ) : null}
    </>
  );
}
