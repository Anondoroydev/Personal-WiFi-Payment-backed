const ESTIMATED_AVERAGE_MBPS = 1;
const GIGABYTES_PER_HOUR_AT_AVERAGE_SPEED = (ESTIMATED_AVERAGE_MBPS * 1_000_000 * 60 * 60) / 8 / 1_000_000_000;

export interface UsageEstimate {
  elapsedLabel: string;
  approximateGigabytes: number;
}

export function getUsageEstimate(
  connectedAt: string | null | undefined,
  durationHours?: number,
  now = Date.now(),
): UsageEstimate | null {
  if (!connectedAt) return null;

  const connectedAtMs = Date.parse(connectedAt);
  if (!Number.isFinite(connectedAtMs)) return null;

  const packageLimitMs = durationHours && durationHours > 0
    ? durationHours * 60 * 60 * 1000
    : Number.POSITIVE_INFINITY;
  const elapsedMs = Math.min(Math.max(0, now - connectedAtMs), packageLimitMs);
  const totalSeconds = Math.floor(elapsedMs / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  const elapsedLabel = [
    days > 0 ? `${days} দিন` : null,
    `${hours} ঘণ্টা`,
    `${minutes} মিনিট`,
    `${seconds} সেকেন্ড`,
  ].filter(Boolean).join(' ');

  return {
    elapsedLabel,
    approximateGigabytes: Number(
      ((elapsedMs / 3_600_000) * GIGABYTES_PER_HOUR_AT_AVERAGE_SPEED).toFixed(2),
    ),
  };
}
