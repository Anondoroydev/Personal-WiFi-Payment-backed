import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, LogOut, Wifi, ArrowLeft, Phone, CreditCard, Clock, Key, Copy, Check } from 'lucide-react';
import { api } from '../services/api';
import { Transaction } from './Home';
import { copyToClipboard } from '../utils/clipboard';

import { subscribeToRealtimeEvents } from '../utils/events';
import { formatBanglaDateTime } from '../utils/date';
import { getValidityInfo } from '../utils/validity';
import { getUsageEstimate } from '../utils/usage';

export default function UserProfile() {
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [copiedField, setCopiedField] = useState<{ id: string, type: 'user' | 'pass' } | null>(null);
  const [, setValidityTick] = useState(0);
  const [walletBalance, setWalletBalance] = useState(0);
  const [walletTransactions, setWalletTransactions] = useState<any[]>([]);
  const [walletRequests, setWalletRequests] = useState<any[]>([]);
  const [showAddMoney, setShowAddMoney] = useState(false);
  const [addAmount, setAddAmount] = useState('');
  const [addMethod, setAddMethod] = useState<'bKash' | 'Nagad' | 'Rocket'>('bKash');
  const [addPhone, setAddPhone] = useState('');
  const [addTrx, setAddTrx] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  useEffect(() => {
    let unsubscribe: () => void;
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

    // Silent polling for cross-device real-time sync
    const interval = setInterval(() => {
      loadUserTransactions(user.id, true);
    }, 10000);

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
      clearInterval(interval);
    };
  }, [navigate]);

  useEffect(() => {
    const interval = window.setInterval(() => setValidityTick((tick) => tick + 1), 1000);
    return () => window.clearInterval(interval);
  }, []);

  const loadUserTransactions = async (userId: string, silent: boolean = false) => {
    try {
      if (!silent && isInitialLoad) {
        setLoading(true);
      }

      const [freshUser, paymentData, walletBalanceData, walletTx, walletReq] = await Promise.all([
        api.me().catch(() => null),
        api.getUserPayments(userId),
        api.getWalletBalance().catch(() => ({ balance: 0 })),
        api.getWalletTransactions().catch(() => []),
        api.getWalletRequests().catch(() => []),
      ]);

      if (freshUser) {
        const nextUser = {
          ...freshUser,
          phoneNumber: freshUser.phoneNumber ?? freshUser.phone,
        };
        setCurrentUser(nextUser);
        localStorage.setItem('currentUser', JSON.stringify(nextUser));
      }

      setTransactions(paymentData.payments || []);
      setWalletBalance(walletBalanceData.balance);
      setWalletTransactions(walletTx);
      setWalletRequests(walletReq);
    } catch (_error) {
    } finally {
      if (!silent && isInitialLoad) {
        setLoading(false);
        setIsInitialLoad(false);
      }
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('userToken');
    localStorage.removeItem('refreshToken');
    localStorage.removeItem('currentUser');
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
    const trx = addTrx.trim().toUpperCase();
    if (!/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{8,20}$/.test(trx) && !/^DEMO[A-Z0-9-]{5,30}$/.test(trx)) {
      alert('সঠিক TrxID দিন');
      return;
    }
    try {
      await api.addWalletMoney({
        amount,
        name: currentUser.name,
        senderNumber: addPhone,
        transactionId: trx,
        paymentMethod: addMethod,
      });
      setShowAddMoney(false);
      setAddAmount('');
      setAddPhone('');
      setAddTrx('');
      await loadUserTransactions(currentUser.id, false);
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Request failed');
    }
  };

  if (!currentUser) {
    return null;
  }

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = transactions.slice(indexOfFirstItem, indexOfLastItem);

  const totalPages = Math.ceil(transactions.length / itemsPerPage);

  const handlePageChange = (pageNumber: number) => {
    setCurrentPage(pageNumber);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-pink-50 via-white to-purple-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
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
          <div className="mx-auto max-w-5xl">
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
                  <p className="text-sm opacity-90">টাকা Add করুন</p>
                  <h2 className="mt-1 text-2xl font-black">Wallet Balance</h2>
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
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        <section className="mb-6 overflow-hidden rounded-2xl bg-gradient-to-r from-pink-600 via-purple-600 to-indigo-600 text-white shadow-lg">
          <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-7">
            <div>
              <p className="text-sm font-medium text-white/80">Available wallet balance</p>
              <p className="mt-1 text-4xl font-black tracking-tight">৳{walletBalance}</p>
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

          {currentUser.assignedVouchers && currentUser.assignedVouchers.length > 0 && (
            <div className="mt-6 border-t border-gray-200 pt-5">
              <h3 className="text-lg font-semibold text-gray-900 mb-3">আপনার বরাদ্দকৃত Voucher</h3>
              <div className="space-y-3">
                {currentUser.assignedVouchers.map((voucher: any) => {
                  const validity = getValidityInfo(voucher.usedAt, voucher.package?.name, voucher.package?.duration);
                  return (
                  <div key={voucher.id} className="rounded-md border border-emerald-200 bg-emerald-50/60 p-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-xs uppercase tracking-wide text-emerald-700">Package</p>
                        <p className="font-semibold text-emerald-900">{voucher.package?.name ?? voucher.packageId}</p>
                      </div>
                      <div className="text-sm text-emerald-800">
                        <span className="font-medium">User:</span> {voucher.username}
                      </div>
                    </div>
                    <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="flex-1 rounded-md bg-white border border-emerald-200 px-3 py-2 text-sm font-mono text-slate-900">
                        ••••••••
                      </div>
                      <button
                        onClick={() => handleCopy(voucher.password, voucher.id, 'pass')}
                        className="inline-flex items-center justify-center rounded-md border border-emerald-300 bg-white px-3 py-2 text-emerald-800 hover:bg-emerald-50"
                      >
                        {copiedField?.id === voucher.id && copiedField?.type === 'pass' ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <div className={`mt-3 rounded-lg px-3 py-2 text-sm ${validity.expired ? 'bg-red-100 text-red-700' : validity.warning ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                      <div className="font-bold">{validity.expired ? 'Expired' : validity.label}</div>
                      <div className="text-xs">Expiry: {validity.exactLabel}</div>
                    </div>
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
        <div className="bg-white rounded-lg shadow-sm border border-slate-200 overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-slate-200">
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-pink-600" />
              আমার লেনদেনের ইতিহাস
            </h2>
            <p className="text-sm text-slate-500 mt-1">মোট {transactions.length} টি লেনদেন</p>
          </div>

          {loading ? (
            <div className="p-12 text-center">
              <div className="inline-block animate-spin rounded-full h-10 w-10 border-b-2 border-pink-600"></div>
              <p className="mt-4 text-gray-600">লেনদেন লোড হচ্ছে...</p>
            </div>
          ) : transactions.length === 0 ? (
            <div className="p-12 text-center">
              <Wifi className="w-16 h-16 text-gray-300 mx-auto mb-4" />
              <h3 className="text-lg font-semibold text-gray-900 mb-2">কোনো লেনদেন নেই</h3>
              <p className="text-gray-600 mb-6">আপনি এখনও কোনো প্যাকেজ কেনেননি</p>
              <button
                onClick={() => navigate('/')}
                className="bg-emerald-800 text-white px-6 py-3 rounded-md font-semibold hover:bg-emerald-900 transition-colors"
              >
                প্যাকেজ দেখুন
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      প্যাকেজ
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      পরিমাণ
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Voucher
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      তারিখ
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      স্ট্যাটাস
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {currentItems.map((transaction) => (
                    <tr key={transaction.id} className="hover:bg-slate-50">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Wifi className="w-5 h-5 text-pink-600" />
                          <span className="font-medium text-gray-900">{transaction.packageName}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="text-gray-900 font-semibold">৳{transaction.amount}</span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {transaction.status === 'completed' && (transaction.voucherUsername || transaction.wifiPassword) ? (
                          <div className="space-y-2">
                            {transaction.voucherUsername && (
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-gray-500 w-10">User:</span>
                                <code className="text-sm bg-gray-100 border border-gray-200 px-3 py-1.5 rounded font-mono text-gray-800 flex-1">
                                  {transaction.voucherUsername}
                                </code>
                                <button
                                  onClick={() => handleCopy(transaction.voucherUsername!, transaction.id, 'user')}
                                  className="p-2 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors border border-blue-200"
                                  title="ইউজারনেম কপি করুন"
                                >
                                  {copiedField?.id === transaction.id && copiedField.type === 'user' ? (
                                    <Check className="w-4 h-4 text-green-600" />
                                  ) : (
                                    <Copy className="w-4 h-4 text-blue-600" />
                                  )}
                                </button>
                              </div>
                            )}
                            
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-gray-500 w-10">Pass:</span>
                              <code className="text-sm bg-green-50 border border-green-200 px-3 py-1.5 rounded font-mono text-green-800 flex-1">
                                {transaction.voucherPassword ?? transaction.wifiPassword}
                              </code>
                              <button
                                onClick={() => handleCopy(transaction.voucherPassword ?? transaction.wifiPassword!, transaction.id, 'pass')}
                                className="p-2 bg-green-100 hover:bg-green-200 rounded-lg transition-colors border border-green-300"
                                title="পাসওয়ার্ড কপি করুন"
                              >
                                {copiedField?.id === transaction.id && copiedField.type === 'pass' ? (
                                  <Check className="w-4 h-4 text-green-700" />
                                ) : (
                                  <Copy className="w-4 h-4 text-green-700" />
                                )}
                              </button>
                            </div>

                            {/* Voucher issue timestamp for security */}
                            {transaction.approvedAt && (
                              <div className="flex items-center gap-1.5 mt-1 text-[11px] text-emerald-700 bg-emerald-50 rounded-md px-2 py-1 border border-emerald-200">
                                <Clock className="w-3 h-3 shrink-0" />
                                <span className="font-medium">কানেক্ট শুরু: {formatBanglaDateTime(transaction.approvedAt, '—')}</span>
                              </div>
                            )}
                            {(() => {
                              const validity = getValidityInfo(transaction.approvedAt, transaction.packageName, transaction.packageDuration);
                              return (
                                <div className={`rounded-md px-2 py-1 text-xs ${validity.expired ? 'bg-red-100 text-red-700' : validity.warning ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                                  <span className="font-bold">{validity.expired ? 'Expired' : validity.label}</span>
                                  <span className="ml-2">মেয়াদ শেষ: {validity.exactLabel}</span>
                                </div>
                              );
                            })()}
                            {(() => {
                              const usage = getUsageEstimate(transaction.approvedAt, transaction.packageDuration);
                              return (
                                <div className="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-xs text-sky-900">
                                  {usage ? (
                                    <>
                                      <div>Online সময় (আনুমানিক): {usage.elapsedLabel}</div>
                                      <div>ডাটা ব্যবহার: ≈{usage.approximateGigabytes} GB (আনুমানিক)</div>
                                    </>
                                  ) : 'Connect করলে আনুমানিক online সময় ও data দেখাবে'}
                                </div>
                              );
                            })()}
                          </div>
                        ) : transaction.status === 'completed' ? (
                          <span className="text-xs text-gray-600 flex items-center gap-1">
                            <Key className="w-4 h-4" />
                            WiFi Password আসবে
                          </span>
                        ) : transaction.status === 'pending' ? (
                          <span className="text-xs text-gray-500 flex items-center gap-1">
                            <Clock className="w-4 h-4" />
                            পেমেন্ট যাচাইয়ের অপেক্ষায়
                          </span>
                        ) : (
                          <span className="text-xs text-red-600 ">আবার চেষ্টা করুন</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2 text-sm text-gray-600">
                          <Clock className="w-4 h-4" />
                          {transaction.date}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {getStatusBadge(transaction.status)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Pagination */}
        {transactions.length > itemsPerPage && (
          <div className="mt-4 flex justify-center">
            <nav className="inline-flex -space-x-px">
              <button
                onClick={() => handlePageChange(currentPage - 1)}
                className={`px-3 py-2 ml-0 leading-tight text-gray-500 bg-white border border-gray-300 rounded-l-lg hover:bg-gray-100 hover:text-gray-700 ${currentPage === 1 ? 'pointer-events-none opacity-50' : ''}`}
                disabled={currentPage === 1}
              >
                পূর্ববর্তী
              </button>
              {Array.from({ length: totalPages }, (_, index) => (
                <button
                  key={index + 1}
                  onClick={() => handlePageChange(index + 1)}
                  className={`px-3 py-2 leading-tight text-gray-500 bg-white border border-gray-300 hover:bg-gray-100 hover:text-gray-700 ${currentPage === index + 1 ? 'bg-gray-100 text-gray-700' : ''}`}
                >
                  {index + 1}
                </button>
              ))}
              <button
                onClick={() => handlePageChange(currentPage + 1)}
                className={`px-3 py-2 mr-0 leading-tight text-gray-500 bg-white border border-gray-300 rounded-r-lg hover:bg-gray-100 hover:text-gray-700 ${currentPage === totalPages ? 'pointer-events-none opacity-50' : ''}`}
                disabled={currentPage === totalPages}
              >
                পরবর্তী
              </button>
            </nav>
          </div>
        )}

        {/* Quick Actions */}
        <div className="mt-8">
          <button
            onClick={() => navigate('/')}
            className="w-full md:w-1/2 bg-gradient-to-r from-pink-500 to-purple-600 text-white p-6 rounded-2xl shadow-lg hover:from-pink-600 hover:to-purple-700 transition-all text-left"
          >
            <Wifi className="w-8 h-8 mb-3" />
            <h3 className="text-lg font-bold mb-1">নতুন প্যাকেজ কিনুন</h3>
            <p className="text-sm text-pink-100">WiFi প্যাকেজ দেখুন এবং রিচার্জ করুন</p>
          </button>
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="text-center text-slate-500">
            <p className="mb-2">© ২০২৬ WiFi রিচার্জ সেন্টার। সর্বস্বত্ব সংরক্ষিত।</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
