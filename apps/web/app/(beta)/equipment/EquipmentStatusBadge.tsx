import type { EquipmentStatus } from "@/lib/beta/equipment";

type BadgeKey = "betaEquipmentAvailable" | "betaEquipmentUnavailable" | "betaEquipmentDirectUse" | "betaEquipmentUsualDirectUse";

/**
 * 사용 가능 or 사용 불가, as the state badge the flow head already wears, and
 * the usual access mode beside it on a machine a lab member runs themselves. A machine
 * that is not direct use shows nothing there: 없으면 직접사용 안되는 장비.
 * 사용 불가 takes the danger tone, because it is the one a reader acts on.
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
  return (
    <>
      {status.kind === "unavailable" ? (
        <span className="state-badge" data-tone="danger">
          {t("betaEquipmentUnavailable")}
        </span>
      ) : (
        <span className="state-badge" data-tone="ok">
          {t("betaEquipmentAvailable")}
        </span>
      )}
      {directUse ? (
        <span className="state-badge" data-tone="primary">
          {t(status.kind === "unavailable" ? "betaEquipmentUsualDirectUse" : "betaEquipmentDirectUse")}
        </span>
      ) : null}
    </>
  );
}
