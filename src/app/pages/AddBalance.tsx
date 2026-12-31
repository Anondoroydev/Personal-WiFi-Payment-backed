import { useState } from 'react';
import { ArrowLeft, Check, Copy, Phone, AlertCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { toast } from 'sonner';
import { notifyDataChanged } from '../utils/events';

type PaymentMethod = 'bKash' | 'Nagad' | 'Rocket';

const merchantNumber = '01826339098';
const colors: Record<PaymentMethod, { gradient: string; light: string; border: string; badge: string }> = {
  bKash: { gradient: 'from-pink-600 to-pink-500', light: 'bg-pink-50 border-pink-200', border: 'border-pink-500', badge: 'bg-pink-600' },
  Nagad: { gradient: 'from-orange-600 to-orange-500', light: 'bg-orange-50 border-orange-200', border: 'border-orange-500', badge: 'bg-orange-600' },
  Rocket: { gradient: 'from-purple-600 to-purple-500', light: 'bg-purple-50 border-purple-200', border: 'border-purple-500', badge: 'bg-purple-700' },
};

export default function AddBalance() {
  const navigate = useNavigate();
  const [method, setMethod] = useState<PaymentMethod>('bKash');
  const [amount, setAmount] = useState('');
  const [senderNumber, setSenderNumber] = useState('');
  const [trxId, setTrxId] = useState('');
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ amount?: string; sender?: string; trx?: string }>({});
  const currentUser = (() => {
    try {
      return JSON.parse(localStorage.getItem('currentUser') || 'null');
    } catch {
      return null;
    }
  })();

  const copyNumber = async () => {
    await navigator.clipboard.writeText(merchantNumber).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const next: typeof errors = {};
    const numericAmount = Number(amount);
    if (!Number.isInteger(numericAmount) || numericAmount <= 0) next.amount = 'সঠিক Amount দিন';
    if (!/^01[3-9]\d{8}$/.test(senderNumber)) next.sender = 'সঠিক sender number দিন';
    const trx = trxId.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{5,29}$/.test(trx)) {
      next.trx = '৬–৩০ অক্ষরের সঠিক TrxID দিন (ইংরেজি অক্ষর, সংখ্যা বা -)';
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setLoading(true);
    try {
      await api.addWalletMoney({
        amount: numericAmount,
        name: currentUser?.name,
        senderNumber,
        transactionId: trx,
        paymentMethod: method,
      });
      notifyDataChanged('wallet');
      toast.success('Add-money request submitted');
      navigate('/user/profile');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <button type="button" onClick={() => navigate(-1)} className="mb-5 flex items-center gap-2 font-medium text-slate-600 hover:text-slate-950">
        <ArrowLeft className="h-5 w-5" /> ফিরে যান
      </button>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-4 font-bold text-slate-900">পেমেন্ট মেথড নির্বাচন করুন</h3>
            <div className="space-y-3">
              {(['bKash', 'Nagad', 'Rocket'] as PaymentMethod[]).map((item) => (
                <button type="button" key={item} onClick={() => setMethod(item)} className={`flex w-full items-center justify-between rounded-xl border-2 p-4 transition-all ${
                  method === item ? `${colors[item].border} ${colors[item].light} shadow-sm` : 'border-slate-200 bg-white'
                }`}>
                  <div className="flex items-center gap-3">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-md text-xs font-black text-white ${colors[item].badge}`}>{item}</div>
                    <div className="text-left"><div className="font-bold text-slate-900">{item}</div><div className="text-xs text-slate-500">Send Money</div></div>
                  </div>
                  {method === item && <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600"><Check className="h-4 w-4 text-white" /></div>}
                </button>
              ))}
            </div>
          </section>

          <section className={`rounded-xl bg-gradient-to-br ${colors[method].gradient} p-5 text-white shadow-lg`}>
            <p className="text-sm opacity-90">টাকা Add করুন</p>
            <h2 className="mt-1 text-2xl font-black">Wallet Balance</h2>
            <p className="mt-4 border-t border-white/30 pt-4 text-3xl font-black">{amount ? `৳${amount}` : '৳0'}</p>
          </section>

          <section className={`rounded-xl border p-5 ${colors[method].light}`}>
            <div className="mb-3 flex items-center gap-2 font-bold text-slate-800"><AlertCircle className="h-5 w-5" /> পেমেন্ট করার নিয়ম</div>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
              <li>{method} app খুলুন</li><li>Send Money নির্বাচন করুন</li><li>নিচের merchant নম্বরে টাকা পাঠান</li><li>Transaction ID নোট করুন</li><li>ফর্ম পূরণ করে সাবমিট করুন</li>
            </ol>
          </section>
        </div>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-3">
          <div className={`bg-gradient-to-br ${colors[method].gradient} p-5 text-white`}>
            <h2 className="text-xl font-black">{method} পেমেন্ট</h2>
            <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-white/20 bg-white/10 p-4">
              <div><p className="text-xs opacity-80">Merchant {method} Number</p><p className="text-2xl font-black tracking-wide">{merchantNumber}</p></div>
              <button type="button" onClick={copyNumber} className="flex items-center gap-2 rounded-lg border border-white/30 bg-white/15 px-3 py-2 text-sm">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? 'কপি হয়েছে' : 'কপি করুন'}
              </button>
            </div>
          </div>
          <form onSubmit={submit} className="space-y-5 p-5 sm:p-6">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">Amount (৳) *</label>
              <input type="number" min="1" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="কত টাকা Add করবেন" className="w-full rounded-lg border border-slate-300 px-3 py-3" />
              {errors.amount && <p className="mt-1 text-sm text-red-600">{errors.amount}</p>}
            </div>
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">আপনার {method} sender number *</label>
              <div className="relative"><Phone className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" /><input value={senderNumber} onChange={(event) => setSenderNumber(event.target.value)} inputMode="tel" placeholder="01XXXXXXXXX" className="w-full rounded-lg border border-slate-300 py-3 pl-11 pr-3" /></div>
              {errors.sender && <p className="mt-1 text-sm text-red-600">{errors.sender}</p>}
            </div>
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">{method} Transaction ID (TrxID) *</label>
              <input value={trxId} onChange={(event) => setTrxId(event.target.value)} placeholder="TrxID লিখুন" className="w-full rounded-lg border border-slate-300 px-3 py-3 font-mono uppercase" />
              {errors.trx && <p className="mt-1 text-sm text-red-600">{errors.trx}</p>}
              <p className="mt-1.5 text-xs text-slate-500">পেমেন্ট সম্পন্ন হলে SMS-এ ট্রানজাকশন আইডি পাবেন</p>
            </div>
            <div className="flex flex-col gap-3 pt-2 sm:flex-row">
              <button type="button" onClick={() => navigate(-1)} className="flex-1 rounded-lg border border-slate-300 px-5 py-3 font-bold text-slate-700">বাতিল করুন</button>
              <button type="submit" disabled={loading} className={`flex flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-r ${colors[method].gradient} px-5 py-3 font-bold text-white disabled:opacity-50`}>
                {loading ? 'যাচাই করা হচ্ছে...' : 'পেমেন্ট নিশ্চিত করুন'} <Check className="h-5 w-5" />
              </button>
            </div>
          </form>
          <div className="mx-5 mb-5 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800"><strong>নিরাপদ পেমেন্ট:</strong> Admin approve করলে wallet balance-এ টাকা যোগ হবে।</div>
        </section>
      </div>
    </main>
  );
}
