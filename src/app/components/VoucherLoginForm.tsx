import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wifi, Key, User, ArrowRight, ShieldCheck, Info, Zap, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { api, MyVoucherSession } from '../services/api';
import { PENDING_VOUCHER_PAYMENT_KEY } from '../utils/events';
import { getValidityInfo } from '../utils/validity';
import { ACTIVE_VOUCHER_MAC_KEY, getDeviceMacStatus } from '../utils/deviceMac';
import { VoucherCountdown } from './VoucherCountdown';

// Router login target and optional branding
const ROUTER_IP = (import.meta as any).env?.VITE_MIKROTIK_IP ?? 'http://10.10.10.1';
const SITE_LOGO = (import.meta as any).env?.VITE_SITE_LOGO ?? undefined;
const SITE_NAME = (import.meta as any).env?.VITE_SITE_NAME ?? undefined;
interface ApprovedVoucherPayment {
  id: string;
  status: string;
  voucherUsername?: string;
  voucherPassword?: string;
  wifiPassword?: string;
  voucherId?: string;
  packageDuration?: number;
  packageName: string;
  approvedAt?: string | null;
  expiresAt?: string | null;
  voucherCancelledAt?: string | null;
  createdAt?: string;
}

interface VoucherLoginFormProps {
  walletBalance: number;
  onVoucherStatusChange?: (status: MyVoucherSession | null) => void;
}

function isConnectableVoucher(payment: ApprovedVoucherPayment) {
  return (
    payment.status === 'completed' &&
    !!payment.voucherId &&
    !!payment.voucherUsername &&
    !!(payment.voucherPassword || payment.wifiPassword) &&
    !payment.voucherCancelledAt &&
    !getValidityInfo(payment.approvedAt, payment.packageName, payment.packageDuration, payment.expiresAt).expired
  );
}

function getLatestApprovedVoucher(payments: ApprovedVoucherPayment[] | undefined) {
  return payments
    ?.filter(isConnectableVoucher)
    .sort(
      (first, second) =>
        Date.parse(second.createdAt ?? '') - Date.parse(first.createdAt ?? ''),
    )[0];
}

