import { useState } from 'react';
import { ArrowLeft, Check, Copy, User, Smartphone, Hash, AlertCircle, ChevronRight } from 'lucide-react';
import { WiFiPackage } from '../pages/Home';

interface PaymentFormProps {
  package: WiFiPackage;
  onSubmit: (name: string, macAddress: string, phoneNumber: string, transactionId: string, paymentMethod: string) => void;
  onCancel: () => void;
  loading?: boolean;
}

type PaymentMethod = 'bKash' | 'Nagad' | 'Rocket';

const paymentNumbers: Record<PaymentMethod, string> = {
  bKash: '01826339098',
  Nagad: '01826339098',
  Rocket: '01826339098',
};

const paymentColors: Record<PaymentMethod, { bg: string; light: string; ring: string }> = {
  bKash: { bg: 'from-pink-600 to-pink-500', light: 'bg-pink-50 border-pink-200', ring: 'border-pink-500' },
  Nagad: { bg: 'from-orange-600 to-orange-500', light: 'bg-orange-50 border-orange-200', ring: 'border-orange-500' },
  Rocket: { bg: 'from-purple-600 to-purple-500', light: 'bg-purple-50 border-purple-200', ring: 'border-purple-500' },
};

export function PaymentForm({ package: pkg, onSubmit, onCancel, loading = false }: PaymentFormProps) {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('bKash');
  const [name, setName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [transactionId, setTransactionId] = useState('');
  const [copied, setCopied] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; phone?: string; txn?: string }>({});

  const colors = paymentColors[paymentMethod];
  const merchantNumber = paymentNumbers[paymentMethod];

  const copyNumber = async () => {
    try {
      await navigator.clipboard.writeText(merchantNumber);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const validate = () => {
    const next: typeof errors = {};
    if (name.trim().length < 2) next.name = 'নাম কমপক্ষে ২ অক্ষরের হতে হবে';
    if (!/^01[3-9]\d{8}$/.test(phoneNumber)) next.phone = 'সঠিক বাংলাদেশী ফোন নম্বর দিন';

    const trx = transactionId.trim().toUpperCase();
    const isValidTrx =
      /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{8,20}$/.test(trx) ||
      /^DEMO[A-Z0-9-]{5,30}$/.test(trx);
    if (!isValidTrx) next.txn = 'TrxID format সঠিক নয় (৮-২০ অক্ষরের letters/numbers)';

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!validate()) return;
    onSubmit(name.trim(), 'N/A', phoneNumber, transactionId.trim().toUpperCase(), paymentMethod);
  };

  return (
    <div className="mx-auto max-w-5xl">
      <button type="button" onClick={onCancel} className="mb-5 flex items-center gap-2 font-medium text-slate-600 hover:text-slate-950">
        <ArrowLeft className="h-5 w-5" /> ফিরে যান
      </button>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-2">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-4 font-bold text-slate-900">পেমেন্ট মেথড নির্বাচন করুন</h3>
            <div className="space-y-3">
              {(['bKash', 'Nagad', 'Rocket'] as PaymentMethod[]).map((method) => (
                <button
                  type="button"
                  key={method}
                  onClick={() => setPaymentMethod(method)}
                  className={`flex w-full items-center justify-between rounded-xl border-2 p-4 transition-all ${
                    paymentMethod === method ? paymentColors[method].ring + ' bg-white shadow-sm' : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-md text-xs font-black text-white ${
                      method === 'bKash' ? 'bg-pink-600' : method === 'Nagad' ? 'bg-orange-600' : 'bg-purple-700'
                    }`}>
                      {method}
                    </div>
                    <div className="text-left">
                      <div className="font-bold text-slate-900">{method}</div>
                      <div className="text-xs text-slate-500">Send Money</div>
                    </div>
                  </div>
                  {paymentMethod === method && <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600"><Check className="h-4 w-4 text-white" /></div>}
                </button>
              ))}
            </div>
          </section>

          <section className={`rounded-xl bg-gradient-to-br ${colors.bg} p-5 text-white shadow-lg`}>
            <p className="text-sm opacity-90">নির্বাচিত প্যাকেজ</p>
            <h2 className="mt-1 text-2xl font-black">{pkg.name}</h2>
            <p className="mt-1 text-sm opacity-90">{pkg.duration}</p>
            <p className="mt-4 border-t border-white/30 pt-4 text-3xl font-black">৳{pkg.price}</p>
          </section>

          <section className={`rounded-xl border p-5 ${colors.light}`}>
            <div className="mb-3 flex items-center gap-2 font-bold text-slate-800">
              <AlertCircle className="h-5 w-5" /> পেমেন্ট করার নিয়ম
            </div>
            <ol className="list-decimal space-y-2 pl-5 text-sm text-slate-700">
              <li>{paymentMethod} app খুলুন</li>
              <li>Send Money নির্বাচন করুন</li>
              <li>নিচের merchant নম্বরে ৳{pkg.price} পাঠান</li>
              <li>Transaction ID নোট করুন</li>
              <li>ফর্ম পূরণ করে সাবমিট করুন</li>
            </ol>
          </section>
        </div>

        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-3">
          <div className={`bg-gradient-to-br ${colors.bg} p-5 text-white`}>
            <h2 className="text-xl font-black">{paymentMethod} পেমেন্ট</h2>
            <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-white/25 bg-white/10 p-4">
              <div>
                <p className="text-xs opacity-80">Merchant {paymentMethod} Number</p>
                <p className="text-2xl font-black tracking-wide">{merchantNumber}</p>
              </div>
              <button type="button" onClick={copyNumber} className="flex items-center gap-2 rounded-lg border border-white/30 bg-white/15 px-3 py-2 text-sm">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'কপি হয়েছে' : 'কপি'}
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5 p-5 sm:p-6">
            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">আপনার নাম *</label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input value={name} onChange={(event) => setName(event.target.value)} placeholder="আপনার পুরো নাম" className="w-full rounded-lg border border-slate-300 py-3 pl-11 pr-3 outline-none focus:border-pink-500" />
              </div>
              {errors.name && <p className="mt-1 text-sm text-red-600">{errors.name}</p>}
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">আপনার {paymentMethod} sender number *</label>
              <div className="relative">
                <Smartphone className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} inputMode="tel" placeholder="01XXXXXXXXX" className="w-full rounded-lg border border-slate-300 py-3 pl-11 pr-3 outline-none focus:border-pink-500" />
              </div>
              {errors.phone && <p className="mt-1 text-sm text-red-600">{errors.phone}</p>}
            </div>

            <div>
              <label className="mb-2 block text-sm font-semibold text-slate-700">{paymentMethod} Transaction ID (TrxID) *</label>
              <div className="relative">
                <Hash className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                <input value={transactionId} onChange={(event) => setTransactionId(event.target.value)} placeholder="TrxID লিখুন" className="w-full rounded-lg border border-slate-300 py-3 pl-11 pr-3 font-mono uppercase outline-none focus:border-pink-500" />
              </div>
              {errors.txn && <p className="mt-1 text-sm text-red-600">{errors.txn}</p>}
            </div>

            <div className="flex flex-col gap-3 pt-2 sm:flex-row">
              <button type="button" onClick={onCancel} className="flex-1 rounded-lg border border-slate-300 px-5 py-3 font-bold text-slate-700">বাতিল করুন</button>
              <button type="submit" disabled={loading} className={`flex flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-r ${colors.bg} px-5 py-3 font-bold text-white disabled:opacity-50`}>
                {loading ? 'যাচাই করা হচ্ছে...' : 'পেমেন্ট নিশ্চিত করুন'} <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
