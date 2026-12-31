export interface ValidityInfo {
  expiry: Date | null;
  expired: boolean;
  warning: boolean;
  label: string;
  exactLabel: string;
}

export function getValidityInfo(
  usedAt: string | null | undefined,
  packageName: string | null | undefined,
  durationHours?: number,
): ValidityInfo {
  if (!usedAt) {
    return { expiry: null, expired: false, warning: false, label: 'Pending', exactLabel: 'ভাউচার সক্রিয় হওয়া বাকি' };
  }

  const normalizedName = packageName ?? '';
  let hours = durationHours;
  if (!hours) {
    if (normalizedName.includes('ডেইলি') || normalizedName.includes('daily') || normalizedName.includes('1 day')) hours = 12;
    else if (normalizedName.includes('টিভি') || normalizedName.includes('মাসিক') || normalizedName.includes('30 day')) hours = 720;
    else if (normalizedName.includes('সাপ্তাহিক') || normalizedName.includes('weekly') || normalizedName.includes('7 day')) hours = 168;
  }

  if (!hours) {
    return { expiry: null, expired: false, warning: false, label: 'Unknown', exactLabel: 'মেয়াদ নির্ধারিত নয়' };
  }

  const expiry = new Date(new Date(usedAt).getTime() + hours * 60 * 60 * 1000);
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