export function VoucherLoginForm({ walletBalance, onVoucherStatusChange }: VoucherLoginFormProps) {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [privateMacWarning, setPrivateMacWarning] = useState(false);
  const [macCheckComplete, setMacCheckComplete] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [latestVoucher, setLatestVoucher] = useState<{
    id: string;
    voucherId?: string;
    username: string;
    password: string;
    packageName: string;
    packageDuration?: number;
    usedAt?: string | null;
    expiresAt?: string | null;
  } | null>(null);
  const [connectionMessage, setConnectionMessage] = useState('');
  const [voucherSession, setVoucherSession] = useState<MyVoucherSession | null>(null);
  const [isBrowserOnline, setIsBrowserOnline] = useState(() => navigator.onLine);
  const [macChanged, setMacChanged] = useState(false);
  const credentialsEdited = useRef(false);
  const autoConnectAttempted = useRef<string | null>(null);
  const macRetryButton = useRef<HTMLButtonElement>(null);

  const refreshMacStatus = useCallback(() => {
    const status = getDeviceMacStatus();
    const activeMac = sessionStorage.getItem(ACTIVE_VOUCHER_MAC_KEY);
    if (activeMac && status.mac && activeMac !== status.mac) setMacChanged(true);
    setPrivateMacWarning(status.isPrivate);
    setMacCheckComplete(true);
  }, []);

  const rememberActiveDeviceMac = () => {
    const mac = getDeviceMacStatus().mac;
    if (mac) sessionStorage.setItem(ACTIVE_VOUCHER_MAC_KEY, mac);
    else sessionStorage.removeItem(ACTIVE_VOUCHER_MAC_KEY);
    setMacChanged(false);
  };

  useEffect(() => {
    refreshMacStatus();
    window.addEventListener('focus', refreshMacStatus);
    document.addEventListener('visibilitychange', refreshMacStatus);
    return () => {
      window.removeEventListener('focus', refreshMacStatus);
      document.removeEventListener('visibilitychange', refreshMacStatus);
    };
  }, [refreshMacStatus]);

  useEffect(() => {
    if (privateMacWarning) macRetryButton.current?.focus({ preventScroll: true });
  }, [privateMacWarning]);

  useEffect(() => {
    const handleOnline = () => setIsBrowserOnline(true);
    const handleOffline = () => {
      setIsBrowserOnline(false);
      setVoucherSession((current) => current ? { ...current, connectedOnThisDevice: false } : current);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let checking = false;
    const clearSessionState = () => {
      sessionStorage.removeItem(ACTIVE_VOUCHER_MAC_KEY);
      setVoucherSession(null);
      onVoucherStatusChange?.(null);
      setLatestVoucher(null);
      setConnectionMessage('');
      setUsername('');
      setPassword('');
      credentialsEdited.current = false;
    };
    const checkApprovedVoucher = async () => {
      if (!macCheckComplete) return;
      if (!localStorage.getItem('userToken')) {
        clearSessionState();
        return;
      }
      if (checking) return;
      checking = true;
      try {
        const device = getDeviceMacStatus();
        const deviceMac = device.mac;
        const shouldHeartbeat =
          !!deviceMac && sessionStorage.getItem(ACTIVE_VOUCHER_MAC_KEY) === deviceMac;
        const [initialSession, data] = await Promise.all([
          api.getMyVoucherSession(deviceMac, device.deviceName, shouldHeartbeat),
          api.getUserPayments(undefined, { limit: 5 }),
        ]);
        let session = initialSession;
        const currentUrl = new URL(window.location.href);
        if (currentUrl.searchParams.get('hotspotConnected') === '1') {
          if (!deviceMac) {
            currentUrl.searchParams.delete('hotspotConnected');
            window.history.replaceState({}, '', currentUrl);
            toast.error('Hotspot login হয়েছে, কিন্তু ডিভাইস MAC পাওয়া যায়নি। MAC-সহ পেজ থেকে আবার সংযোগ দিন।');
            return;
          }
          if (!session.hasValidVoucher || !session.voucherId) {
            currentUrl.searchParams.delete('hotspotConnected');
            window.history.replaceState({}, '', currentUrl);
            toast.error('Hotspot login হয়েছে, কিন্তু আপনার বৈধ ভাউচার পাওয়া যায়নি। আবার লগইন করে চেষ্টা করুন।');
            return;
          }
          try {
            await api.confirmVoucherConnection(
              session.voucherId,
              deviceMac,
              device.deviceName,
            );
            rememberActiveDeviceMac();
            session = await api.getMyVoucherSession(deviceMac, device.deviceName, true);
            currentUrl.searchParams.delete('hotspotConnected');
            window.history.replaceState({}, '', currentUrl);
          } catch {
            toast.error('Hotspot login হয়েছে, কিন্তু সংযোগ সার্ভারে নথিভুক্ত করা যায়নি। আবার চেষ্টা করুন।');
            return;
          }
        }
        if (!active) return;
        setVoucherSession(session);
        onVoucherStatusChange?.(session);

        const pendingPaymentId = localStorage.getItem(PENDING_VOUCHER_PAYMENT_KEY);
        const approvedPayments = data.payments as ApprovedVoucherPayment[] | undefined;
        const currentPayment = approvedPayments?.find((payment) => {
          if (
            payment.voucherId !== session.voucherId ||
            payment.status !== 'completed' ||
            payment.voucherCancelledAt
          ) {
            return false;
          }
          return !session.expiresAt || !getValidityInfo(
            payment.approvedAt,
            payment.packageName,
            payment.packageDuration,
            session.expiresAt,
          ).expired;
        });
        const pendingPayment = approvedPayments?.find(
          (payment) => payment.id === pendingPaymentId && isConnectableVoucher(payment),
        );
        const approved = session.hasValidVoucher
          ? currentPayment ?? pendingPayment ?? getLatestApprovedVoucher(approvedPayments)
          : getLatestApprovedVoucher(approvedPayments);
        const voucherUsername = session.hasValidVoucher
          ? session.username ?? approved?.voucherUsername
          : approved?.voucherUsername;
        const voucherPassword = session.hasValidVoucher
          ? session.password ?? approved?.voucherPassword ?? approved?.wifiPassword
          : approved?.voucherPassword || approved?.wifiPassword;

        if (session.hasValidVoucher && session.voucherId && voucherUsername && voucherPassword) {
          setLatestVoucher({
            id: approved?.id ?? session.voucherId,
            voucherId: session.voucherId,
            username: voucherUsername,
            password: voucherPassword,
            packageName: session.packageName ?? approved?.packageName ?? 'প্যাকেজ',
            packageDuration: session.packageDuration ?? approved?.packageDuration,
            usedAt: null,
            expiresAt: session.expiresAt,
          });
          if (!credentialsEdited.current) {
            setUsername(voucherUsername);
            setPassword(voucherPassword);
          }
          if (session.connectedOnThisDevice && pendingPaymentId && approved?.id === pendingPaymentId) {
            localStorage.removeItem(PENDING_VOUCHER_PAYMENT_KEY);
            autoConnectAttempted.current = null;
          }

          if (pendingPaymentId && approved?.id === pendingPaymentId && !session.connectedOnThisDevice && !autoConnectAttempted.current) {
            if (!deviceMac) {
              setConnectionMessage('');
            } else if (getDeviceMacStatus().isPrivate || privateMacWarning) {
              setPrivateMacWarning(true);
              setConnectionMessage('Private/Random MAC পাওয়া গেছে। Device MAC নির্বাচন করে “আবার পরীক্ষা করুন” চাপুন।');
            } else if (approved.voucherId) {
              autoConnectAttempted.current = approved.id;
              setConnectionMessage('ভাউচার দিয়ে hotspot login পাঠানো হচ্ছে। সফল হলে server countdown চালু হবে।');
              await api.activateVoucher(approved.voucherId);
              rememberActiveDeviceMac();
              submitRouterLogin(voucherUsername, voucherPassword, '_blank');
            }
          }
        } else if (approved) {
          const fallbackUsername = approved.voucherUsername;
          const fallbackPassword = approved.voucherPassword || approved.wifiPassword;
          if (!fallbackUsername || !fallbackPassword) return;

          setLatestVoucher({
            id: approved.id,
            voucherId: approved.voucherId,
            username: fallbackUsername,
            password: fallbackPassword,
            packageName: approved.packageName,
            packageDuration: approved.packageDuration,
            usedAt: approved.approvedAt,
            expiresAt: approved.expiresAt,
          });
          if (!credentialsEdited.current) {
            setUsername(fallbackUsername);
            setPassword(fallbackPassword);
          }
        } else {
          setLatestVoucher(null);
          if (!credentialsEdited.current) {
            setUsername('');
            setPassword('');
          }
        }
      } catch (error) {
        if (active) {
          const message = error instanceof Error ? error.message : 'ভাউচার/সংযোগ অবস্থা লোড করা যায়নি। আবার চেষ্টা করুন।';
          setVoucherSession(null);
          onVoucherStatusChange?.(null);
          if (message.includes('Unauthorized')) {
            localStorage.removeItem('userToken');
            localStorage.removeItem('refreshToken');
            localStorage.removeItem('currentUser');
            clearSessionState();
          } else {
            toast.error(`ভাউচার/সংযোগ অবস্থা লোড করা যায়নি: ${message}`);
          }
        }
      } finally {
        checking = false;
      }

    };

    void checkApprovedVoucher();
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void checkApprovedVoucher();
    }, 30000);
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== 'userToken' && event.key !== null) return;
      if (event.newValue) void checkApprovedVoucher();
      else clearSessionState();
    };
    const handlePurchaseUpdate = () => {
      void checkApprovedVoucher();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void checkApprovedVoucher();
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('payments_updated', handlePurchaseUpdate);
    window.addEventListener('vouchers_updated', handlePurchaseUpdate);
    window.addEventListener('focus', handlePurchaseUpdate);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('payments_updated', handlePurchaseUpdate);
      window.removeEventListener('vouchers_updated', handlePurchaseUpdate);
      window.removeEventListener('focus', handlePurchaseUpdate);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [macCheckComplete, privateMacWarning, onVoucherStatusChange]);

  const handleAutoFill = async () => {
    if (!localStorage.getItem('userToken')) {
      toast.error('ভাউচার অটো-ফিল করার জন্য আগে লগইন করুন।');
      return;
    }

    setReloading(true);
    try {
      const device = getDeviceMacStatus();
      const [session, data] = await Promise.all([
        api.getMyVoucherSession(
          device.mac,
          device.deviceName,
          !!device.mac && sessionStorage.getItem(ACTIVE_VOUCHER_MAC_KEY) === device.mac,
        ),
        api.getUserPayments(undefined, { limit: 5 }),
      ]);
      setVoucherSession(session);
      onVoucherStatusChange?.(session);
      const approved = getLatestApprovedVoucher(data.payments as ApprovedVoucherPayment[] | undefined);
      const voucherUsername = session.hasValidVoucher ? session.username : approved?.voucherUsername;
      const voucherPassword = session.hasValidVoucher
        ? session.password
        : approved?.voucherPassword || approved?.wifiPassword;

      if ((!session.hasValidVoucher && !approved) || !voucherUsername || !voucherPassword) {
        setLatestVoucher(null);
        toast.info('কোনো অনুমোদিত ভাউচার পাওয়া যায়নি।');
        return;
      }

      setLatestVoucher({
        id: approved?.id ?? session.voucherId ?? '',
        voucherId: session.voucherId ?? approved?.voucherId,
        username: voucherUsername,
        password: voucherPassword,
        packageName: session.packageName ?? approved?.packageName ?? 'প্যাকেজ',
        packageDuration: session.packageDuration ?? approved?.packageDuration,
        usedAt: session.hasValidVoucher ? null : approved?.approvedAt,
        expiresAt: session.expiresAt ?? approved?.expiresAt,
      });
      credentialsEdited.current = false;
      setUsername(voucherUsername);
      setPassword(voucherPassword);
      toast.success('সর্বশেষ অনুমোদিত ভাউচার বসানো হয়েছে।');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'ভাউচার লোড করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setReloading(false);
    }
  };

  const submitRouterLogin = (loginUsername: string, loginPassword: string, target: '_blank' | '_self') => {
    setLoading(true);
    window.setTimeout(() => {
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = `${ROUTER_IP}/login`;
      form.target = target;
      const returnUrl = new URL(window.location.href);
      returnUrl.searchParams.set('hotspotConnected', '1');

      const usernameInput = document.createElement('input');
      usernameInput.type = 'hidden';
      usernameInput.name = 'username';
      usernameInput.value = loginUsername;

      const passwordInput = document.createElement('input');
      passwordInput.type = 'hidden';
      passwordInput.name = 'password';
      passwordInput.value = loginPassword;

      const destinationInput = document.createElement('input');
      destinationInput.type = 'hidden';
      destinationInput.name = 'dst';
      destinationInput.value = returnUrl.toString();

      form.append(usernameInput, passwordInput, destinationInput);
      document.body.appendChild(form);
      try {
        setLoading(false);
        form.submit();
        if (target === '_blank') {
          window.setTimeout(() => form.remove(), 1000);
        }
      } catch (error) {
        form.remove();
        setLoading(false);
        toast.error(error instanceof Error ? error.message : 'রাউটারে কানেক্ট করা যায়নি। আবার চেষ্টা করুন।');
      }
    }, target === '_self' ? 1200 : 450);
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!latestVoucher) {
      toast.info(walletBalance > 0 ? 'Package page থেকে voucher কিনুন।' : 'টাকা Add করে বা package page থেকে voucher কিনুন।');
      return;
    }
    if (getValidityInfo(
      latestVoucher.usedAt,
      latestVoucher.packageName,
      latestVoucher.packageDuration,
      latestVoucher.expiresAt,
    ).expired) {
      setLatestVoucher(null);
      toast.info('ভাউচারের মেয়াদ শেষ। নতুন voucher কিনুন।');
      return;
    }
    if (privateMacWarning || getDeviceMacStatus().isPrivate) {
      setPrivateMacWarning(true);
      toast.error('Private/Random MAC ব্যবহার করা যাবে না। Device MAC নির্বাচন করে reconnect করুন।');
      return;
    }
    if (!username.trim() || !password.trim()) {
      toast.error('ইউজারনেম ও পাসওয়ার্ড দিন');
      return;
    }

    if (!latestVoucher.voucherId) {
      toast.error('ভাউচার তথ্য পাওয়া যায়নি। আবার Auto Fill করুন।');
      return;
    }

    setLoading(true);
    try {
      await api.activateVoucher(latestVoucher.voucherId);
      rememberActiveDeviceMac();
      setVoucherSession((current) => current ? { ...current, connectedOnThisDevice: false } : current);
      toast.success('রাউটারে লগইন পাঠানো হয়েছে; সফল হলে server countdown চালু হবে।');
      submitRouterLogin(username, password, '_blank');
    } catch (error) {
      setLoading(false);
      const message = error instanceof Error ? error.message : 'অজানা সমস্যা';
      toast.error(`ভাউচার সক্রিয় করা যায়নি: ${message}`);
    }
  };

  const voucherValidity = latestVoucher
    ? getValidityInfo(latestVoucher.usedAt, latestVoucher.packageName, latestVoucher.packageDuration, latestVoucher.expiresAt)
    : null;
  const hasActiveVoucher = !!latestVoucher && !voucherValidity?.expired;
  const connectFormDisabled = false;
  const deviceMac = getDeviceMacStatus().mac;
  const showActiveCountdown =
    !!deviceMac &&
    !!voucherSession?.connectedOnThisDevice &&
    isBrowserOnline &&
    !privateMacWarning &&
    !macChanged &&
    hasActiveVoucher &&
    !!latestVoucher?.expiresAt;

  // Redesigned hero + card layout: unique, modern, and mobile-first
  return (
    <section
      aria-labelledby="voucher-login"
      className="relative -mx-4 w-[calc(100%_+_2rem)] bg-cover bg-center px-4 py-8 sm:-mx-6 sm:w-[calc(100%_+_3rem)] sm:px-6"
      style={{
        backgroundImage:
          "linear-gradient(135deg, rgba(15, 23, 42, .78), rgba(88, 28, 135, .68)), url('https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=1920&q=80')",
      }}
    >
      <div className="relative grid grid-cols-1 md:grid-cols-12 gap-6 items-stretch">
        {/* Left: Decorative panel (illustration + benefits) */}
        <aside className="hidden md:flex md:col-span-5 md:order-1 items-center">
          <div className="w-full rounded-3xl bg-gradient-to-br from-sky-600 via-indigo-600 to-violet-600 p-6 sm:p-8 text-white shadow-2xl overflow-hidden">
            <div className="flex items-start gap-4">
              <div className="flex-shrink-0">
                <div className="w-14 h-14 rounded-lg bg-white/10 flex items-center justify-center">
                  <Wifi className="w-7 h-7 text-white" />
                </div>
              </div>

              <div>
                <h2 id="voucher-login" className="text-xl sm:text-2xl font-bold">দ্রুত ও নিরাপদ কানেক্ট</h2>
                <p className="mt-2 text-sm text-white/90">ভাউচার ব্যবহার করে মেকানিক্যাল কাজ ছাড়া অনায়াসে ইন্টারনেট চালু করুন।</p>

                <ul className="mt-4 space-y-2 text-sm">
                  <li className="flex items-center gap-3"><span className="inline-flex items-center justify-center w-7 h-7 rounded bg-white/10"> <Zap className="w-4 h-4 text-white" /> </span> দ্রুত কনেক্ট</li>
                  <li className="flex items-center gap-3"><span className="inline-flex items-center justify-center w-7 h-7 rounded bg-white/10"> <ShieldCheck className="w-4 h-4 text-white" /> </span> নিরাপদ ও ভেরিফাইড</li>
                  <li className="flex items-center gap-3"><span className="inline-flex items-center justify-center w-7 h-7 rounded bg-white/10"> <Info className="w-4 h-4 text-white" /> </span> প্যাকেজ ভিত্তিক ভাউচার</li>
                </ul>


                <div className="mt-6 flex items-center gap-3 text-sm text-white/80">
                  {SITE_LOGO ? <img src={SITE_LOGO} alt={SITE_NAME ?? 'Logo'} className="w-8 h-8 object-contain rounded" /> : <div className="px-2 py-1 bg-white/10 rounded">{SITE_NAME ?? document.title ?? 'WiFi Provider'}</div>}
                  <span className="font-medium">{SITE_NAME ?? 'WiFi রিচার্জ'}</span>
                </div>
              </div>
            </div>

            {/* soft background shapes */}
            <svg className="hidden sm:block absolute -right-10 -top-10 opacity-10" width="220" height="220" viewBox="0 0 220 220" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden>
              <rect x="10" y="10" width="200" height="200" rx="40" fill="white" opacity="0.03" />
            </svg>
          </div>
        </aside>

        {/* Right: Elevated card with compact, clear form */}
        <div className="md:col-span-7 order-1 md:order-2 flex items-center justify-center">
          <div className="w-full min-w-0 bg-white rounded-3xl shadow-2xl p-6 sm:p-8">
            {showActiveCountdown ? (
              <div className="flex min-h-[380px] flex-col items-center justify-center text-center">
                <div className="mb-4 flex items-center gap-2 text-lg font-bold text-emerald-800">
                  <Wifi className="h-5 w-5" />
                  <span>আপনি WiFi-তে connected</span>
                </div>
                <VoucherCountdown
                  packageName={latestVoucher?.packageName ?? 'প্যাকেজ'}
                  expiresAt={latestVoucher?.expiresAt}
                  connected
                  onlineSeconds={voucherSession?.onlineSeconds}
                  dataUsedBytes={voucherSession?.dataUsedBytes}
                  className="w-full max-w-sm"
                />
                <div className="mt-4 w-full rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Voucher Username</p>
                  <p className="mt-1 break-all font-mono text-sm font-black text-slate-900">{latestVoucher?.username}</p>
                </div>
              </div>
            ) : (
              <>
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-lg bg-gradient-to-tr from-indigo-600 to-fuchsia-600 flex items-center justify-center text-white shadow">
                  <Wifi className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-semibold text-slate-900">ভাউচার লগইন</h3>
                  <p className="text-sm text-slate-500">ভাউচার ইউজারনেম ও পাসওয়ার্ড দিয়ে লগইন করুন</p>
                </div>
              </div>

              <div className="hidden sm:flex items-center gap-3">
                <span className="text-xs text-slate-400">Protected</span>
                <span className="inline-flex items-center gap-2 bg-slate-50 px-2 py-1 rounded text-xs text-slate-500">
                  <Key className="w-3 h-3" /> Router
                </span>
              </div>
            </div>

            <form onSubmit={handleConnect} className="space-y-4">
              {!hasActiveVoucher && (
                <div role="group" aria-label="Balance এবং voucher options" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => navigate('/add-balance')}
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-left transition hover:border-emerald-300 hover:bg-emerald-100"
                  >
                    <span className="block text-sm font-bold text-emerald-900">টাকা Add করুন</span>
                    <span className="mt-1 block text-xs text-emerald-700">Wallet balance recharge</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/')}
                    className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-left transition hover:border-indigo-300 hover:bg-indigo-100"
                  >
                    <span className="block text-sm font-bold text-indigo-900">Voucher কিনুন</span>
                    <span className="mt-1 block text-xs text-indigo-700">
                      {walletBalance > 0 ? 'Available balance দিয়ে package নির্বাচন' : 'Package page খুলুন'}
                    </span>
                  </button>
                </div>
              )}
              {privateMacWarning && (
                <div role="dialog" aria-modal="true" aria-labelledby="private-mac-title" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
                  <div className="w-full max-w-lg rounded-2xl bg-white p-6 text-center shadow-2xl">
                    <ShieldCheck className="mx-auto h-12 w-12 text-red-600" />
                    <h3 id="private-mac-title" className="mt-3 text-xl font-bold text-slate-900">Private/Random MAC শনাক্ত হয়েছে</h3>
                    <p className="mt-2 text-sm text-slate-600">
                      Wi-Fi settings থেকে MAC type “Phone MAC / Device MAC” করুন, Wi-Fi reconnect করুন, তারপর আবার পরীক্ষা করুন। Device MAC না হওয়া পর্যন্ত voucher login বন্ধ থাকবে।
                    </p>
                    <button ref={macRetryButton} type="button" onClick={refreshMacStatus} className="mt-5 rounded-lg bg-slate-900 px-5 py-2.5 text-white">
                      আবার পরীক্ষা করুন
                    </button>
                  </div>
                </div>
              )}
              {connectionMessage && (
                <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
                  {connectionMessage}
                </div>
              )}
              {latestVoucher && voucherValidity && !latestVoucher.usedAt && (
                <div className={`rounded-xl border p-4 text-sm ${voucherValidity.expired ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
                  <p className="font-bold">{latestVoucher.packageName}</p>
                  {voucherValidity.label !== 'Pending' && (
                    <p className="mt-1">
                      {voucherValidity.expired ? 'ভাউচারের মেয়াদ শেষ' : `আরও ${voucherValidity.label} বাকি`}
                    </p>
                  )}
                  {voucherValidity.expiry && <p className="mt-1 text-xs">মেয়াদ শেষ: {voucherValidity.exactLabel}</p>}
                </div>
              )}
              {/* Mobile compact header: shown only on phones for quick actions */}
              <div className="md:hidden flex items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-3">
                  {SITE_LOGO ? <img src={SITE_LOGO} alt={SITE_NAME ?? 'Logo'} className="w-8 h-8 object-contain rounded" /> : <div className="w-8 h-8 bg-slate-100 rounded flex items-center justify-center text-sm">Wi</div>}
                  <div>
                    <div className="text-sm font-medium">{SITE_NAME ?? 'WiFi'}</div>
                    <div className="text-xs text-slate-400">ভাউচার লগইন</div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button onClick={handleAutoFill} type="button" disabled={reloading} className="inline-flex items-center gap-2 bg-slate-100 px-3 py-2 rounded text-sm disabled:opacity-50">
                    {reloading ? 'লোড হচ্ছে...' : 'Auto'}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-12">
                  <label htmlFor="voucher-username" className="block text-xs font-medium text-slate-600 mb-2">ইউজারনেম</label>
                  <div className="relative">
                    <input id="voucher-username" disabled={connectFormDisabled} value={username} onChange={(e) => { credentialsEdited.current = true; setUsername(e.target.value); }} className="w-full rounded-xl border border-slate-200 px-4 py-4 sm:py-3 text-base sm:text-lg font-mono placeholder-slate-400 focus:ring-2 focus:ring-sky-200 disabled:cursor-not-allowed disabled:bg-slate-100" placeholder="Voucher Username" />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"><User className="w-4 h-4" /></div>
                  </div>
                </div>

                <div className="sm:col-span-12">
                  <label htmlFor="voucher-password" className="block text-xs font-medium text-slate-600 mb-2">পাসওয়ার্ড</label>
                  <div className="relative">
                    <input id="voucher-password" disabled={connectFormDisabled} type="password" value={password} onChange={(e) => { credentialsEdited.current = true; setPassword(e.target.value); }} className="w-full rounded-xl border border-slate-200 px-4 py-4 sm:py-3 text-base sm:text-lg font-mono placeholder-slate-400 focus:ring-2 focus:ring-sky-200 disabled:cursor-not-allowed disabled:bg-slate-100" placeholder="Voucher Password" />
                    <div className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"><Key className="w-4 h-4" /></div>
                  </div>
                </div>

                <div className="sm:col-span-12 flex flex-col sm:flex-row gap-3 mt-2">
                  <button type="submit" disabled={loading || privateMacWarning || connectFormDisabled} className="flex-1 inline-flex items-center justify-center gap-3 bg-gradient-to-r from-sky-600 to-indigo-600 text-white rounded-xl py-4 sm:py-3 text-base sm:text-lg font-semibold shadow-md disabled:cursor-not-allowed disabled:opacity-50">
                    {loading ? (<svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.928l3-2.647z"></path></svg>) : (<><span>কানেক্ট করুন</span><ArrowRight className="w-4 h-4" /></>) }
                  </button>

                </div>

                <div className="sm:col-span-12 flex items-center gap-3 text-sm text-slate-600 mt-1">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  <span>নিরাপদ ও ভেরিফাইড লগইন</span>
                </div>

                {/* small helper row with latest voucher info */}
                <div className="sm:col-span-12 mt-4 text-sm text-slate-500 hidden sm:block">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      {latestVoucher ? (
                        <>
                          <div className="text-sm font-medium">সর্বশেষ ভাউচার: <span className="font-mono">{latestVoucher.username}</span></div>
                          <div className="text-xs text-slate-400">প্যাকেজ: {latestVoucher.packageName}</div>
                        </>
                      ) : (
                        <div className="text-sm text-slate-400">সর্বশেষ অনুমোদিত ভাউচার দেখতে Auto Fill চাপুন</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={handleAutoFill} type="button" disabled={reloading} className="inline-flex items-center gap-2 bg-slate-100 px-3 py-2 rounded text-sm disabled:opacity-50">
                        {reloading ? 'লোড হচ্ছে...' : 'Auto Fill'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </form>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
