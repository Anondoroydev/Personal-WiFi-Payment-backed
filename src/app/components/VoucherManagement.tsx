import { useState, useEffect, useRef } from "react";
import * as pdfjsLib from "pdfjs-dist";

// Set up pdf.js worker using CDN to avoid Vite build issues
pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
import {
  Upload,
  Plus,
  Trash2,
  Wifi,
  Key,
  Package,
  RefreshCw,
  Clock,
  Search,
  Copy,
} from "lucide-react";
import { api, Package as ApiPackage, Voucher } from "../services/api";
import { toast } from "sonner";
import { formatBanglaDateTime } from "../utils/date";
import { subscribeToRealtimeEvents, notifyDataChanged } from "../utils/events";
import { copyToClipboard } from "../utils/clipboard";
import { VoucherCountdown } from "./VoucherCountdown";

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read the file as text"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsText(file);
  });
}

function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) resolve(reader.result);
      else reject(new Error("Could not read the file as binary data"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsArrayBuffer(file);
  });
}

function getPackageLabel(pkg: ApiPackage) {
  if (pkg.type === "TV") return "TV Pack • 30 দিন";
  if (pkg.duration === 1) return "Daily Pack • ১২ ঘন্টা";
  if (pkg.duration === 7) return "Weekly Pack • ৭ দিন";
  if (pkg.duration === 30) return "Monthly Pack • ৩০ দিন";
  return pkg.name;
}

function isActiveVoucher(voucher: Voucher) {
  return voucher.status === "USED" &&
    !!voucher.assignedUserId &&
    !voucher.cancelledAt &&
    (!voucher.expiresAt || Date.parse(voucher.expiresAt) > Date.now());
}

function isConnectedVoucher(voucher: Voucher) {
  return isActiveVoucher(voucher) &&
    !!voucher.activeSessionId &&
    !!voucher.lastSeenAt &&
    Date.now() - Date.parse(voucher.lastSeenAt) <= 90_000;
}

