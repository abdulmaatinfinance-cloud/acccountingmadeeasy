
import React, { useMemo, useState, useEffect } from 'react';
import { Transaction } from '../types';
import { Search, Filter, Eye, EyeOff, Sparkles, CheckCircle, Download, FileSpreadsheet, Check, ListChecks, RotateCcw, AlertTriangle } from 'lucide-react';

interface TransactionWithIndex extends Transaction {
  originalIndex: number;
}

interface TransactionTableProps {
  transactions: Transaction[];
  filteredTransactions: TransactionWithIndex[];
  searchTerm: string;
  setSearchTerm: (s: string) => void;
  selectedCategory: string;
  setSelectedCategory: (c: string) => void;
  onExport: (mode: 'raw' | 'categorized', format: 'csv' | 'excel', scope: 'all' | 'filtered') => void;
  onBulkUpdate: (originalIndices: number[], newCategory: string) => void;
  currency: string;
}

const CATEGORIES = [
  'All', 'Salary', 'Charges', 'Transfer Fees', 'Maintenance Fees', 'VAT', 
  'Housing', 'Food', 'Utilities', 'Transport', 'Entertainment', 'Medical', 
  'Subscriptions', 'Income (Other)', 'Miscellaneous'
];

export const TransactionTable: React.FC<TransactionTableProps> = ({ 
  transactions, 
  filteredTransactions,
  searchTerm,
  setSearchTerm,
  selectedCategory,
  setSelectedCategory,
  onExport, 
  onBulkUpdate,
  currency 
}) => {
  const [showAIInsights, setShowAIInsights] = useState(false); 
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());

  useEffect(() => {
    setSelectedIndices(new Set());
  }, [searchTerm, selectedCategory]);

  const categoryTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    CATEGORIES.forEach(cat => totals[cat] = 0);
    transactions.forEach(t => {
      const val = t.type === 'credit' ? t.amount : -t.amount;
      if (totals[t.category] !== undefined) totals[t.category] += val;
      totals['All'] += val;
    });
    return totals;
  }, [transactions]);

  const toggleSelectAll = () => {
    if (selectedIndices.size === filteredTransactions.length) {
      setSelectedIndices(new Set());
    } else {
      setSelectedIndices(new Set(filteredTransactions.map(t => t.originalIndex)));
    }
  };

  const toggleSelectOne = (idx: number) => {
    const next = new Set(selectedIndices);
    if (next.has(idx)) next.delete(idx);
    else next.add(idx);
    setSelectedIndices(next);
  };

  const formatCurrency = (val: number | string | undefined) => {
    if (val === undefined || val === '') return '';
    const num = typeof val === 'string' ? parseFloat(val) : val;
    return num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  return (
    <div className="relative">
      {selectedIndices.size > 0 && (
        <div className="sticky top-24 z-40 mb-4 animate-in slide-in-from-top-4 duration-300">
          <div className="bg-slate-900 text-white rounded-[24px] p-4 shadow-2xl flex flex-col md:flex-row items-center justify-between gap-6 border border-slate-800">
            <div className="flex items-center gap-4 pl-4">
              <ListChecks size={20} className="text-indigo-400" />
              <p className="text-sm font-bold">{selectedIndices.size} audit lines selected</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 pr-4">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">Re-categorize:</span>
              <div className="flex flex-wrap gap-1">
                {CATEGORIES.filter(c => c !== 'All').slice(0, 6).map(cat => (
                  <button key={cat} onClick={() => { onBulkUpdate(Array.from(selectedIndices), cat); setSelectedIndices(new Set()); }} className="px-3 py-1 bg-slate-800 rounded-lg text-[9px] font-black uppercase hover:bg-indigo-600 transition-colors border border-slate-700">{cat}</button>
                ))}
              </div>
              <button onClick={() => setSelectedIndices(new Set())} className="ml-4 text-[10px] font-black text-slate-400">Cancel</button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-[32px] shadow-sm border border-slate-100 overflow-hidden">
        <div className="p-8 border-b border-slate-100 bg-slate-50/20">
          <div className="flex flex-col md:flex-row justify-between items-center gap-6 mb-8">
            <h3 className="text-2xl font-black text-slate-900 tracking-tight">Audit Sieve</h3>
            <div className="flex items-center gap-3 w-full md:w-auto">
               <div className="relative flex-1 md:flex-initial">
                 <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                 <input type="text" placeholder="Sieve narration..." className="pl-12 pr-6 py-4 bg-white border border-slate-200 rounded-2xl text-xs font-bold w-full md:w-80 shadow-sm uppercase tracking-widest outline-none focus:ring-2 focus:ring-indigo-500 transition-all" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
               </div>
               <button onClick={() => setShowAIInsights(!showAIInsights)} className={`px-6 py-4 rounded-2xl border-2 transition-all flex items-center gap-2 text-[10px] font-black uppercase tracking-widest ${showAIInsights ? 'bg-indigo-600 border-indigo-600 text-white shadow-lg' : 'bg-white border-slate-100 text-slate-400 hover:border-slate-200'}`}>
                 {showAIInsights ? <EyeOff size={16} /> : <Sparkles size={16} />}
                 {showAIInsights ? "Hide AI Tags" : "Enable AI Tags"}
               </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 mb-4">
            {CATEGORIES.map(cat => (
              <button key={cat} onClick={() => setSelectedCategory(cat)} className={`px-4 py-2.5 rounded-xl text-[9px] font-black uppercase border-2 flex items-center gap-2 transition-all ${selectedCategory === cat ? 'bg-slate-900 text-white border-slate-900 shadow-lg' : 'bg-white text-slate-400 border-slate-50 hover:border-slate-200'}`}>
                {cat} <span className={`px-1.5 py-0.5 rounded-md text-[8px] ${selectedCategory === cat ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>{currency}{formatCurrency(categoryTotals[cat])}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50/50 text-slate-400 text-[10px] font-black uppercase tracking-[0.2em] border-b border-slate-100">
                <th className="px-6 py-6 w-12 text-center">
                   <button onClick={toggleSelectAll} className={`w-5 h-5 rounded border-2 mx-auto flex items-center justify-center transition-all ${selectedIndices.size === filteredTransactions.length && filteredTransactions.length > 0 ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-300'}`}>
                     {selectedIndices.size === filteredTransactions.length && filteredTransactions.length > 0 && <Check size={14} strokeWidth={4} />}
                   </button>
                </th>
                <th className="px-8 py-6">Date</th>
                <th className="px-8 py-6">Narration</th>
                <th className="px-8 py-6">Reference</th>
                {showAIInsights && <th className="px-8 py-6">Category</th>}
                <th className="px-8 py-6 text-right">Debit</th>
                <th className="px-8 py-6 text-right">Credit</th>
                <th className="px-8 py-6 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.map((t) => (
                <tr 
                  key={t.originalIndex} 
                  className={`
                    group transition-all relative
                    ${selectedIndices.has(t.originalIndex) ? 'bg-indigo-50/40' : 'hover:bg-slate-50/40'} 
                    ${t.isReversal ? 'bg-amber-50/40 border-l-[6px] border-amber-400' : 'border-l-[6px] border-transparent'}
                  `}
                >
                  <td className="px-6 py-6 text-center">
                    <button onClick={() => toggleSelectOne(t.originalIndex)} className={`w-5 h-5 rounded border-2 mx-auto flex items-center justify-center transition-all ${selectedIndices.has(t.originalIndex) ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-300 group-hover:border-indigo-400'}`}>
                      {selectedIndices.has(t.originalIndex) && <Check size={14} strokeWidth={4} />}
                    </button>
                  </td>
                  <td className="px-8 py-6 text-[11px] text-slate-400 font-black whitespace-nowrap">{t.date}</td>
                  <td className="px-8 py-6 text-xs text-slate-900 font-bold max-w-md break-words">
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center gap-2">
                        {t.isReversal && <AlertTriangle size={14} className="text-amber-600 shrink-0" />}
                        {t.description}
                      </div>
                      {t.isReversal && (
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-amber-100 text-[9px] font-black text-amber-700 uppercase tracking-widest border border-amber-200">
                            <RotateCcw size={10} strokeWidth={3} /> AUDIT REVERSAL / REFUND
                          </span>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="px-8 py-6 text-[10px] text-slate-400 font-medium font-mono">{t.reference || '—'}</td>
                  {showAIInsights && (
                    <td className="px-8 py-6">
                      <span className="px-2 py-1 rounded text-[9px] font-black uppercase bg-slate-100 text-slate-500 border border-slate-200">{t.category}</span>
                    </td>
                  )}
                  <td className={`px-8 py-6 text-xs font-black text-right tabular-nums ${t.isReversal ? 'text-amber-600' : 'text-rose-500'}`}>
                    {t.type === 'debit' ? formatCurrency(t.amount) : ''}
                  </td>
                  <td className={`px-8 py-6 text-xs font-black text-right tabular-nums ${t.isReversal ? 'text-amber-600' : 'text-emerald-500'}`}>
                    {t.type === 'credit' ? formatCurrency(t.amount) : ''}
                  </td>
                  <td className="px-8 py-6 text-xs font-bold text-right text-slate-500 tabular-nums">
                    {t.balance !== undefined ? formatCurrency(t.balance) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {filteredTransactions.length === 0 && (
          <div className="py-24 text-center">
            <p className="text-slate-400 font-black uppercase text-[10px] tracking-widest">No entries found for this filter.</p>
          </div>
        )}

        <div className="p-8 border-t border-slate-100 bg-slate-50/20 flex flex-col sm:flex-row justify-between items-center gap-6">
          <div className="flex items-center gap-3">
            <CheckCircle size={16} className="text-emerald-500" />
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Audited {filteredTransactions.length} of {transactions.length} forensic entries</span>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Filter Balance Change</p>
            <p className={`text-xl font-black ${filteredTransactions.reduce((acc, curr) => acc + (curr.type === 'credit' ? curr.amount : -curr.amount), 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {currency}{formatCurrency(filteredTransactions.reduce((acc, curr) => acc + (curr.type === 'credit' ? curr.amount : -curr.amount), 0))}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
