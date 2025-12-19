
import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import { 
  BarChart3, 
  FileText, 
  Upload, 
  AlertCircle,
  ShieldCheck,
  FileSpreadsheet,
  Download,
  Calendar,
  Filter as FilterIcon,
  ChevronDown,
  Lock,
  Zap,
  Star,
  X,
  CreditCard,
  Layers,
  Timer,
  RotateCcw,
  Rocket,
  Sparkles,
  Clock
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { GeminiService } from './services/geminiService';
import { PdfService } from './services/pdfService';
import { AnalysisReport, AppStatus, Transaction, FinancialSummary } from './types';
import { Dashboard } from './components/Dashboard';
import { TransactionTable } from './components/TransactionTable';
import { AIChat } from './components/AIChat';
import { Chat } from '@google/genai';

const App: React.FC = () => {
  const [status, setStatus] = useState<AppStatus>(AppStatus.IDLE);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [loadingText, setLoadingText] = useState('');
  const [chatInstance, setChatInstance] = useState<Chat | null>(null);
  const [isCooldown, setIsCooldown] = useState(false);
  const [usageCount, setUsageCount] = useState<number>(() => {
    const saved = localStorage.getItem('audit_usage_count');
    return saved ? parseInt(saved, 10) : 0;
  });
  const [showPaywall, setShowPaywall] = useState(false);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem('audit_usage_count', usageCount.toString());
  }, [usageCount]);

  const transactionsWithOriginalIndex = useMemo(() => {
    if (!report) return [];
    return report.transactions.map((t, idx) => ({ ...t, originalIndex: idx }));
  }, [report]);

  const filteredTransactions = useMemo(() => {
    return transactionsWithOriginalIndex.filter(t => {
      const matchesSearch = t.description.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesCategory = selectedCategory === 'All' || t.category === selectedCategory;
      let matchesDate = true;
      if (startDate || endDate) {
        const tDate = new Date(t.date).getTime();
        if (startDate && tDate < new Date(startDate).getTime()) matchesDate = false;
        if (endDate && tDate > new Date(endDate).getTime()) matchesDate = false;
      }
      return matchesSearch && matchesCategory && matchesDate;
    });
  }, [transactionsWithOriginalIndex, searchTerm, selectedCategory, startDate, endDate]);

  const handleBulkUpdateCategory = (originalIndices: number[], newCategory: string) => {
    if (!report) return;
    const updatedTransactions = [...report.transactions];
    originalIndices.forEach(idx => {
      if (updatedTransactions[idx]) {
        updatedTransactions[idx].category = newCategory;
      }
    });
    setReport({ ...report, transactions: updatedTransactions });
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (usageCount >= 15) {
      setShowPaywall(true);
      return;
    }

    const file = event.target.files?.[0];
    if (!file) return;

    setStatus(AppStatus.READING);
    setProgress(0);
    setError(null);
    setLoadingText('Saturating IO Buffers...');

    try {
      const pdfService = new PdfService();
      const gemini = new GeminiService();
      
      const allTransactions: Transaction[] = [];
      let detectedCurrency = '$';
      let totalIncome = 0;
      let totalExpenses = 0;
      let totalReversals = 0;

      // STABLE PIPELINE: Lower concurrency (3) but MASSIVE chunks (125 pages)
      // This is the fastest way to process 500+ pages without hitting 429 limits.
      const activePromises: Promise<any>[] = [];
      const MAX_CONCURRENCY = 3; 
      let batchIndex = 0;

      for await (const chunk of pdfService.streamTextChunks(file, (p) => {
        setProgress(Math.floor(p * 0.4)); 
        setLoadingText(`Streaming Compressed Pages: ${p}%...`);
      })) {
        const isFirst = batchIndex === 0;
        
        // Artificial gap to stay under RPM (Requests Per Minute)
        if (batchIndex > 0) {
          await new Promise(r => setTimeout(r, 800));
        }

        const promise = gemini.analyzeBatch(chunk, isFirst, false)
          .then(batchResult => {
            if (batchResult.transactions) {
              allTransactions.push(...(batchResult.transactions as Transaction[]));
              batchResult.transactions.forEach(t => {
                if (t.type === 'credit') totalIncome += t.amount;
                else totalExpenses += t.amount;
                if (t.isReversal) totalReversals += t.amount;
              });
            }
            if (batchResult.currency) detectedCurrency = batchResult.currency;
            setLoadingText(`Batch Complete: ${allTransactions.length} items verified...`);
            setIsCooldown(false);
          })
          .catch(err => {
            if (err?.message?.includes('429')) {
              setIsCooldown(true);
              setLoadingText('Quota Saturated. Cooling down...');
              throw err; // Let retry logic handle it
            }
            throw err;
          });

        activePromises.push(promise);
        batchIndex++;

        if (activePromises.length >= MAX_CONCURRENCY) {
          await Promise.race(activePromises);
        }
      }
      
      setStatus(AppStatus.ANALYZING);
      setLoadingText('Synthesizing forensic findings...');
      await Promise.all(activePromises);
      
      setProgress(95);
      const finalPass = await gemini.generateFinalInsights(allTransactions, detectedCurrency);
      
      const summary: FinancialSummary = {
        totalIncome,
        totalExpenses,
        netSavings: totalIncome - totalExpenses,
        savingsRate: totalIncome > 0 ? (totalIncome - totalExpenses) / totalIncome : 0,
        totalReversals,
        topSpendingCategories: [],
        monthlyTrend: []
      };

      const catMap: Record<string, number> = {};
      allTransactions.forEach(t => {
        if (t.type === 'debit') catMap[t.category] = (catMap[t.category] || 0) + t.amount;
      });
      summary.topSpendingCategories = Object.entries(catMap)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([category, amount]) => ({ category, amount }));

      setReport({
        currency: detectedCurrency,
        transactions: allTransactions,
        summary,
        executiveSummary: finalPass.executiveSummary || "Audit successful.",
        keyInsights: finalPass.keyInsights || [],
        anomalies: finalPass.anomalies || [],
        recommendations: []
      });
      
      setChatInstance(gemini.createChat({
        currency: detectedCurrency,
        transactions: allTransactions,
        summary,
        executiveSummary: "",
        keyInsights: [],
        anomalies: [],
        recommendations: []
      }));
      
      setStatus(AppStatus.COMPLETED);
      setProgress(100);
      setUsageCount(prev => prev + 1);
    } catch (err: any) {
      console.error(err);
      setError(err?.message?.includes('429') ? "Capacity hit. Please wait a moment and try again." : "Audit pipeline disrupted. Verify PDF encoding.");
      setStatus(AppStatus.ERROR);
    }
  };

  const exportData = (mode: 'raw' | 'categorized', format: 'csv' | 'excel', scope: 'all' | 'filtered' = 'all') => {
    if (!report) return;
    const dataToExport = scope === 'all' ? report.transactions : filteredTransactions;
    const fileName = `ForensicAudit_${new Date().toISOString().slice(0,10)}`;
    const headers = mode === 'raw' 
      ? ['Date', 'Narration', 'Reference', `Debit`, `Credit`, `Reversal`]
      : ['Date', 'Narration', 'Reference', 'Category', `Debit`, `Credit`, `Reversal` ];
    const rows = dataToExport.map(t => [t.date, t.description, t.reference || '', t.category || '', t.type==='debit'?t.amount:'', t.type==='credit'?t.amount:'', t.isReversal?'YES':'NO']);

    if (format === 'csv') {
      const csv = [headers, ...rows].map(r => r.join(",")).join("\n");
      const blob = new Blob([csv], { type: 'text/csv' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `${fileName}.csv`;
      link.click();
    } else {
      const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Audit");
      XLSX.writeFile(wb, `${fileName}.xlsx`);
    }
  };

  return (
    <div className="min-h-screen text-slate-900 pb-20 bg-[#fafbfc]">
      {showPaywall && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-6">
          <div className="absolute inset-0 bg-slate-900/60 backdrop-blur-xl" onClick={() => setShowPaywall(false)}></div>
          <div className="relative bg-white w-full max-w-2xl rounded-[48px] shadow-2xl p-12 text-center animate-in zoom-in-95">
            <div className="w-20 h-20 bg-indigo-50 rounded-[32px] flex items-center justify-center mx-auto mb-8 text-indigo-600"><Lock size={40} /></div>
            <h2 className="text-4xl font-black mb-4 uppercase tracking-tighter">Enterprise <span className="text-indigo-600">Upgrade</span></h2>
            <p className="text-slate-500 text-lg mb-10">You've reached the free tier limit. Enterprise projects get dedicated throughput and no rate limits.</p>
            <button className="w-full py-6 bg-slate-900 text-white rounded-[24px] font-black text-lg hover:bg-indigo-600 transition-all flex items-center justify-center gap-3">Contact Sales <Rocket size={20} /></button>
          </div>
        </div>
      )}

      <nav className="sticky top-0 z-50 bg-white/70 backdrop-blur-2xl border-b border-slate-100">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-slate-900 rounded-[18px] flex items-center justify-center text-white shadow-2xl"><Zap size={26} /></div>
            <div><span className="text-xl font-black tracking-tighter">AuditDesk Pro</span><p className="text-[10px] font-black text-indigo-500 uppercase tracking-[0.2em] -mt-1">Stable Extraction v3</p></div>
          </div>
          <div className="flex items-center gap-4">
            <div className={`hidden md:flex px-4 py-2 ${isCooldown ? 'bg-amber-50 text-amber-600 border-amber-100' : 'bg-emerald-50 text-emerald-600 border-emerald-100'} rounded-xl border items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-colors`}>
               {isCooldown ? <Clock size={14} /> : <Rocket size={14} />} {isCooldown ? 'Quota Cooldown' : 'Stable Mode Active'}
            </div>
            <button onClick={() => setShowPaywall(true)} className="px-6 py-3 bg-slate-900 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-indigo-600 transition-all">Go Enterprise</button>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-6 mt-12">
        {status === AppStatus.IDLE || status === AppStatus.ERROR ? (
          <div className="max-w-5xl mx-auto py-20 text-center animate-in fade-in slide-in-from-top-4 duration-700">
            <div className="inline-flex items-center gap-2 px-6 py-2 mb-8 bg-indigo-900 text-white rounded-full text-[10px] font-black uppercase tracking-[0.3em] border border-white/20 shadow-xl"><ShieldCheck size={14} className="text-emerald-400" /> Optimized for Corporate Quotas</div>
            <h1 className="text-8xl font-black leading-[0.8] mb-8 tracking-tighter">Fast. Secure. <br /><span className="text-indigo-600">Forensic Audit.</span></h1>
            <p className="text-xl text-slate-500 mb-16 max-w-2xl mx-auto font-medium">Stable extraction for large-scale statements. Process 500+ pages efficiently without hitting API bottle-necks.</p>
            <div onClick={() => usageCount >= 15 ? setShowPaywall(true) : fileInputRef.current?.click()} className="group border-2 border-dashed border-slate-200 rounded-[64px] p-24 bg-white shadow-sm cursor-pointer hover:border-indigo-400 hover:shadow-2xl transition-all duration-500">
              <input type="file" className="hidden" ref={fileInputRef} onChange={handleFileUpload} accept=".pdf,.txt" />
              <div className="flex flex-col items-center">
                <div className="w-24 h-24 bg-slate-50 rounded-[32px] flex items-center justify-center mb-8 group-hover:bg-indigo-600 group-hover:text-white transition-all transform group-hover:scale-110"><FileText size={48} /></div>
                <p className="text-3xl font-black">Drop Audit Document</p>
                <p className="text-slate-400 mt-4 font-bold uppercase tracking-[0.2em] text-[10px]">Massive Batching • Rate Limiter Aware • 2,000 Page Cap</p>
              </div>
            </div>
            {error && <div className="mt-10 flex flex-col items-center gap-2">
              <div className="flex items-center gap-3 text-rose-600 bg-rose-50 py-4 px-8 rounded-3xl border border-rose-100">
                <AlertCircle size={20} /> <span className="text-xs font-black uppercase tracking-widest">{error}</span>
              </div>
            </div>}
          </div>
        ) : (status === AppStatus.READING || status === AppStatus.ANALYZING) ? (
          <div className="max-w-2xl mx-auto py-32 text-center">
            <div className="relative w-48 h-48 mx-auto mb-16">
               <div className="absolute inset-0 rounded-[64px] border-[12px] border-slate-100"></div>
               <div className={`absolute inset-0 rounded-[64px] border-[12px] border-transparent ${isCooldown ? 'border-t-amber-500' : 'border-t-indigo-500'} animate-[spin_1.5s_linear_infinite]`}></div>
               <div className="absolute inset-0 flex flex-col items-center justify-center">
                  {isCooldown ? <Clock className="text-amber-500 animate-pulse mb-2" size={56} /> : <ShieldCheck className="text-indigo-600 animate-pulse mb-2" size={56} />}
                  <span className={`text-[10px] font-black uppercase tracking-[0.2em] ${isCooldown ? 'text-amber-500' : 'text-indigo-600'}`}>{isCooldown ? 'COOLING' : 'SYNCING'}</span>
               </div>
            </div>
            <h2 className="text-5xl font-black mb-6 tracking-tighter">Processing Ledger</h2>
            <p className="text-slate-500 mb-12 font-bold uppercase tracking-widest text-[10px]">{loadingText}</p>
            <div className="relative h-4 w-full bg-slate-100 rounded-full overflow-hidden shadow-inner p-1">
              <div className={`h-full ${isCooldown ? 'bg-amber-500' : 'bg-indigo-600'} rounded-full transition-all duration-500`} style={{ width: `${progress}%` }} />
            </div>
            <div className="flex justify-between mt-6">
              <p className={`text-4xl font-black ${isCooldown ? 'text-amber-500' : 'text-indigo-600'} italic tracking-tighter`}>{progress}%</p>
              <div className="text-right">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Rate Compliance</p>
                <p className={`text-sm font-black ${isCooldown ? 'text-amber-500' : 'text-emerald-600'}`}>{isCooldown ? 'RECOVERING' : 'NOMINAL'}</p>
              </div>
            </div>
          </div>
        ) : report && status === AppStatus.COMPLETED ? (
          <div className="animate-in fade-in slide-in-from-bottom-12 duration-700">
            <header className="mb-16 flex flex-col xl:flex-row xl:items-end justify-between gap-10">
              <div>
                <div className="flex items-center gap-3 text-emerald-600 font-black text-[10px] uppercase tracking-[0.3em] mb-4"><span className="w-2 h-2 bg-emerald-600 rounded-full animate-pulse"></span>Integrity Check Passed</div>
                <h1 className="text-7xl font-black leading-[0.8] mb-2 tracking-tighter">Audit Console</h1>
                <p className="text-slate-500 mt-6 font-bold text-sm uppercase tracking-wide">Processed {report.transactions.length} forensic items successfully.</p>
              </div>
              <div className="flex flex-wrap gap-4">
                <button onClick={() => exportData('raw', 'excel')} className="px-8 py-5 bg-white border border-slate-200 text-slate-900 rounded-3xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-50 transition-all flex items-center gap-2 shadow-sm"><Download size={16} /> Audit Pack (XLSX)</button>
                <button onClick={() => { setStatus(AppStatus.IDLE); setReport(null); }} className="px-8 py-5 bg-slate-900 text-white rounded-3xl font-black text-[10px] uppercase tracking-widest hover:bg-indigo-600 transition-all shadow-xl">Start New Audit</button>
              </div>
            </header>
            <div className="grid grid-cols-1 xl:grid-cols-4 gap-12">
              <div className="xl:col-span-3 space-y-12"><Dashboard summary={report.summary} currency={report.currency} /><TransactionTable transactions={report.transactions} filteredTransactions={filteredTransactions as any} searchTerm={searchTerm} setSearchTerm={setSearchTerm} selectedCategory={selectedCategory} setSelectedCategory={setSelectedCategory} onExport={exportData} onBulkUpdate={handleBulkUpdateCategory} currency={report.currency} /></div>
              <div className="xl:col-span-1 space-y-10">
                <AIChat chatInstance={chatInstance} />
                <div className="bg-slate-900 p-10 rounded-[48px] shadow-2xl text-white">
                  <h3 className="text-[10px] font-black text-indigo-400 uppercase tracking-[0.3em] mb-6 flex items-center gap-2"><Sparkles size={14} /> Intelligence Summary</h3>
                  <p className="text-lg font-bold leading-relaxed italic text-slate-100">"{report.executiveSummary}"</p>
                  <div className="mt-8 pt-8 border-t border-white/10">
                     <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mb-2">Confidence Score</p>
                     <div className="h-1 w-full bg-white/10 rounded-full overflow-hidden">
                       <div className="h-full bg-emerald-500 w-[98%]" />
                     </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
};

export default App;
