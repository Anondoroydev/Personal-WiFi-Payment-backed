import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Shield, LogOut, CheckCircle, XCircle, Clock, Phone, Hash, Calendar, RefreshCw, User, Wifi, Users, Trash2, Key, X, Copy } from 'lucide-react';
import { api } from '../services/api';
import type { AdminUser } from '../services/api';
import { VoucherManagement } from '../components/VoucherManagement';
import { AnnouncementManagement } from '../components/AnnouncementManagement';
import { ApprovePaymentModal } from '../components/ApprovePaymentModal';
import { VoucherCountdown } from '../components/VoucherCountdown';
import { toast } from 'sonner';
import { subscribeToRealtimeEvents, notifyDataChanged } from '../utils/events';
import { copyToClipboard } from '../utils/clipboard';

interface Transaction {
  id: string;
  packageName: string;
  amount: number;
  name: string;
  phoneNumber: string;
  transactionId: string;
  paymentMethod?: string;
  date: string;
  status: 'completed' | 'pending' | 'failed';
  createdAt: string;
  voucherUsername?: string;
  voucherPassword?: string;
  wifiPassword?: string;
  approvedAt?: string;
  packageDuration?: number;
  expiresAt?: string | null;
  voucherCancelledAt?: string | null;
  voucherConnected?: boolean;
  macAddress?: string;
  deviceName?: string;
  onlineSeconds?: number;
  dataUsedBytes?: number;
  [key: string]: unknown;
}