function normalizeVoucherBatch(input: string) {
  const rows: string[] = [];

  for (const [index, rawLine] of input.replace(/^\uFEFF/, "").split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const columns = line
      .split(/[,\t;]+|\s+/)
      .map((column) => column.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
    const first = columns[0]?.toLowerCase();
    const second = columns[1]?.toLowerCase();
    if ((first === "username" || first === "user") && (second === "password" || second === "pass")) continue;
    if (columns.length < 2) {
      throw new Error(`লাইন ${index + 1}: username ও password আলাদা করে দিন।`);
    }
    rows.push(`${columns[0]},${columns[1]}`);
  }

  if (rows.length === 0) {
    throw new Error("কমপক্ষে একটি username ও password দিন।");
  }

  return `username,password\n${rows.join("\n")}`;
}

export function VoucherManagement() {
  const [packages, setPackages] = useState<ApiPackage[]>([]);
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [filter, setFilter] = useState<"AVAILABLE" | "USED">("AVAILABLE");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [packageId, setPackageId] = useState("");
  const [csv, setCsv] = useState("");
  const [stats, setStats] = useState({ available: 0, used: 0, cancelled: 0 });
  const [currentPage, setCurrentPage] = useState(1);
  const [extractingPdf, setExtractingPdf] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const itemsPerPage = 10;

  const [selectedPackageFilter, setSelectedPackageFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    loadData();

    // Instant real-time listener across tabs and windows (no timer reloads needed)
    const unsubscribe = subscribeToRealtimeEvents('vouchers', () => {
      loadData(true);
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const loadData = async (silent: boolean = false) => {
    setLoadError("");
    try {
      if (!silent) setLoading(true);
      const [pkgList, voucherList, voucherStats] = await Promise.all([
        api.getPackages(),
        api.getVouchers(),
        api.getVoucherStats(),
      ]);
      setPackages(pkgList);
      setVouchers(voucherList);
      setStats({
        ...voucherStats,
        cancelled: voucherList.filter((voucher) => voucher.status === "CANCELLED").length,
      });
      // Do not auto-select a package — require explicit user selection in the UI
      // This prevents accidental uploads to the first package. Keep packageId as "" by default.
      if (!silent) {
        setCurrentPage(1);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "অজানা সমস্যা";
      setLoadError(`ভাউচার তথ্য লোড করা যায়নি: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSingleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim() || !packageId) {
      toast.error("Package, username ও password নির্বাচন/লিখুন।");
      return;
    }
    try {
      await api.uploadVoucher({ username: username.trim(), password: password.trim(), packageId });
      toast.success("ভাউচার যোগ হয়েছে।");
      setUsername("");
      setPassword("");
      notifyDataChanged('vouchers');
      await loadData(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "অজানা সমস্যা";
      toast.error(`ভাউচার যোগ করা যায়নি: ${message}`);
    }
  };

  const handleBulkUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csv.trim() || !packageId) {
      toast.error("Package নির্বাচন করে username ও password-এর তালিকা দিন।");
      return;
    }
    try {
      const normalizedCsv = normalizeVoucherBatch(csv);
      const result = await api.bulkUploadVouchers(packageId, normalizedCsv);
      toast.success(`${result.created}টি ভাউচার যোগ হয়েছে।`);
      setCsv("");
      notifyDataChanged('vouchers');
      await loadData(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "অজানা সমস্যা";
      toast.error(`ভাউচার আপলোড করা যায়নি: ${message}`);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setExtractingPdf(true);

      if (file.type === "text/csv" || file.name.toLowerCase().endsWith(".csv")) {
        const text = await readFileAsText(file);
        setCsv(text);
        toast.success("CSV ফাইল লোড হয়েছে!");
        setExtractingPdf(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
        return;
      }

      const arrayBuffer = await readFileAsArrayBuffer(file);
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      
      let fullText = "";
      let debugInfo = "";
      for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        
        debugInfo += `Page ${i}: ${textContent.items.length} items found.\n`;
        
        // Group items by Y coordinate (with a small tolerance of 5 pixels)
        const rows: { y: number; items: any[] }[] = [];
        
        for (const item of textContent.items as any[]) {
          // item.transform is [scaleX, skewY, skewX, scaleY, translateX, translateY]
          const x = item.transform ? item.transform[4] : 0;
          const y = item.transform ? item.transform[5] : 0;
          const text = item.str ? item.str.trim() : "";
          
          if (!text) continue;
          
          const existingRow = rows.find(r => Math.abs(r.y - y) < 5);
          if (existingRow) {
            existingRow.items.push({ x, text });
          } else {
            rows.push({ y, items: [{ x, text }] });
          }
        }
        
        // Sort rows by Y descending (PDF coordinates usually start from bottom)
        rows.sort((a, b) => b.y - a.y);
        
        // Sort items in each row by X ascending
        for (const row of rows) {
          row.items.sort((a, b) => a.x - b.x);
          const rowText = row.items.map(item => item.text).join(" ");
          fullText += rowText + "\n";
        }
      }

      // Now fullText represents the text in reading order (top to bottom, left to right)
      
      const lines = fullText.split('\n').filter(Boolean);
      
      let usernames: string[] = [];
      let passwords: string[] = [];
      
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].toLowerCase();
        
        // If a line contains "username", the NEXT line usually contains the actual usernames
        if (line.includes("username") || line.includes("usernaem")) {
          if (i + 1 < lines.length) {
             const userTokens = lines[i + 1].split(/\s+/).filter(t => !t.toLowerCase().includes("password") && !t.includes("[") && !t.toLowerCase().includes("mikhmon"));
             usernames.push(...userTokens);
          }
        }
        
        // If a line contains "password", the NEXT line usually contains the actual passwords
        if (line.includes("password") || line.includes("pass")) {
          if (i + 1 < lines.length) {
             const passTokens = lines[i + 1].split(/\s+/).filter(t => !t.toLowerCase().includes("tk") && !t.toLowerCase().includes("1d") && !t.includes("http"));
             passwords.push(...passTokens);
          }
        }
      }

      let extractedCsv = "username,password\n";
      let count = 0;
      
      // Pair them up
      const minLen = Math.min(usernames.length, passwords.length);
      for (let i = 0; i < minLen; i++) {
         if (usernames[i] && passwords[i]) {
            extractedCsv += `${usernames[i]},${passwords[i]}\n`;
            count++;
         }
      }

      if (count > 0) {
        setCsv(extractedCsv);
        toast.success(`PDF থেকে ${count} টি ভাউচার পাওয়া গেছে! নিচে চেক করুন।`);
      } else {
        // Fallback: If we couldn't parse it automatically, just show the raw text
        setCsv(`--- DEBUG INFO ---\n${debugInfo}\n--- EXTRACTED TEXT ---\n${fullText || "NO TEXT FOUND. PDF might be an image or using an unsupported format."}`);
        toast.error("ভাউচারগুলো অটোমেটিক আলাদা করা যায়নি। বক্সে কাঁচা লেখা দেওয়া হলো, দয়া করে ঠিক করে নিন।");
      }
      
    } catch (_error) {
      toast.error("PDF রিড করতে সমস্যা হয়েছে।");
    } finally {
      setExtractingPdf(false);
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("আপনি কি নিশ্চিত এই ভাউচারটি ডিলিট করতে চান?")) return;
    try {
      await api.deleteVoucher(id);
      toast.success("ভাউচার ডিলিট হয়েছে");
      notifyDataChanged('vouchers');
      await loadData(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete failed");
    }
  };

  const handleCancelActiveVoucher = async (voucher: Voucher) => {
    if (!confirm(`আপনি কি ${voucher.username}-এর ${voucher.package?.name ?? ''} প্যাকেজ বাতিল করতে চান? User এরপর নতুন package নিতে পারবেন।`)) return;
    try {
      await api.cancelVoucher(voucher.id);
      toast.success('সক্রিয় ভাউচার বাতিল হয়েছে; User এখন নতুন package নিতে পারবেন।');
      notifyDataChanged('vouchers');
      notifyDataChanged('payments');
      await loadData(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'ভাউচার বাতিল করা যায়নি।');
    }
  };

  const handleDeleteAll = async () => {
    if (!confirm("Are you sure you want to delete ALL vouchers? This action cannot be undone.")) return;
    try {
      setLoading(true);
      const result = await api.deleteAllVouchers();
      toast.success(`Deleted ${result.deleted} vouchers`);
      notifyDataChanged('vouchers');
      await loadData(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Delete all failed");
    } finally {
      setLoading(false);
    }
  };

  const filteredVouchers = vouchers.filter((v) => {
    if (filter === "AVAILABLE" ? v.status !== "AVAILABLE" : !["USED", "CANCELLED"].includes(v.status)) return false;
    if (selectedPackageFilter !== "ALL" && v.packageId !== selectedPackageFilter) {
      return false;
    }
    const query = searchQuery.trim().toLowerCase();
    if (
      query &&
      ![v.username, v.assignedUser?.name, v.assignedUser?.phone]
        .some((value) => value?.toLowerCase().includes(query))
    ) {
      return false;
    }
    return true;
  });
  const activeVouchers = vouchers.filter(isActiveVoucher);

  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentItems = filteredVouchers.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.ceil(filteredVouchers.length / itemsPerPage);

  return (
    <div className="bg-white rounded-lg shadow-sm border border-gray-100 p-4 sm:p-6 mb-6 text-gray-900">
      <div className="flex flex-col gap-2 mb-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Key className="w-5 h-5 text-purple-600" />
            Voucher Management
          </h2>
          <p className="text-sm text-gray-500 font-medium mt-0.5">
            {loading ? 'ভাউচার তথ্য লোড হচ্ছে…' : <>Available: <span className="font-bold text-emerald-600">{stats.available}</span> | Used: <span className="font-bold text-gray-600">{stats.used}</span> | Cancelled: <span className="font-bold text-red-600">{stats.cancelled}</span></>}
          </p>
        </div>
        {loadError && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{loadError}</p>}
      </div>
      {!loading && !loadError && packages.length > 0 && (
        <div className="mb-6 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {packages.map((pkg) => (
            <div key={pkg.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p className="font-bold text-slate-800">{getPackageLabel(pkg)}</p>
              <p className="mt-1 text-xs text-slate-600">
                Available: {vouchers.filter((voucher) => voucher.packageId === pkg.id && voucher.status === "AVAILABLE").length}
                {" · "}
                Used: {vouchers.filter((voucher) => voucher.packageId === pkg.id && voucher.status === "USED").length}
                {" · "}
                Cancelled: {vouchers.filter((voucher) => voucher.packageId === pkg.id && voucher.status === "CANCELLED").length}
              </p>
            </div>
          ))}
        </div>
      )}
      {!loading && !loadError && activeVouchers.length > 0 && (
        <section className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <h3 className="mb-3 flex items-center gap-2 font-bold text-emerald-950">
            <Wifi className="h-5 w-5" /> বর্তমানে বৈধ voucher — {activeVouchers.length}
          </h3>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {activeVouchers.map((voucher) => (
              <article key={voucher.id} className="rounded-xl border border-emerald-200 bg-white p-3">
                <p className="font-bold text-slate-900">{voucher.assignedUser?.name ?? voucher.username}</p>
                <p className="text-xs text-slate-600">{voucher.package?.name} · {voucher.assignedUser?.phone ?? 'User info নেই'}</p>
                {voucher.macAddress && <p className="mt-1 break-all font-mono text-xs font-semibold text-slate-700">Device MAC: {voucher.macAddress}</p>}
                {voucher.deviceName && <p className="mt-1 text-xs font-semibold text-slate-700">Device: {voucher.deviceName}</p>}
                <VoucherCountdown
                  packageName={voucher.package?.name ?? 'Package'}
                  expiresAt={voucher.expiresAt}
                  showCountdown={!!voucher.expiresAt}
                  connected={isConnectedVoucher(voucher)}
                  onlineSeconds={voucher.onlineSeconds}
                  dataUsedBytes={voucher.dataUsedBytes}
                  className="mt-3"
                />
                <button
                  type="button"
                  onClick={() => handleCancelActiveVoucher(voucher)}
                  className="mt-3 w-full rounded-lg bg-amber-100 px-3 py-2 text-sm font-bold text-amber-900 hover:bg-amber-200"
                >
                  ভাউচার বাতিল করুন — নতুন package অনুমতি দিন
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 2xl:grid-cols-2 gap-4 2xl:gap-6 mb-8">
        <form onSubmit={handleSingleAdd} className="space-y-3 border border-purple-100 bg-purple-50/30 rounded-md p-4">
          <h3 className="font-semibold text-purple-900 flex items-center gap-2">
          <Plus className="w-4 h-4 text-purple-600" /> Single Voucher Add
          </h3>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">প্যাকেজ নির্বাচন করুন *</label>
            <select
              required
              value={packageId}
              onChange={(e) => setPackageId(e.target.value)}
              className="w-full border border-gray-300 rounded-md px-3 py-2 bg-white text-gray-900 font-medium focus:ring-2 focus:ring-purple-500"
            >
              <option value="">-- প্যাকেজ নির্বাচন করুন --</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  📦 {getPackageLabel(p)} - ৳{p.price}
                </option>
              ))}
            </select>
          </div>
          <input
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 font-mono bg-white text-gray-900"
          />
          <input
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 font-mono bg-white text-gray-900"
          />
          <button
            type="submit"
            className="w-full bg-purple-600 hover:bg-purple-700 text-white py-2 rounded-md font-bold shadow transition-all"
          >
            Add Voucher
          </button>
        </form>

        <form onSubmit={handleBulkUpload} className="space-y-3 border border-indigo-100 bg-indigo-50/30 rounded-md p-4">
          <div className="flex flex-col gap-2 mb-1 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="min-w-0 font-bold text-indigo-900 flex items-center gap-2">
              <Upload className="w-4 h-4 text-indigo-600" /> Bulk Paste / CSV / PDF Upload
            </h3>
            <div className="relative">
              <input
                type="file"
                accept="application/pdf,.csv"
                onChange={handleFileUpload}
                ref={fileInputRef}
                className="hidden"
                id="file-upload"
              />
              <label
                htmlFor="file-upload"
                className={`cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 text-white hover:bg-indigo-700 rounded-md text-xs font-bold shadow transition-all ${extractingPdf ? 'opacity-50 pointer-events-none' : ''}`}
              >
                {extractingPdf ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                Upload PDF / CSV
              </label>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">প্যাকেজ নির্বাচন করুন (Voucher Specific Package) *</label>
            <select
              required
              value={packageId}
              onChange={(e) => setPackageId(e.target.value)}
              className="w-full border border-gray-300 rounded-md px-3 py-2 bg-white text-gray-900 font-medium focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">-- প্যাকেজ নির্বাচন করুন (Voucher Specific Package) --</option>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  📦 {getPackageLabel(p)} - ৳{p.price}
                </option>
              ))}
            </select>
          </div>
          <textarea
            required
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            placeholder="Mikhmon থেকে paste করুন: username password প্রতি লাইনে&#10;অথবা CSV: username,password&#10;10001,abc123&#10;10002,xyz456"
            rows={4}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 font-mono text-xs bg-white text-gray-900"
          />
          <button
            type="submit"
            disabled={loading || !csv.trim() || !packageId || extractingPdf}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-2 rounded-md font-bold shadow transition-all disabled:opacity-50"
          >
            Upload Vouchers
          </button>
        </form>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col gap-3 mb-5 bg-gray-50 p-3.5 rounded-md border border-gray-200">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Status:</span>
          {(["AVAILABLE", "USED"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setFilter(s);
                setCurrentPage(1);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                filter === s
                  ? s === "AVAILABLE"
                    ? "bg-emerald-600 text-white shadow"
                    : "bg-purple-600 text-white shadow"
                  : "bg-white text-gray-700 hover:bg-gray-200 border border-gray-200"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-2 2xl:grid-cols-[minmax(12rem,1fr)_minmax(12rem,auto)_auto] 2xl:items-center">
          <label className="relative min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="ইউজারনেম / গ্রাহকের নাম / ফোন"
              aria-label="ইউজারনেম বা গ্রাহকের নাম/ফোন দিয়ে ভাউচার খুঁজুন"
              className="w-full bg-white border border-gray-300 text-gray-900 text-xs rounded-lg pl-9 pr-3 py-2 font-medium focus:ring-2 focus:ring-purple-500"
            />
          </label>
          <label className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-xs font-bold text-gray-500 uppercase tracking-wider">Package:</span>
            <select
              value={selectedPackageFilter}
              onChange={(e) => {
                setSelectedPackageFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="min-w-0 flex-1 bg-white border border-gray-300 text-gray-900 text-xs rounded-md px-3 py-2 font-bold focus:ring-2 focus:ring-purple-500"
            >
              <option value="ALL">All Packages ({vouchers.length})</option>
              {packages.map((pkg) => {
                const available = vouchers.filter((v) => v.packageId === pkg.id && v.status === "AVAILABLE").length;
                const used = vouchers.filter((v) => v.packageId === pkg.id && v.status === "USED").length;
                return (
                  <option key={pkg.id} value={pkg.id}>
                    {getPackageLabel(pkg)} (Available: {available}, Used: {used})
                  </option>
                );
              })}
            </select>
          </label>

          <button
            type="button"
            onClick={handleDeleteAll}
            disabled={loading || vouchers.length === 0}
            className="flex w-full items-center justify-center gap-1.5 px-3 py-2 bg-red-100 hover:bg-red-200 text-red-700 rounded-md text-xs font-bold disabled:opacity-50 transition-colors 2xl:w-auto"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete All
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="space-y-3 2xl:hidden">
        {currentItems.map((v) => (
          <article key={v.id} className="min-w-0 rounded-lg border border-gray-200 bg-white p-3 shadow-sm">
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="break-all font-mono font-bold text-gray-900">{v.username}</p>
                  <button
                    type="button"
                    onClick={() => void copyToClipboard(v.username)}
                    className="shrink-0 rounded p-1.5 text-gray-500"
                    title="Username কপি করুন"
                    aria-label={`Username কপি করুন ${v.username}`}
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <p className="break-all font-mono text-sm text-gray-700">{v.password}</p>
                  <button
                    type="button"
                    onClick={() => void copyToClipboard(v.password)}
                    className="shrink-0 rounded p-1.5 text-gray-500"
                    title="Password কপি করুন"
                    aria-label={`Password কপি করুন ${v.username}`}
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {isActiveVoucher(v) ? (
                <button
                  type="button"
                  onClick={() => handleCancelActiveVoucher(v)}
                  className="shrink-0 rounded-lg bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-200"
                  aria-label={`Cancel active voucher ${v.username}`}
                >
                  Cancel active
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleDelete(v.id)}
                  className="shrink-0 rounded-lg p-2 text-red-500 transition-colors hover:bg-red-50 hover:text-red-700"
                  title="Delete voucher"
                  aria-label={`Delete voucher ${v.username}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
              <span className="max-w-full break-words rounded-md border border-purple-200 bg-purple-100 px-2.5 py-1 text-xs font-bold text-purple-900">
                {v.package?.name || "Unknown"}
              </span>
              <span className={`rounded-full border px-2.5 py-1 text-[10px] font-extrabold ${
                v.status === "AVAILABLE"
                  ? "border-green-200 bg-green-100 text-green-800"
                  : "border-gray-300 bg-gray-100 text-gray-700"
              }`}>
                {v.status === "CANCELLED" ? "CANCELLED" : v.status}
              </span>
            </div>
            {v.assignedUser && (
              <div className="mt-3 break-words text-xs text-gray-600">
                <p className="font-medium text-gray-900">{v.assignedUser.name}</p>
                <p>{v.assignedUser.phone}</p>
                {v.usedAt && (
                  <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                    <Clock className="h-3 w-3 shrink-0" />
                    {formatBanglaDateTime(v.usedAt, '—')}
                  </p>
                )}
              </div>
            )}
            {v.assignedUser && (
              <>
                {v.macAddress && <p className="mt-2 text-xs font-mono text-slate-700">Device MAC: {v.macAddress}</p>}
                {v.deviceName && <p className="mt-1 text-xs font-semibold text-slate-700">Device: {v.deviceName}</p>}
                <VoucherCountdown
                  packageName={v.package?.name ?? "Package"}
                  expiresAt={v.expiresAt}
                  showCountdown={!!v.expiresAt}
                  connected={isConnectedVoucher(v)}
                  cancelled={v.status === "CANCELLED"}
                  onlineSeconds={v.onlineSeconds}
                  dataUsedBytes={v.dataUsedBytes}
                  className="mt-3"
                />
              </>
            )}
          </article>
        ))}
      </div>

      <div className="hidden overflow-x-auto rounded-md border border-gray-200 2xl:block">
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="border-b text-gray-700 font-bold bg-gray-100/80 text-xs uppercase tracking-wider">
              <th className="py-3 px-3">Username</th>
              <th className="py-3 px-3">Password</th>
              <th className="py-3 px-3">Package</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-3">Assigned User</th>
              <th className="py-3 px-3 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200">
            {currentItems.map((v) => (
              <tr key={v.id} className="hover:bg-purple-50/40 transition-colors text-gray-800">
                <td className="py-3 px-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-gray-900">{v.username}</span>
                    <button type="button" onClick={() => void copyToClipboard(v.username)} className="rounded p-1.5 text-gray-500" title="Username কপি করুন" aria-label={`Username কপি করুন ${v.username}`}>
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                </td>
                <td className="py-3 px-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-gray-700">{v.password}</span>
                    <button
                      type="button"
                      onClick={() => void copyToClipboard(v.password)}
                      className="rounded p-1.5 text-gray-500"
                      title="Password কপি করুন"
                      aria-label={`Password কপি করুন ${v.username}`}
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                </td>
                <td className="py-3 px-3">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-purple-100 text-purple-900 border border-purple-200 shadow-sm">
                    📦 {v.package?.name || "Unknown"}
                  </span>
                </td>
                <td className="py-3 px-3">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                      v.status === "AVAILABLE"
                        ? "bg-green-100 text-green-800 border border-green-200"
                        : "bg-gray-100 text-gray-700 border border-gray-300"
                    }`}
                  >
                    {v.status}
                  </span>
                </td>
                <td className="py-3 px-3 text-xs text-gray-600">
                  {v.assignedUser ? (
                    <div className="flex flex-col gap-1">
                      <span className="font-medium text-gray-900">{v.assignedUser.name}</span>
                      <span className="text-gray-500">{v.assignedUser.phone}</span>
                      {v.usedAt && (
                        <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded w-fit border border-emerald-200 mt-1">
                          <Clock className="w-3 h-3" />
                          {formatBanglaDateTime(v.usedAt, '—')}
                        </span>
                      )}
                      {v.macAddress && <span className="font-mono text-slate-700">MAC: {v.macAddress}</span>}
                      {v.deviceName && <span className="text-slate-700">Device: {v.deviceName}</span>}
                      <VoucherCountdown
                        packageName={v.package?.name ?? "Package"}
                        expiresAt={v.expiresAt}
                        showCountdown={!!v.expiresAt}
                        connected={isConnectedVoucher(v)}
                        cancelled={v.status === "CANCELLED"}
                        onlineSeconds={v.onlineSeconds}
                        dataUsedBytes={v.dataUsedBytes}
                        className="mt-2 min-w-[220px]"
                      />
                    </div>
                  ) : (
                    <span className="text-gray-400 italic">-</span>
                  )}
                </td>
                <td className="py-3 px-3 text-center">
                  {isActiveVoucher(v) ? (
                    <button
                      type="button"
                      onClick={() => handleCancelActiveVoucher(v)}
                      className="rounded-lg bg-amber-100 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-200"
                    >
                      Cancel active
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDelete(v.id)}
                      className="text-red-500 hover:text-red-700 hover:bg-red-50 p-1.5 rounded-lg transition-colors"
                      title="Delete voucher"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!loading && !loadError && filteredVouchers.length === 0 && (
        <div className="rounded-md border border-dashed border-gray-200 py-10 text-center text-gray-500">
          <p className="font-semibold text-base">কোনো {filter === "AVAILABLE" ? "available" : "used"} ভাউচার পাওয়া যায়নি</p>
          <p className="text-xs text-gray-400 mt-1">Status, search বা package filter পরিবর্তন করে দেখতে পারেন</p>
        </div>
      )}

      {/* Pagination */}
      {filteredVouchers.length > itemsPerPage && (
        <div className="flex flex-col sm:flex-row justify-between items-center gap-3 mt-4 pt-2">
          <span className="text-xs font-semibold text-gray-500">
            Showing {indexOfFirstItem + 1} to {Math.min(indexOfLastItem, filteredVouchers.length)} of {filteredVouchers.length} vouchers
          </span>
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
              className="px-3 py-1.5 rounded-lg border text-xs font-bold bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Previous
            </button>
            <span className="whitespace-nowrap text-xs font-semibold text-gray-600">
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="px-3 py-1.5 rounded-lg border text-xs font-bold bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
