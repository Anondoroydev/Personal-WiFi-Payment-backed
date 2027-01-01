import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, LogOut, Wifi, ArrowLeft, Phone, CreditCard, Clock, Key, Copy, Check } from 'lucide-react';
import { api, MyVoucherSession } from '../services/api';
import { Transaction } from './Home';
import { copyToClipboard } from '../utils/clipboard';

import { subscribeToRealtimeEvents, notifyDataChanged } from '../utils/events';
import { formatBanglaDateTime } from '../utils/date';
import { ACTIVE_VOUCHER_MAC_KEY, getDeviceMacStatus } from '../utils/deviceMac';
import { VoucherCountdown } from '../components/VoucherCountdown';
import { toast } from 'sonner';

export default function UserProfile() {
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [copiedField, setCopiedField] = useState<{ id: string, type: 'user' | 'pass' } | null>(null);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [walletBalanceError, setWalletBalanceError] = useState('');
  const [profileDataError, setProfileDataError] = useState('');
  const [walletTransactions, setWalletTransactions] = useState<any[]>([]);
  const [walletRequests, setWalletRequests] = useState<any[]>([]);
  const [voucherSession, setVoucherSession] = useState<MyVoucherSession | null>(null);
  const [voucherSessionError, setVoucherSessionError] = useState('');
  const [showAddMoney, setShowAddMoney] = useState(false);
  const [addAmount, setAddAmount] = useState('');
  const [addMethod, setAddMethod] = useState<'bKash' | 'Nagad' | 'Rocket'>('bKash');
  const [addPhone, setAddPhone] = useState('');
  const [addTrx, setAddTrx] = useState('');
  const [addMacAddress, setAddMacAddress] = useState('');

  useEffect(() => {
    let unsubscribe: () => void;
    let unsubscribeWallet: () => void;
    let handleVisibility: () => void;

    // Check if user is logged in
    const userToken = localStorage.getItem('userToken');
    const userStr = localStorage.getItem('currentUser');

    if (!userToken || !userStr) {
      navigate('/login');
      return;
    }

    const user = JSON.parse(userStr);
    setCurrentUser(user);
    loadUserTransactions(user.id);
    if (new URLSearchParams(window.location.search).get('addBalance') === '1') {
      setShowAddMoney(true);
    }

    unsubscribe = subscribeToRealtimeEvents('payments', () => {
      loadUserTransactions(user.id, true);
    });
    unsubscribeWallet = subscribeToRealtimeEvents('wallet', () => {
      loadUserTransactions(user.id, true);
    });

    // Silent polling for cross-device real-time sync
    const interval = setInterval(() => {
      loadUserTransactions(user.id, true);
    }, 30000);

    handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadUserTransactions(user.id, true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (handleVisibility) {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (unsubscribe) {
        unsubscribe();
      }
      if (unsubscribeWallet) {
        unsubscribeWallet();
      }
      clearInterval(interval);
    };
  }, [navigate]);

  const loadUserTransactions = async (userId: string, silent: boolean = false) => {
    try {
      if (!silent && isInitialLoad) {
        setLoading(true);
      }

      const device = getDeviceMacStatus();
      const shouldHeartbeat =
        !!device.mac && sessionStorage.getItem(ACTIVE_VOUCHER_MAC_KEY) === device.mac;
      const sessionRequest = api.getMyVoucherSession(device.mac, device.deviceName, shouldHeartbeat)
        .then((session) => {
          setVoucherSessionError('');
          return session;
        })
        .catch((error) => {
          setVoucherSession(null);
          setVoucherSessionError(error instanceof Error ? error.message : 'Voucher session লোড করা যায়নি।');
          return null;
        });
      const [freshUser, paymentData, walletBalanceData, walletTx, walletReq, session] = await Promise.all([
        api.me().catch(() => null),
        api.getUserPayments(userId, { limit: 5 }).then((value) => ({ value })).catch((error) => ({ error })),
        api.getWalletBalance().then((value) => ({ value })).catch((error) => ({ error })),
        api.getWalletTransactions().catch(() => []),
        api.getWalletRequests().catch(() => []),
        sessionRequest,
      ]);

      if (freshUser) {
        const nextUser = {
          ...freshUser,
          phoneNumber: freshUser.phoneNumber ?? freshUser.phone,
        };
        setCurrentUser(nextUser);
        localStorage.setItem('currentUser', JSON.stringify(nextUser));
      }

      if ('value' in paymentData) {
        setTransactions(paymentData.value.payments || []);
        setProfileDataError('');
      } else {
        setProfileDataError(`লেনদেনের তথ্য লোড করা যায়নি: ${paymentData.error instanceof Error ? paymentData.error.message : 'আবার চেষ্টা করুন'}`);
      }
      if ('value' in walletBalanceData) {
        setWalletBalance(walletBalanceData.value.balance);
        setWalletBalanceError('');
      } else {
        setWalletBalanceError(`Wallet balance লোড করা যায়নি: ${walletBalanceData.error instanceof Error ? walletBalanceData.error.message : 'আবার চেষ্টা করুন'}`);
      }
      setWalletTransactions(walletTx);
      setWalletRequests(walletReq);
      setVoucherSession(session);
    } catch (error) {
      setProfileDataError(`Profile তথ্য লোড করা যায়নি: ${error instanceof Error ? error.message : 'আবার চেষ্টা করুন'}`);
    } finally {
      if (!silent && isInitialLoad) {
        setLoading(false);
        setIsInitialLoad(false);
      }
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(ACTIVE_VOUCHER_MAC_KEY);
    void api.logout().catch(() => {
      toast.error('সার্ভার থেকে logout নিশ্চিত করা যায়নি। আবার লগইন করলে সেশন যাচাই হবে।');
    });
    navigate('/');
  };

  const getStatusBadge = (status: string) => {
    const styles = {
      completed: 'bg-green-100 text-green-800',
      pending: 'bg-yellow-100 text-yellow-800',
      failed: 'bg-red-100 text-red-800'
    };
    const labels = {
      completed: 'সম্পন্ন',
      pending: 'অপেক্ষমাণ',
      failed: 'ব্যর্থ'
    };
    return (
      <span className={`px-3 py-1 rounded-full text-xs font-medium ${styles[status as keyof typeof styles]}`}>
        {labels[status as keyof typeof labels]}
      </span>
    );
  };

  const handleCopy = async (text: string, id: string, type: 'user' | 'pass') => {
    const success = await copyToClipboard(text);
    if (success) {
      setCopiedField({ id, type });
      setTimeout(() => setCopiedField(null), 2000);
    } else {
      alert('কপি করতে সমস্যা হয়েছে। অনুগ্রহ করে ম্যানুয়ালি কপি করুন।');
    }
  };

  const submitAddMoney = async (event: React.FormEvent) => {
    event.preventDefault();
    const amount = Number(addAmount);
    if (!Number.isInteger(amount) || amount <= 0) {
      alert('সঠিক add amount দিন');
      return;
    }
    if (!/^01[3-9]\d{8}$/.test(addPhone)) {
      alert('সঠিক sender number দিন');
      return;
    }
    if (addMacAddress && !/^(?:[0-9A-Fa-f]{12}|(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2})$/.test(addMacAddress.trim())) {
      alert('সঠিক MAC address দিন, অথবা MAC ফাঁকা রাখুন');
      return;
    }
    const trx = addTrx.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{5,29}$/.test(trx)) {
      alert('৬–৩০ অক্ষরের সঠিক TrxID দিন');
      return;
    }
    try {
      await api.addWalletMoney({
        amount,
        name: currentUser.name,
        senderNumber: addPhone,
        transactionId: trx,
        paymentMethod: addMethod,
        macAddress: addMacAddress.trim() || undefined,
      });
      notifyDataChanged('wallet');
      setShowAddMoney(false);
      setAddAmount('');
      setAddPhone('');
      setAddTrx('');
      setAddMacAddress('');
      await loadUserTransactions(currentUser.id, false);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Request failed');
    }
  };

  if (!currentUser) {
    return null;
  }

  const recentTransactions = transactions.slice(0, 5);

  return (
    <div className="min-h-screen bg-gradient-to-br from-pink-50 via-white to-purple-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200">
        <div className="mx-auto w-full max-w-7xl px-4 py-4 sm:px-6 sm:py-6">
          <div className="flex flex-row items-center justify-between gap-2 sm:gap-4 w-full">
            <div className="flex items-center gap-2 sm:gap-3">
              <button
                onClick={() => navigate('/')}
                className="flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-600"
                aria-label="ফিরে যান"
              >
                <ArrowLeft className="w-5 h-5 text-gray-700" />
              </button>
              <div className="w-9 h-9 sm:w-12 sm:h-12 bg-gradient-to-br from-pink-500 to-purple-600 rounded-xl flex items-center justify-center shrink-0">
                <User className="w-5 h-5 sm:w-7 sm:h-7 text-white" />
              </div>
              <div>
                <h1 className="text-base sm:text-2xl font-bold text-gray-900 leading-tight">আমার প্রোফাইল</h1>
                <p className="text-xs sm:text-sm text-gray-500 truncate max-w-[120px] sm:max-w-xs">{currentUser.name}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-1 sm:gap-2 bg-red-100 hover:bg-red-200 px-3 py-2 sm:px-4 sm:py-2 rounded-lg transition-colors focus:outline-none focus:ring-4 focus:ring-red-500 shrink-0"
              aria-label="লগআউট"
            >
              <LogOut className="w-4 h-4 text-red-700" />
              <span className="text-sm font-medium text-red-700 hidden sm:inline">লগআউট</span>
            </button>
          </div>
        </div>
      </header>

      {showAddMoney && (
        <div className="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/70 p-3 sm:p-6">
          <div className="w-full">
            <button type="button" onClick={() => setShowAddMoney(false)} className="mb-5 flex items-center gap-2 font-medium text-white">
              <ArrowLeft className="h-5 w-5" /> ফিরে যান
            </button>
            <div className="grid gap-6 lg:grid-cols-5">
              <div className="space-y-5 lg:col-span-2">
                <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                  <h3 className="mb-4 font-bold text-slate-900">পেমেন্ট মেথড নির্বাচন করুন</h3>
                  <div className="space-y-3">
                    {(['bKash', 'Nagad', 'Rocket'] as const).map((method) => (
                      <button type="button" key={method} onClick={() => setAddMethod(method)} className={`flex w-full items-center justify-between rounded-xl border-2 p-4 ${
                        addMethod === method
                          ? method === 'bKash' ? 'border-pink-500 bg-pink-50 shadow-sm' : method === 'Nagad' ? 'border-orange-500 bg-orange-50 shadow-sm' : 'border-purple-500 bg-purple-50 shadow-sm'
                          : 'border-slate-200 bg-white'
                      }`}>
                        <div className="flex items-center gap-3">
                          <div className={`flex h-10 w-10 items-center justify-center rounded-md text-xs font-black text-white ${
                            method === 'bKash' ? 'bg-pink-600' : method === 'Nagad' ? 'bg-orange-600' : 'bg-purple-700'
                          }`}>{method}</div>
                          <div className="text-left"><div className="font-bold text-slate-900">{method}</div><div className="text-xs text-slate-500">Send Money</div></div>
                        </div>
                        {addMethod === method && <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600"><Check className="h-4 w-4 text-white" /></div>}
                      </button>
                    ))}
                  </div>
                </section>
                <section className={`rounded-xl p-5 text-white shadow-lg ${
                  addMethod === 'bKash' ? 'bg-gradient-to-br from-pink-600 to-pink-500' : addMethod === 'Nagad' ? 'bg-gradient-to-br from-orange-600 to-orange-500' : 'bg-gradient-to-br from-purple-600 to-purple-500'
                }`}>
                  <p className="text-sm opacity-90">Add Balance</p>
                  <h2 className="mt-1 text-2xl font-black">Wallet-এ টাকা যোগ</h2>
                  <p className="mt-4 border-t border-white/30 pt-4 text-3xl font-black">{addAmount ? `৳${addAmount}` : '৳0'}</p>
                </section>
                <section className="rounded-xl border border-pink-100 bg-pink-50/70 p-5">
                  <h4 className="mb-3 font-bold text-slate-800">পেমেন্ট করার নিয়ম</h4>
                  <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
                    <li>{addMethod} app খুলুন</li><li>Send Money নির্বাচন করুন</li><li>নিচের merchant নম্বরে টাকা পাঠান</li><li>Transaction ID নোট করুন</li><li>ফর্ম পূরণ করে সাবমিট করুন</li>
                  </ol>
                </section>
              </div>
              <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-3">
                <div className={`p-5 text-white ${
                  addMethod === 'bKash' ? 'bg-gradient-to-br from-pink-600 to-pink-500' : addMethod === 'Nagad' ? 'bg-gradient-to-br from-orange-600 to-orange-500' : 'bg-gradient-to-br from-purple-600 to-purple-500'
                }`}>
                  <h2 className="text-xl font-black">{addMethod} পেমেন্ট</h2>
                  <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-white/20 bg-white/10 p-4">
                    <div><p className="text-xs opacity-80">Merchant {addMethod} Number</p><p className="text-2xl font-black tracking-wide">01826339098</p></div>
                    <button type="button" onClick={() => navigator.clipboard.writeText('01826339098')} className="flex items-center gap-2 rounded-lg border border-white/30 bg-white/15 px-3 py-2 text-sm"><Copy className="h-4 w-4" /> কপি করুন</button>
                  </div>
                </div>
                <form onSubmit={submitAddMoney} className="space-y-5 p-5 sm:p-6">
                  <div><label className="mb-2 block text-sm font-semibold text-slate-700">Amount (৳) *</label><input type="number" min="1" value={addAmount} onChange={(event) => setAddAmount(event.target.value)} placeholder="কত টাকা Add করবেন" className="w-full rounded-lg border border-slate-300 px-3 py-3" /></div>
                  <div><label className="mb-2 block text-sm font-semibold text-slate-700">আপনার {addMethod} sender number *</label><div className="relative"><Phone className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" /><input value={addPhone} onChange={(event) => setAddPhone(event.target.value)} inputMode="tel" placeholder="01XXXXXXXXX" className="w-full rounded-lg border border-slate-300 py-3 pl-11 pr-3" /></div></div>
                  <div><label className="mb-2 block text-sm font-semibold text-slate-700">Device MAC address (ঐচ্ছিক)</label><input value={addMacAddress} onChange={(event) => setAddMacAddress(event.target.value)} placeholder="AA:BB:CC:DD:EE:FF" className="w-full rounded-lg border border-slate-300 px-3 py-3 font-mono uppercase" /></div>
                  <div><label className="mb-2 block text-sm font-semibold text-slate-700">{addMethod} Transaction ID (TrxID) *</label><input value={addTrx} onChange={(event) => setAddTrx(event.target.value)} placeholder="TrxID লিখুন" className="w-full rounded-lg border border-slate-300 px-3 py-3 font-mono uppercase" /><p className="mt-1.5 text-xs text-slate-500">SMS থেকে Transaction ID নোট করে লিখুন</p></div>
                  <div className="flex flex-col gap-3 pt-2 sm:flex-row">
                    <button type="button" onClick={() => setShowAddMoney(false)} className="flex-1 rounded-lg border border-slate-300 px-5 py-3 font-bold text-slate-700">বাতিল করুন</button>
                    <button type="submit" className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-5 py-3 font-bold text-white ${
                      addMethod === 'bKash' ? 'bg-gradient-to-r from-pink-600 to-pink-500' : addMethod === 'Nagad' ? 'bg-gradient-to-r from-orange-600 to-orange-500' : 'bg-gradient-to-r from-purple-600 to-purple-500'
                    }`}>পেমেন্ট নিশ্চিত করুন <Check className="h-5 w-5" /></button>
                  </div>
                </form>
                <div className="mx-5 mb-5 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">নিরাপদ পেমেন্ট: admin approve করলে wallet balance-এ টাকা যোগ হবে।</div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
        <section className="mb-6 overflow-hidden rounded-2xl bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 text-white shadow-lg">
          <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
            <div>
              <p className="text-sm font-medium text-white/80">Available wallet balance</p>
              <p className="mt-1 text-4xl font-black tracking-tight">৳{walletBalance ?? '—'}</p>
              {walletBalanceError && <p role="alert" className="mt-2 text-sm font-semibold text-white">{walletBalanceError}</p>}
              <p className="mt-2 text-xs text-white/75">Package কেনার জন্য ব্যালেন্স ব্যবহার করুন</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/add-balance')}
              className="w-full rounded-xl bg-white px-5 py-3.5 text-sm font-black text-pink-700 shadow-md sm:w-auto"
            >
              ৳ টাকা Add করুন
            </button>
          </div>
        </section>
        {profileDataError && <p role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">{profileDataError}</p>}

        {/* User Info Card */}
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 p-5 sm:p-6 mb-6">
          <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
            <User className="w-5 h-5 text-pink-600" />
            ব্যবহারকারীর তথ্য
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex items-center gap-3 p-4 bg-pink-50 rounded-lg">
              <User className="w-5 h-5 text-pink-600" />
              <div>
                <p className="text-xs text-slate-500">নাম</p>
                <p className="font-medium text-slate-900">{currentUser.name}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-4 bg-purple-50 rounded-lg">
              <Phone className="w-5 h-5 text-purple-600" />
              <div>
                <p className="text-xs text-slate-500">ফোন নম্বর</p>
                <p className="font-medium text-slate-900">{currentUser.phoneNumber ?? currentUser.phone}</p>
              </div>
            </div>
          </div>
          {voucherSessionError && (
            <p role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Voucher session status লোড করা যায়নি: {voucherSessionError}
            </p>
          )}

          {currentUser.assignedVouchers && currentUser.assignedVouchers.length > 0 && (
            <div className="mt-6 border-t border-gray-200 pt-5">
              <h3 className="text-lg font-semibold text-gray-900 mb-3">আপনার বরাদ্দকৃত Voucher</h3>
              <div className="space-y-3">
                {currentUser.assignedVouchers.map((voucher: any) => {
                  const voucherConnected =
                    voucherSession?.voucherId === voucher.id &&
                    !!voucherSession?.connectedOnThisDevice;
                  return (
                  <div key={voucher.id} className="rounded-md border border-emerald-200 bg-emerald-50/60 p-4">
                    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-xs uppercase tracking-wide text-emerald-700">Package</p>
                        <p className="break-words font-semibold text-emerald-900">{voucher.package?.name ?? voucher.packageId}</p>
                      </div>
                      <div className="break-all text-sm text-emerald-800">
                        <span className="font-medium">User:</span> {voucher.username}
                      </div>
                    </div>
                    <div className="mt-3 flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1 break-all rounded-md border border-emerald-200 bg-white px-3 py-2 text-sm font-mono text-slate-900">
                        ••••••••
                      </div>
                    </div>
                    <VoucherCountdown
                      packageName={voucher.package?.name ?? voucher.packageId}
                      expiresAt={voucher.expiresAt}
                      showCountdown={voucherConnected}
                      connected={voucherConnected}
                      cancelled={!!voucher.cancelledAt}
                      onlineSeconds={voucher.onlineSeconds}
                      dataUsedBytes={voucher.dataUsedBytes}
                      className="mx-auto mt-4 max-w-sm"
                    />
                    {voucherConnected && voucherSession?.macAddress && (
                      <p className="mt-2 break-all text-xs font-mono text-slate-600">Device MAC: {voucherSession.macAddress}</p>
                    )}
                    {voucherConnected && voucherSession?.deviceName && (
                      <p className="mt-1 break-words text-xs text-slate-600">Device: {voucherSession.deviceName}</p>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="mb-6 grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">Wallet balance history</h2>
              <CreditCard className="h-5 w-5 text-pink-600" />
            </div>
            {walletTransactions.length === 0 ? (
              <div className="mt-4 rounded-xl bg-slate-50 px-4 py-8 text-center"><CreditCard className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-2 text-sm text-slate-500">কোনো wallet transaction নেই</p></div>
            ) : (
              <div className="mt-3 space-y-2">
                {walletTransactions.slice(0, 10).map((item) => (
                  <div key={item.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <div><p className="font-medium">{item.description}</p><p className="text-xs text-slate-500">{formatBanglaDateTime(item.createdAt, '—')}</p></div>
                    <span className={item.type === 'CREDIT' ? 'font-bold text-emerald-700' : 'font-bold text-red-700'}>{item.type === 'CREDIT' ? '+' : '-'}৳{item.amount}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">Add-money requests</h2>
              <Clock className="h-5 w-5 text-purple-600" />
            </div>
            {walletRequests.length === 0 ? (
              <div className="mt-4 rounded-xl bg-slate-50 px-4 py-8 text-center"><Clock className="mx-auto h-8 w-8 text-slate-300" /><p className="mt-2 text-sm text-slate-500">কোনো add-money request নেই</p></div>
            ) : (
              <div className="mt-3 space-y-2">
                {walletRequests.slice(0, 10).map((item) => (
                  <div key={item.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span>{item.paymentMethod} • ৳{item.amount}</span>
                    <span className="font-bold">{item.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Transactions Section */}
        <section className="mb-6 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-200 p-5 sm:p-6">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
              <CreditCard className="h-5 w-5 text-pink-600" />
              আমার লেনদেনের ইতিহাস
            </h2>
            <p className="mt-1 text-sm text-slate-500">সর্বশেষ {Math.min(transactions.length, 5)}টি লেনদেন</p>
          </div>

          {loading ? (
            <div className="p-12 text-center">
              <div className="inline-block h-10 w-10 animate-spin rounded-full border-b-2 border-pink-600"></div>
              <p className="mt-4 text-gray-600">লেনদেন লোড হচ্ছে...</p>
            </div>
          ) : transactions.length === 0 ? (
            <div className="p-10 text-center sm:p-12">
              <Wifi className="mx-auto mb-4 h-16 w-16 text-gray-300" />
              <h3 className="mb-2 text-lg font-semibold text-gray-900">কোনো লেনদেন নেই</h3>
              <p className="mb-6 text-gray-600">আপনি এখনও কোনো প্যাকেজ কেনেননি</p>
              <button
                onClick={() => navigate('/')}
                className="rounded-lg bg-emerald-800 px-6 py-3 font-semibold text-white transition-colors hover:bg-emerald-900"
              >
                প্যাকেজ দেখুন
              </button>
            </div>
          ) : (
            <>
            <div className="hidden overflow-hidden md:block">
              <table className="w-full table-fixed">
                <colgroup>
                  <col className="w-[18%]" />
                  <col className="w-[10%]" />
                  <col className="w-[42%]" />
                  <col className="w-[18%]" />
                  <col className="w-[12%]" />
                </colgroup>
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 lg:px-5">প্যাকেজ</th>
                    <th className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 lg:px-5">পরিমাণ</th>
                    <th className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 lg:px-5">Voucher</th>
                    <th className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 lg:px-5">তারিখ</th>
                    <th className="px-3 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500 lg:px-5">স্ট্যাটাস</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 bg-white">
                  {recentTransactions.map((transaction) => (
                    <tr key={transaction.id} className="align-top hover:bg-slate-50">
                      <td className="break-words px-3 py-4 text-sm font-medium text-gray-900 lg:px-5">
                        <div className="flex items-start gap-2">
                          <Wifi className="mt-0.5 h-5 w-5 shrink-0 text-pink-600" />
                          {transaction.packageName}
                        </div>
                      </td>
                      <td className="break-words px-3 py-4 text-sm font-semibold text-gray-900 lg:px-5">৳{transaction.amount}</td>
                      <td className="min-w-0 px-3 py-4 lg:px-5">
                        {transaction.status === 'completed' && (transaction.voucherUsername || transaction.wifiPassword) ? (
                          <div className="min-w-0 space-y-2">
                            {transaction.voucherUsername && (
                              <div className="flex min-w-0 items-center gap-2">
                                <span className="w-9 shrink-0 text-xs font-bold text-gray-500">User:</span>
                                <code className="min-w-0 flex-1 break-all rounded border border-gray-200 bg-gray-100 px-2 py-1.5 font-mono text-xs text-gray-800">{transaction.voucherUsername}</code>
                                <button
                                  onClick={() => handleCopy(transaction.voucherUsername!, transaction.id, 'user')}
                                  className="shrink-0 rounded border border-blue-200 bg-blue-50 p-2 hover:bg-blue-100"
                                  title="ইউজারনেম কপি করুন"
                                  aria-label="ইউজারনেম কপি করুন"
                                >
                                  {copiedField?.id === transaction.id && copiedField.type === 'user' ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4 text-blue-600" />}
                                </button>
                              </div>
                            )}
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="w-9 shrink-0 text-xs font-bold text-gray-500">Pass:</span>
                              <code className="min-w-0 flex-1 break-all rounded border border-green-200 bg-green-50 px-2 py-1.5 font-mono text-xs text-green-800">{transaction.voucherPassword ?? transaction.wifiPassword}</code>
                              <button
                                onClick={() => handleCopy(transaction.voucherPassword ?? transaction.wifiPassword!, transaction.id, 'pass')}
                                className="shrink-0 rounded border border-green-300 bg-green-100 p-2 hover:bg-green-200"
                                title="পাসওয়ার্ড কপি করুন"
                                aria-label="পাসওয়ার্ড কপি করুন"
                              >
                                {copiedField?.id === transaction.id && copiedField.type === 'pass' ? <Check className="h-4 w-4 text-green-700" /> : <Copy className="h-4 w-4 text-green-700" />}
                              </button>
                            </div>
                            {transaction.voucherId && (
                              <VoucherCountdown
                                packageName={transaction.packageName}
                                expiresAt={transaction.expiresAt}
                                cancelled={!!transaction.voucherCancelledAt}
                                showCountdown={voucherSession?.voucherId === transaction.voucherId && !!voucherSession?.connectedOnThisDevice}
                                connected={voucherSession?.voucherId === transaction.voucherId && !!voucherSession?.connectedOnThisDevice}
                                onlineSeconds={transaction.onlineSeconds}
                                dataUsedBytes={transaction.dataUsedBytes}
                                className="mx-auto mt-3 max-w-xs"
                              />
                            )}
                          </div>
                        ) : transaction.status === 'completed' ? (
                          <span className="flex items-center gap-1 text-xs text-gray-600"><Key className="h-4 w-4 shrink-0" />WiFi Password আসবে</span>
                        ) : transaction.status === 'pending' ? (
                          <span className="flex items-center gap-1 text-xs text-gray-500"><Clock className="h-4 w-4 shrink-0" />পেমেন্ট যাচাইয়ের অপেক্ষায়</span>
                        ) : (
                          <span className="text-xs text-red-600">আবার চেষ্টা করুন</span>
                        )}
                      </td>
                      <td className="break-words px-3 py-4 text-sm text-gray-600 lg:px-5">
                        <span className="flex items-start gap-2"><Clock className="mt-0.5 h-4 w-4 shrink-0" />{transaction.date}</span>
                      </td>
                      <td className="px-3 py-4 lg:px-5">{getStatusBadge(transaction.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="space-y-3 p-3 md:hidden">
              {recentTransactions.map((transaction) => (
                <article key={transaction.id} className="min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2">
                      <Wifi className="mt-0.5 h-5 w-5 shrink-0 text-pink-600" />
                      <div className="min-w-0">
                        <h3 className="break-words font-semibold text-gray-900">{transaction.packageName}</h3>
                        <p className="mt-1 break-words text-xs text-gray-500">{transaction.date}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <span className="font-semibold text-gray-900">৳{transaction.amount}</span>
                      {getStatusBadge(transaction.status)}
                    </div>
                  </div>
                  <div className="mt-3 border-t border-slate-100 pt-3">
                    {transaction.status === 'completed' && (transaction.voucherUsername || transaction.wifiPassword) ? (
                      <div className="min-w-0 space-y-2">
                        {transaction.voucherUsername && (
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="w-9 shrink-0 text-xs font-bold text-gray-500">User:</span>
                            <code className="min-w-0 flex-1 break-all rounded border border-gray-200 bg-gray-100 px-2 py-1.5 font-mono text-xs text-gray-800">{transaction.voucherUsername}</code>
                            <button onClick={() => handleCopy(transaction.voucherUsername!, transaction.id, 'user')} className="shrink-0 rounded border border-blue-200 bg-blue-50 p-2" title="ইউজারনেম কপি করুন" aria-label="ইউজারনেম কপি করুন">
                              {copiedField?.id === transaction.id && copiedField.type === 'user' ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4 text-blue-600" />}
                            </button>
                          </div>
                        )}
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="w-9 shrink-0 text-xs font-bold text-gray-500">Pass:</span>
                          <code className="min-w-0 flex-1 break-all rounded border border-green-200 bg-green-50 px-2 py-1.5 font-mono text-xs text-green-800">{transaction.voucherPassword ?? transaction.wifiPassword}</code>
                          <button onClick={() => handleCopy(transaction.voucherPassword ?? transaction.wifiPassword!, transaction.id, 'pass')} className="shrink-0 rounded border border-green-300 bg-green-100 p-2" title="পাসওয়ার্ড কপি করুন" aria-label="পাসওয়ার্ড কপি করুন">
                            {copiedField?.id === transaction.id && copiedField.type === 'pass' ? <Check className="h-4 w-4 text-green-700" /> : <Copy className="h-4 w-4 text-green-700" />}
                          </button>
                        </div>
                        {transaction.voucherId && (
                          <VoucherCountdown
                            packageName={transaction.packageName}
                            expiresAt={transaction.expiresAt}
                            cancelled={!!transaction.voucherCancelledAt}
                            showCountdown={voucherSession?.voucherId === transaction.voucherId && !!voucherSession?.connectedOnThisDevice}
                            connected={voucherSession?.voucherId === transaction.voucherId && !!voucherSession?.connectedOnThisDevice}
                            onlineSeconds={transaction.onlineSeconds}
                            dataUsedBytes={transaction.dataUsedBytes}
                            className="mx-auto mt-3 max-w-xs"
                          />
                        )}
                      </div>
                    ) : transaction.status === 'completed' ? (
                      <span className="flex items-center gap-1 text-xs text-gray-600"><Key className="h-4 w-4" />WiFi Password আসবে</span>
                    ) : transaction.status === 'pending' ? (
                      <span className="flex items-center gap-1 text-xs text-gray-500"><Clock className="h-4 w-4" />পেমেন্ট যাচাইয়ের অপেক্ষায়</span>
                    ) : (
                      <span className="text-xs text-red-600">আবার চেষ্টা করুন</span>
                    )}
                  </div>
                </article>
              ))}
            </div>
            </>
          )}
        </section>

        {/* Quick Actions */}
        <div className="mt-8">
          <button
            onClick={() => navigate('/')}
            className="w-full bg-gradient-to-r from-pink-500 to-purple-600 text-white p-6 rounded-2xl shadow-lg hover:from-pink-600 hover:to-purple-700 transition-all text-left"
          >
            <Wifi className="w-8 h-8 mb-3" />
            <h3 className="text-lg font-bold mb-1">নতুন প্যাকেজ কিনুন</h3>
            <p className="text-sm text-pink-100">WiFi প্যাকেজ দেখুন এবং রিচার্জ করুন</p>
          </button>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 mt-12">
        <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
          <div className="text-center text-slate-500">
            <p className="mb-2">© ২০২৬ WiFi রিচার্জ সেন্টার। সর্বস্বত্ব সংরক্ষিত।</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
