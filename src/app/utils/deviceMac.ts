export const ACTIVE_VOUCHER_MAC_KEY = "activeVoucherDeviceMac";

declare global {
  interface Window {
    deviceMacAddress?: unknown;
    deviceName?: unknown;
  }
}

function readDeviceName() {
  const params = new URLSearchParams(window.location.search);
  const injectedName = window.deviceName;
  const name = [
    typeof injectedName === "string" ? injectedName : null,
    params.get("deviceName"),
    params.get("hostname"),
  ].find((value) => typeof value === "string" && value.trim());
  return name?.trim().slice(0, 80) || undefined;
}

export function getDeviceMacStatus() {
  const params = new URLSearchParams(window.location.search);
  const candidates = [
    window.deviceMacAddress,
    params.get("mac"),
  ];
  const mac = candidates
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.replace(/[^a-fA-F0-9]/g, '').toUpperCase())
    .find((value) => /^[A-F0-9]{12}$/.test(value));

  return {
    mac,
    deviceName: readDeviceName(),
    isPrivate: !!mac && ['2', '6', 'A', 'E'].includes(mac[1]),
  };
}
