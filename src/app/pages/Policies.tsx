import { Link, useParams } from 'react-router-dom';

export default function Policies() {
  const { type } = useParams();
  const normalized = type ?? 'terms';
  const content = {
    terms: {
      title: 'Terms of Service',
      text: 'এই সাইট ব্যবহার করে আপনি বৈধ account ব্যবহার এবং বকেয়া পেমেন্ট রেকর্ড সঠিকভাবে পরিচালনা করবেন। Voucher credentials শুধুমাত্র আপনার account ব্যবহার করে নিতে হবে।',
    },
    privacy: {
      title: 'Privacy Policy',
      text: 'আমরা account, payment এবং voucher প্রয়োজনীয় তথ্য নিরাপদভাবে সংরক্ষণ করি। অন্য ব্যবহারকারীর payment, phone বা credential তথ্য আপনার কাছে প্রকাশ করা হয় না।',
    },
    refund: {
      title: 'Refund Policy',
      text: 'ব্যর্থ বা নিশ্চিত না হওয়া payment-এর জন্য voucher তৈরি হবে না। কোনো ভুল চার্জ বা refund সংক্রান্ত অভিযোগের জন্য Support সময়ে যোগাযোগ করুন।',
    },
  }[normalized as 'terms' | 'privacy' | 'refund'] ?? {
    title: 'Terms of Service',
    text: 'এই সাইটের terms সংক্রান্ত তথ্য।',
  };

  return (
    <main className="mx-auto min-h-[70vh] max-w-3xl px-4 py-12">
      <Link to="/" className="text-sm font-semibold text-pink-600">← হোমে ফিরে যান</Link>
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-black text-slate-900">{content.title}</h1>
        <p className="mt-4 leading-7 text-slate-600">{content.text}</p>
      </section>
    </main>
  );
}
