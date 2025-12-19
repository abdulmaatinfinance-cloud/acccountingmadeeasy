
export interface Transaction {
  date: string;
  description: string;
  category: string;
  amount: number;
  type: 'credit' | 'debit';
  reference?: string;
  balance?: number;
  isReversal?: boolean;
}

export interface FinancialSummary {
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  savingsRate: number;
  totalReversals: number;
  topSpendingCategories: { category: string; amount: number }[];
  monthlyTrend: { month: string; income: number; expenses: number }[];
}

export interface AnalysisReport {
  currency: string;
  executiveSummary: string;
  keyInsights: string[];
  anomalies: string[];
  recommendations: string[];
  transactions: Transaction[];
  summary: FinancialSummary;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

export enum AppStatus {
  IDLE = 'IDLE',
  READING = 'READING',
  ANALYZING = 'ANALYZING',
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR'
}
