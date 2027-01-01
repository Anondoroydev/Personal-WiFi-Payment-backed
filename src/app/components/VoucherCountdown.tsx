import { useEffect, useState } from 'react';

interface VoucherCountdownProps {
  packageName: string;
  expiresAt?: string | null;
  showCountdown?: boolean;
  connected?: boolean;
  cancelled?: boolean;
  onlineSeconds?: number;
  dataUsedBytes?: number;
  className?: string;
}

function formatOnlineTime(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return `${days} দিন ${hours} ঘণ্টা ${minutes} মিনিট`;
}

export function VoucherCountdown({
  packageName,
  expiresAt,
  showCountdown = true,
  connected = false,
  cancelled = false,
  onlineSeconds = 0,
  dataUsedBytes = 0,
  className = '',
}: VoucherCountdownProps) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!showCountdown || !expiresAt) return;
    const interval = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [expiresAt, showCountdown]);

  const expiry = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const validExpiry = Number.isFinite(expiry);
  const remaining = validExpiry ? Math.max(0, Math.floor((expiry - now) / 1000)) : 0;
  const expired = validExpiry && remaining === 0;
  const parts = [
    { value: Math.floor(remaining / 86400), label: 'দিন' },
    { value: Math.floor((remaining % 86400) / 3600), label: 'ঘণ্টা' },
    { value: Math.floor((remaining % 3600) / 60), label: 'মিনিট' },
    { value: remaining % 60, label: 'সেকেন্ড' },
  ];

  return (
    <article className={`rounded-3xl border border-slate-200 bg-gradient-to-br from-white to-emerald-50 p-4 text-center shadow-sm ${className}`}>
      <p className="text-sm font-bold text-slate-800">{packageName}</p>
      {showCountdown && validExpiry && !cancelled ? (
        <div className={`mx-auto mt-3 flex h-48 w-48 items-center justify-center rounded-full border-[9px] ${
          expired ? 'border-slate-300' : 'border-emerald-500'
        } bg-white p-3 shadow-[0_0_0_6px_rgba(16,185,129,0.10)]`}>
          <div role="timer" aria-live="off" className="w-full">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-500">
              {expired ? 'মেয়াদ শেষ' : 'মেয়াদ বাকি'}
            </p>
            <div className="grid grid-cols-2 gap-x-2 gap-y-1">
              {parts.map((part) => (
                <div key={part.label} className="flex flex-col items-center">
                  <span className="text-2xl font-black leading-none text-slate-900">
                    {new Intl.NumberFormat('bn-BD').format(part.value)}
                  </span>
                  <span className="mt-1 text-[10px] font-semibold text-slate-500">{part.label}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex min-h-32 w-full flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 py-5">
          {(cancelled || validExpiry) && (
            <p className="font-bold text-slate-800">
              {cancelled ? 'ভাউচার বাতিল করা হয়েছে' : (expired ? 'মেয়াদ শেষ' : 'কানেক্ট হলে countdown দেখাবে')}
            </p>
          )}
          {validExpiry && <p className="mt-1 text-sm text-slate-600">{cancelled ? 'আগের মেয়াদ শেষের সময়' : 'মেয়াদ শেষ'}: {new Date(expiry).toLocaleString('bn-BD')}</p>}
        </div>
      )}
      {validExpiry && showCountdown && (
        <p className="mt-3 text-xs font-medium text-slate-600">
          মেয়াদ শেষ: {new Date(expiry).toLocaleString('bn-BD')}
        </p>
      )}
      <div className="mt-3 flex items-center justify-center gap-2 text-xs font-semibold">
        <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-slate-300'}`} />
        <span className={connected ? 'text-emerald-700' : 'text-slate-500'}>
          {cancelled ? 'Cancelled' : connected ? 'Connected' : 'Disconnected'}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-left text-xs">
        <div className="rounded-xl bg-white px-3 py-2">
          <p className="font-semibold text-slate-500">Online time</p>
          <p className="mt-1 font-bold text-slate-800">{formatOnlineTime(onlineSeconds)}</p>
        </div>
        <div className="rounded-xl bg-white px-3 py-2">
          <p className="font-semibold text-slate-500">GB usage</p>
          <p className="mt-1 font-bold text-slate-800">{(Math.max(0, dataUsedBytes) / 1_073_741_824).toFixed(2)} GB</p>
        </div>
      </div>
    </article>
  );
}
