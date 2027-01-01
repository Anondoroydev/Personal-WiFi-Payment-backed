export interface ValidityInfo {
  expiry: Date | null;
  expired: boolean;
  warning: boolean;
  label: string;
  exactLabel: string;
}

function getDurationHours(packageName: string | null | undefined, duration: number | undefined) {
  const name = (packageName ?? "").toLowerCase();
  if (name.includes("টিভি") || name.includes("tv") || name.includes("মাসিক") || name.includes("monthly") || name.includes("30 day")) return 720;
  if (name.includes("সাপ্তাহিক") || name.includes("weekly") || name.includes("7 day")) return 168;
  if (name.includes("ডেইলি") || name.includes("daily") || name.includes("1 day")) return 12;

  if (duration === 30 || duration === 720) return 720;
  if (duration === 7 || duration === 168) return 168;
  if (duration === 1) return 12;
  return duration;
}

export function getValidityInfo(
  usedAt: string | null | undefined,
  packageName: string | null | undefined,
  duration?: number,
  serverExpiresAt?: string | null,
): ValidityInfo {
  const parsedServerExpiry = serverExpiresAt ? new Date(serverExpiresAt) : null;
  const hasServerExpiry = !!parsedServerExpiry && Number.isFinite(parsedServerExpiry.getTime());
  if (!usedAt && !hasServerExpiry) {
    return { expiry: null, expired: false, warning: false, label: 'Pending', exactLabel: 'ভাউচার সক্রিয় হওয়া বাকি' };
  }

  const hours = getDurationHours(packageName, duration);
  const expiry = hasServerExpiry
    ? parsedServerExpiry
    : hours && usedAt
      ? new Date(new Date(usedAt).getTime() + hours * 60 * 60 * 1000)
      : null;
  if (!expiry) {
    return { expiry: null, expired: false, warning: false, label: 'Unknown', exactLabel: 'মেয়াদ নির্ধারিত নয়' };
  }
  const remaining = expiry.getTime() - Date.now();
  const expired = remaining <= 0;
  const warning = !expired && remaining <= 24 * 60 * 60 * 1000;

  if (expired) return { expiry, expired, warning, label: 'Expired', exactLabel: expiry.toLocaleString('bn-BD') };

  const totalMinutes = Math.max(0, Math.floor(remaining / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hoursLeft = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  const seconds = Math.max(0, Math.floor((remaining % 60000) / 1000));
  const label = `${days}d ${hoursLeft}h ${minutes}m ${seconds}s`;
  return { expiry, expired, warning, label, exactLabel: expiry.toLocaleString('bn-BD') };
}