export default function AdminDashboard() {
  const navigate = useNavigate();
  const routeParams = useParams();
  const section = routeParams.section ?? routeParams['*']?.split('/')[0];
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [passwordResetUser, setPasswordResetUser] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordResetError, setPasswordResetError] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [approving, setApproving] = useState(false);
  const [filter, setFilter] = useState<'all' | 'pending' | 'completed' | 'failed'>('all');
  const [activeSection, setActiveSection] = useState<'payments' | 'vouchers' | 'users' | 'announcements' | 'wallet'>(() => (
    section === 'payments'
    || section === 'vouchers'
    || section === 'users'
    || section === 'wallet'
    || section === 'announcements'
      ? section
      : 'payments'
  ));
  const [walletRequests, setWalletRequests] = useState<any[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<any[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersError, setUsersError] = useState('');
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletError, setWalletError] = useState('');
  const [walletActionId, setWalletActionId] = useState<string | null>(null);
  const [, setValidityTick] = useState(0);
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [showApproveModal, setShowApproveModal] = useState(false);
  const [search, setSearch] = useState('');
  const [totalTransactions, setTotalTransactions] = useState(0);
  const [totalCompleted, setTotalCompleted] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
  
  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 50;

  useEffect(() => {
    // Strictly require active admin session - redirect to login page if missing
    const token = localStorage.getItem('adminToken');
    if (!token) {
      navigate('/login', { replace: true });
      return;
    }

    // Listen for real-time payments submitted from user side (same browser/device)
    const unsubscribePayments = subscribeToRealtimeEvents('payments', () => {
      loadTransactions(false);
    });
    // Silent polling for cross-device real-time sync (e.g. mobile admin vs laptop user)
    return () => {
      unsubscribePayments();
    };
  }, [navigate]);

  useEffect(() => {
    if (
      section === 'payments'
      || section === 'vouchers'
      || section === 'users'
      || section === 'wallet'
      || section === 'announcements'
    ) {
      setActiveSection(section);
    } else if (section === undefined) {
      setActiveSection('payments');
    }
  }, [section]);

  useEffect(() => {
    const timer = window.setInterval(() => setValidityTick((tick) => tick + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const loadUsers = async () => {
    setUsersLoading(true);
    setUsersError('');
    try {
      const data = await api.getUsers();
      setUsers(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'অজানা সমস্যা';
      setUsersError(`ইউজার তালিকা লোড করা যায়নি: ${message}`);
    } finally {
      setUsersLoading(false);
    }
  };

  const loadWalletData = async () => {
    setWalletLoading(true);
    setWalletError('');
    try {
      const [requests, transactions] = await Promise.all([
        api.getAdminWalletRequests(),
        api.getAdminWalletTransactions(),
      ]);
      setWalletRequests(requests.items);
      setWalletTransactions(transactions.items);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'অজানা সমস্যা';
      setWalletError(`Wallet তথ্য লোড করা যায়নি: ${message}`);
    } finally {
      setWalletLoading(false);
    }
  };

  const handleWalletAction = async (requestId: string, action: 'approve' | 'reject') => {
    if (walletActionId) return;
    setWalletActionId(requestId);
    setWalletError('');
    try {
      if (action === 'approve') {
        await api.approveWalletRequest(requestId);
        toast.success('Wallet-এ টাকা যোগ করা হয়েছে।');
      } else {
        await api.rejectWalletRequest(requestId);
        toast.success('Add-money request বাতিল করা হয়েছে।');
      }
      notifyDataChanged('payments');
      notifyDataChanged('wallet');
      notifyDataChanged('users');
      await loadWalletData();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'অজানা সমস্যা';
      setWalletError(`Request ${action === 'approve' ? 'অনুমোদন' : 'বাতিল'} করা যায়নি: ${message}`);
    } finally {
      setWalletActionId(null);
    }
  };

  const handlePasswordReset = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordResetError('');

    if (newPassword.length < 6) {
      setPasswordResetError('নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordResetError('পাসওয়ার্ড ও নিশ্চিতকরণ মিলছে না।');
      return;
    }
    if (!passwordResetUser) return;

    setResettingPassword(true);
    try {
      const result = await api.resetUserPassword(passwordResetUser.id, newPassword);
      toast.success(result.message);
      setPasswordResetUser(null);
      setNewPassword('');
      setConfirmPassword('');
    } catch (error) {
      setPasswordResetError(
        error instanceof Error ? error.message : 'পাসওয়ার্ড রিসেট করা যায়নি। আবার চেষ্টা করুন।',
      );
    } finally {
      setResettingPassword(false);
    }
  };

  const handleDeleteUser = async (user: any) => {
    if (user.role === 'ADMIN' || deletingUserId) return;

    const paymentCount = user._count?.payments ?? 0;
    const confirmed = window.confirm(
      `আপনি কি ${user.name} (${user.phone})-এর account মুছে ফেলতে চান?\n\n${paymentCount}টি payment history স্থায়ীভাবে মুছে যাবে। Assigned voucher records থাকবে, তবে user link বিচ্ছিন্ন হবে। RouterOS voucher credentials মুছবে না।`,
    );
    if (!confirmed) return;

    setDeletingUserId(user.id);
    try {
      await api.deleteUser(user.id);
      setUsers((currentUsers) => currentUsers.filter((currentUser) => currentUser.id !== user.id));
      await loadTransactions(false);
      toast.success('User account deleted');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'User delete failed');
    } finally {
      setDeletingUserId(null);
    }
  };

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    if (activeSection === 'users') {
      void loadUsers();
      unsubscribe = subscribeToRealtimeEvents('users', loadUsers);
    }
    if (activeSection === 'wallet') {
      void loadWalletData();
      unsubscribe = subscribeToRealtimeEvents('wallet', () => {
        void loadWalletData();
      });
    }

    return () => unsubscribe?.();
  }, [activeSection]);

  useEffect(() => {
    if (activeSection === 'payments') {
      void loadTransactions(false);
    }
  }, [currentPage, filter, search, activeSection]);

  const loadTransactions = async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true);
      const data = await api.getPayments({
        page: currentPage,
        pageSize: itemsPerPage,
        status: filter,
        search,
      });
      if (Array.isArray(data.payments)) {
        setTransactions(data.payments);
        setTotalTransactions(data.total);
        setTotalCompleted(data.totalCompleted);
        setTotalAmount(data.totalAmount);
      }
    } catch (_error) {
      if (showLoading) {
        toast.error('ডাটা লোড করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।');
      }
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  const updatePaymentStatus = async (id: string, status: 'completed' | 'failed') => {
    try {
      if (status === 'completed') {
        setApproving(true);
        const result = await api.approvePayment(id);
        toast.success(
          `অনুমোদিত হয়েছে! Voucher: ${result.voucher.username} (Pass: ${result.voucher.password})`,
          { duration: 7000 },
        );
      } else {
        await api.rejectPayment(id);
        toast.error('পেমেন্ট প্রত্যাখ্যান করা হয়েছে', { duration: 4000 });
      }
      notifyDataChanged('payments');
      notifyDataChanged('vouchers');
      await loadTransactions(false);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'অজানা সমস্যা';
      if (msg.toLowerCase().includes('voucher') || msg.toLowerCase().includes('stock')) {
        toast.error('পর্যাপ্ত ভাউচার স্টক নেই! অনুগ্রহ করে "ভাউচার যুক্ত করুন" ট্যাবে গিয়ে ভাউচার যুক্ত করুন।', { duration: 6000 });
      } else {
        toast.error(`অনুমোদন ব্যর্থ: ${msg}`);
      }
    } finally {
      setApproving(false);
    }
  };

  const handleLogout = () => {
    void api.logout().catch(() => {
      toast.error('সার্ভার থেকে logout নিশ্চিত করা যায়নি। আবার লগইন করলে সেশন যাচাই হবে।');
    });
    navigate('/');
  };

  const sectionTabs = [
    { id: 'payments' as const, label: 'Payments' },
    { id: 'vouchers' as const, label: 'Vouchers' },
    { id: 'users' as const, label: 'Users' },
    { id: 'wallet' as const, label: 'Wallet' },
    { id: 'announcements' as const, label: 'ঘোষণা (Notice)' },
  ];

  const filteredTransactions = transactions.filter((txn) => {
    if (filter === 'all') return true;
    return txn.status === filter;
  });

  const currentItems = transactions;
  const totalPages = Math.ceil(totalTransactions / itemsPerPage);

  const handlePageChange = (pageNumber: number) => {
    setCurrentPage(pageNumber);
    // Scroll to top of the list if needed, or just let it be
  };

  const stats = {
    total: totalTransactions,
    pending: transactions.filter((t) => t.status === 'pending').length,
    completed: totalCompleted,
    failed: transactions.filter((t) => t.status === 'failed').length,
    totalAmount,
  };

  return (
    <div className="min-h-screen bg-[#f4f7f8] text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="w-full px-4 sm:px-6 py-4 sm:py-6">
          <div className="flex flex-row items-center justify-between gap-2 sm:gap-4 w-full">
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-lg bg-emerald-700 flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5 sm:w-7 sm:h-7 text-white" />
              </div>
              <div>
                <h1 className="text-base sm:text-2xl font-bold text-gray-900 leading-tight">
                  অ্যাডমিন প্যানেল
                </h1>
                <p className="text-[10px] sm:text-sm text-gray-500 truncate max-w-[120px] sm:max-w-xs">
                  WiFi Voucher Payment Management System
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 sm:gap-3 shrink-0">
              <button
                onClick={() => {
                  if (activeSection === 'payments') void loadTransactions(true);
                  else if (activeSection === 'users') void loadUsers();
                  else if (activeSection === 'wallet') void loadWalletData();
                  else if (activeSection === 'vouchers') notifyDataChanged('vouchers');
                  else notifyDataChanged('announcements');
                }}
                className="flex items-center justify-center gap-1 sm:gap-2 rounded-md border border-slate-200 bg-white px-2 sm:px-4 py-1.5 sm:py-2 text-slate-700 transition-colors hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-600 font-medium text-xs sm:text-sm"
                title="ডাটা রিফ্রেশ করুন"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">রিফ্রেশ</span>
              </button>
              <button
                onClick={handleLogout}
                className="flex items-center justify-center gap-1 sm:gap-2 rounded-md border border-slate-200 bg-white px-2 sm:px-4 py-1.5 sm:py-2 text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus:outline-none focus:ring-2 focus:ring-red-300"
                aria-label="লগআউট"
              >
                <LogOut className="w-3 h-3 sm:w-4 sm:h-4" />
                <span className="text-xs sm:text-sm font-medium hidden sm:inline">লগআউট</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="w-full px-4 sm:px-6 py-5 sm:py-7">
        {/* Stats Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4 mb-6">
          <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600">মোট লেনদেন</span>
              <div className="w-8 h-8 bg-sky-50 rounded-md flex items-center justify-center">
                <Hash className="w-4 h-4 text-sky-700" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900">{stats.total}</p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600">অপেক্ষমান</span>
              <div className="w-8 h-8 bg-amber-50 rounded-md flex items-center justify-center">
                <Clock className="w-4 h-4 text-amber-700" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-semibold tabular-nums text-amber-700">
              {stats.pending}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600">সম্পন্ন</span>
              <div className="w-8 h-8 bg-emerald-50 rounded-md flex items-center justify-center">
                <CheckCircle className="w-4 h-4 text-emerald-700" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-semibold tabular-nums text-emerald-700">
              {stats.completed}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600">ব্যর্থ</span>
              <div className="w-8 h-8 bg-rose-50 rounded-md flex items-center justify-center">
                <XCircle className="w-4 h-4 text-rose-700" />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-semibold tabular-nums text-rose-700">{stats.failed}</p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-slate-600">মোট আয়</span>
              <div className="w-8 h-8 bg-teal-50 rounded-md flex items-center justify-center">
                <span className="text-sm font-bold text-teal-700">৳</span>
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-semibold tabular-nums text-teal-800">৳{stats.totalAmount}</p>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="mb-5 rounded-lg border border-slate-200 bg-white p-1.5 shadow-sm">
          <div className="flex flex-wrap gap-1">
            {sectionTabs.map((tab) => (
              <button
                type="button"
                key={tab.id}
                onClick={() => navigate(`/admin/${tab.id}`)}
                className={`shrink-0 whitespace-nowrap rounded-md px-3 sm:px-4 py-2 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-600 ${
                  activeSection === tab.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {activeSection === 'vouchers' && <VoucherManagement />}
        {activeSection === 'announcements' && <AnnouncementManagement />}
        {activeSection === 'wallet' && (
          <div className="space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-bold text-slate-900">Add-money requests</h2>
              {walletLoading && <p className="mt-3 text-sm text-slate-500">Wallet তথ্য লোড হচ্ছে…</p>}
              {walletError && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{walletError}</p>}
              <div className="mt-4 space-y-3">
                {walletRequests.map((request) => (
                  <div key={request.id} className="flex flex-col gap-3 rounded-lg border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="font-bold">{request.user?.name} • ৳{request.amount}</p>
                      <p className="text-xs text-slate-500">{request.paymentMethod} • {request.senderNumber} • {request.transactionId}</p>
                      <p className="mt-1 text-xs font-bold">{request.status}</p>
                    </div>
                    {request.status === 'PENDING' && (
                      <div className="flex gap-2">
                        <button type="button" disabled={walletActionId !== null} onClick={() => void handleWalletAction(request.id, 'approve')} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">{walletActionId === request.id ? 'প্রক্রিয়াধীন…' : 'Approve'}</button>
                        <button type="button" disabled={walletActionId !== null} onClick={() => void handleWalletAction(request.id, 'reject')} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Reject</button>
                      </div>
                    )}
                  </div>
                ))}
                {!walletLoading && !walletError && walletRequests.length === 0 && <p className="text-sm text-slate-500">কোনো wallet request নেই</p>}
              </div>
            </section>
            <section className="rounded-xl border border-slate-200 bg-white p-5">
              <h2 className="text-lg font-bold text-slate-900">All balance transactions</h2>
              <div className="mt-4 space-y-2">
                {walletTransactions.map((item) => (
                  <div key={item.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <div><p className="font-bold">{item.user?.name ?? item.userId}</p><p className="text-xs text-slate-500">{item.description}</p></div>
                    <div className="text-right"><p className={item.type === 'CREDIT' ? 'font-bold text-emerald-700' : 'font-bold text-red-700'}>{item.type === 'CREDIT' ? '+' : '-'}৳{item.amount}</p><p className="text-xs text-slate-500">Balance: ৳{item.balanceAfter}</p></div>
                  </div>
                ))}
                {!walletLoading && !walletError && walletTransactions.length === 0 && <p className="text-sm text-slate-500">কোনো transaction নেই</p>}
              </div>
            </section>
          </div>
        )}

        {activeSection === 'users' && (
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-900 sm:text-lg">
              <Users className="h-5 w-5 text-slate-600" /> User Management
            </h2>
            {usersLoading && <p className="mb-3 text-sm text-slate-500">ইউজার তালিকা লোড হচ্ছে…</p>}
            {usersError && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{usersError}</p>}
            <div className="space-y-3">
              {users.map((user) => (
                <div key={user.id} className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">{user.name}</p>
                    <p className="text-sm text-slate-500">{user.phone}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      Balance: ৳{user.walletBalance ?? 0} | Payments: {user._count?.payments ?? 0} | Vouchers: {user._count?.assignedVouchers ?? 0}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPasswordResetUser(user);
                        setNewPassword('');
                        setConfirmPassword('');
                        setPasswordResetError('');
                      }}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-purple-100 px-3 py-2 text-sm font-medium text-purple-700 transition-colors hover:bg-purple-200 focus:outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      <Key className="h-4 w-4" />
                      পাসওয়ার্ড রিসেট
                    </button>
                    {user.role !== 'ADMIN' && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteUser(user)}
                        disabled={deletingUserId !== null}
                        aria-label={`Delete user ${user.name}`}
                        title="Delete user and payment history"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-rose-200 bg-white text-rose-700 transition-colors hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deletingUserId === user.id ? (
                          <RefreshCw className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {!usersLoading && !usersError && users.length === 0 && <p className="text-sm text-slate-500">কোনো ইউজার পাওয়া যায়নি।</p>}
            </div>
          </div>
        )}

        {activeSection === 'payments' && (
          <>
        {/* Filter Tabs */}
        <div className="bg-white rounded-xl shadow-md border border-gray-100 mb-6 p-2">
          <div className="grid grid-cols-2 sm:flex gap-2">
            {(["all", "pending", "completed", "failed"] as const).map(
              (status) => (
                <button
                  key={status}
                  onClick={() => {
                    setFilter(status);
                    setCurrentPage(1);
                  }}
                  className={`px-3 sm:px-6 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                    filter === status
                      ? "bg-gradient-to-r from-purple-600 to-pink-600 text-white"
                      : "text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  {status === "all" && "সকল"}
                  {status === "pending" && "অপেক্ষমান"}
                  {status === "completed" && "সম্পন্ন"}
                  {status === "failed" && "ব্যর্থ"}
                </button>
              ),
            )}
          </div>
        </div>

        <div className="mb-6">
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setCurrentPage(1);
            }}
            placeholder="নাম, ফোন বা ট্রানজাকশন আইডি দিয়ে খুঁজুন"
            className="w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-100"
          />
        </div>

        <h2 className="text-2xl font-bold text-gray-900 mb-6">Payment Requests</h2>

        {/* Transactions List */}
        <div className="space-y-4">
          {filteredTransactions.length === 0 ? (
            <div className="bg-white rounded-xl shadow-md border border-gray-100 p-12 text-center">
              <p className="text-gray-500">কোনো লেনদেন পাওয়া যায়নি</p>
            </div>
          ) : (
            currentItems.map((transaction) => (
              <div
                key={transaction.id}
                className="bg-white rounded-xl shadow-md border border-gray-100 overflow-hidden"
              >
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <h3 className="text-lg font-semibold text-gray-900 mb-1">
                        {transaction.packageName}
                      </h3>
                      <div className="flex items-center gap-2 text-sm text-gray-500">
                        <Calendar className="w-4 h-4" />
                        <span>{transaction.date}</span>
                      </div>
                    </div>
                    <div className="text-right flex flex-col items-end gap-1">
                      <p className="text-2xl font-bold text-gray-900">
                        ৳{transaction.amount}
                      </p>
                      <div className="flex items-center gap-2 mt-1">
                        <span
                          className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${
                            transaction.status === "completed"
                              ? "bg-green-100 text-green-800 border border-green-200"
                              : transaction.status === "pending"
                                ? "bg-yellow-100 text-yellow-800 border border-yellow-300 animate-pulse"
                                : "bg-red-100 text-red-800 border border-red-200"
                          }`}
                        >
                          {transaction.status === "completed" && "✓ সম্পন্ন"}
                          {transaction.status === "pending" && "⏳ অপেক্ষমান"}
                          {transaction.status === "failed" && "✕ ব্যর্থ"}
                        </span>

                        {transaction.status === "pending" && (
                          <button
                            onClick={() => {
                              setSelectedTransaction(transaction);
                              setShowApproveModal(true);
                            }}
                            className="bg-green-600 hover:bg-green-700 text-white text-xs font-bold px-3 py-1 rounded-full transition-all shadow hover:shadow-md flex items-center gap-1"
                          >
                            <CheckCircle className="w-3.5 h-3.5" />
                            অনুমোদন করুন
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-gray-100">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                        <User className="w-5 h-5 text-blue-600" />
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">নাম</p>
                        <p className="text-sm font-medium text-gray-900">
                          {transaction.name}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-indigo-100 rounded-lg flex items-center justify-center">
                        <Wifi className="w-5 h-5 text-indigo-600" />
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">Payment Method</p>
                        <p className="text-xs font-medium text-gray-900">
                          {transaction.paymentMethod ?? 'N/A'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-pink-100 rounded-lg flex items-center justify-center">
                        <Phone className="w-5 h-5 text-pink-600" />
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">ফোন নম্বর</p>
                        <p className="text-sm font-medium text-gray-900">
                          {transaction.phoneNumber}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                        <Hash className="w-5 h-5 text-purple-600" />
                      </div>
                      <div>
                        <p className="text-xs text-gray-500">ট্রানজাকশন আইডি</p>
                        <p className="text-sm font-medium text-gray-900 font-mono">
                          {transaction.transactionId}
                        </p>
                      </div>
                    </div>
                  </div>

                  {transaction.status === 'completed' && transaction.voucherUsername && (
                    <div className="mt-4 p-4 bg-green-50 rounded-xl border border-green-200">
                      <div className="flex items-center gap-2 mb-2">
                        <div className="w-6 h-6 bg-green-500 rounded-full flex items-center justify-center">
                          <CheckCircle className="w-4 h-4 text-white" />
                        </div>
                        <span className="text-sm font-bold text-green-800">ভাউচার তথ্য (Secured)</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="bg-white rounded-lg px-3 py-2 border border-green-100">
                          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Username</p>
                          <div className="flex items-center gap-2">
                            <p className="flex-1 text-sm font-mono font-bold text-gray-900">{transaction.voucherUsername}</p>
                            <button type="button" onClick={() => void copyToClipboard(transaction.voucherUsername ?? '')} className="rounded p-1 text-gray-500" title="Username কপি করুন" aria-label="Username কপি করুন"><Copy className="h-4 w-4" /></button>
                          </div>
                        </div>
                        <div className="bg-white rounded-lg px-3 py-2 border border-green-100">
                          <p className="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Password</p>
                          <div className="flex items-center gap-2">
                            <p className="flex-1 text-sm font-mono font-bold text-gray-900">{transaction.voucherPassword ?? transaction.wifiPassword ?? ''}</p>
                            <button type="button" onClick={() => void copyToClipboard(transaction.voucherPassword ?? transaction.wifiPassword ?? '')} className="rounded p-1 text-gray-500" title="Password কপি করুন" aria-label="Password কপি করুন"><Copy className="h-4 w-4" /></button>
                          </div>
                        </div>
                      </div>
                      {transaction.macAddress && (
                        <p className="mt-2 font-mono text-xs font-semibold text-slate-700">
                          Device MAC: {transaction.macAddress}
                        </p>
                      )}
                      {transaction.deviceName && (
                        <p className="mt-1 text-xs font-semibold text-slate-700">
                          Device: {transaction.deviceName}
                        </p>
                      )}
                      <VoucherCountdown
                        packageName={transaction.packageName}
                        expiresAt={transaction.expiresAt}
                        showCountdown
                        connected={transaction.voucherConnected}
                        cancelled={!!transaction.voucherCancelledAt}
                        onlineSeconds={transaction.onlineSeconds}
                        dataUsedBytes={transaction.dataUsedBytes}
                        className="mt-3 max-w-xs"
                      />
                    </div>
                  )}

                  {/* Action Buttons for Pending Payments */}
                  {transaction.status === "pending" && (
                    <div className="flex gap-3 mt-6 pt-4 border-t border-gray-100">
                      <button
                        onClick={() => {
                          setSelectedTransaction(transaction);
                          setShowApproveModal(true);
                        }}
                        className="flex-1 bg-green-500 hover:bg-green-600 text-white py-2 px-4 rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                      >
                        <CheckCircle className="w-5 h-5" />
                        অনুমোদন করুন
                      </button>
                      <button
                        onClick={() => {
                          updatePaymentStatus(transaction.id, "failed");
                        }}
                        className="flex-1 bg-red-500 hover:bg-red-600 text-white py-2 px-4 rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                      >
                        <XCircle className="w-5 h-5" />
                        প্রত্যাখ্যান করুন
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pagination Controls */}
        {filteredTransactions.length > itemsPerPage && (
          <div className="mt-8 flex justify-center">
            <nav className="inline-flex -space-x-px rounded-md shadow-sm" aria-label="Pagination">
              <button
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
                className={`relative inline-flex items-center px-2 py-2 rounded-l-md border border-gray-300 bg-white text-sm font-medium text-gray-500 hover:bg-gray-50 ${
                  currentPage === 1 ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                পূর্ববর্তী
              </button>
              
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => handlePageChange(page)}
                  className={`relative inline-flex items-center px-4 py-2 border text-sm font-medium ${
                    currentPage === page
                      ? 'z-10 bg-purple-50 border-purple-500 text-purple-600'
                      : 'bg-white border-gray-300 text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  {page}
                </button>
              ))}
              
              <button
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === totalPages}
                className={`relative inline-flex items-center px-2 py-2 rounded-r-md border border-gray-300 bg-white text-sm font-medium text-gray-500 hover:bg-gray-50 ${
                  currentPage === totalPages ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                পরবর্তী
              </button>
            </nav>
          </div>
        )}
          </>
        )}
      </main>

      {/* Approve Payment Modal */}
      {showApproveModal && selectedTransaction && (
        <ApprovePaymentModal
          transaction={selectedTransaction}
          loading={approving}
          onClose={() => {
            setShowApproveModal(false);
            setSelectedTransaction(null);
          }}
          onApprove={async () => {
            await updatePaymentStatus(selectedTransaction.id, "completed");
            setShowApproveModal(false);
            setSelectedTransaction(null);
          }}
        />
      )}
      {passwordResetUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !resettingPassword) {
              setPasswordResetUser(null);
            }
          }}
        >
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-gray-900">পাসওয়ার্ড রিসেট</h2>
                <p className="mt-1 text-sm text-gray-600">{passwordResetUser.name}</p>
              </div>
              <button
                type="button"
                onClick={() => !resettingPassword && setPasswordResetUser(null)}
                disabled={resettingPassword}
                aria-label="Close"
                className="rounded p-1 text-gray-500 hover:bg-gray-100 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handlePasswordReset} className="space-y-4">
              <label className="block text-sm font-medium text-gray-700">
                নতুন পাসওয়ার্ড
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
                />
              </label>
              <label className="block text-sm font-medium text-gray-700">
                পাসওয়ার্ড নিশ্চিত করুন
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2"
                />
              </label>
              {passwordResetError && (
                <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                  {passwordResetError}
                </p>
              )}
              <button
                type="submit"
                disabled={resettingPassword || newPassword.length < 6 || newPassword !== confirmPassword}
                className="w-full rounded-lg bg-purple-600 px-4 py-2 font-semibold text-white hover:bg-purple-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {resettingPassword ? 'রিসেট হচ্ছে...' : 'পাসওয়ার্ড রিসেট করুন'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
