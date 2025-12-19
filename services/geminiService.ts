
import { GoogleGenAI, Type, Chat } from "@google/genai";
import { AnalysisReport, Transaction, FinancialSummary } from "../types";

export class GeminiService {
  private ai: GoogleGenAI;

  constructor() {
    this.ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  /**
   * Enhanced retry logic with jittered exponential backoff.
   * Specifically handles 429 "RESOURCE_EXHAUSTED" by waiting longer.
   */
  private async withRetry<T>(fn: () => Promise<T>, retries = 6, delay = 2000): Promise<T> {
    try {
      return await fn();
    } catch (error: any) {
      const isRateLimit = error?.message?.includes('429') || 
                          error?.status === 429 || 
                          error?.message?.includes('RESOURCE_EXHAUSTED');
      
      if (isRateLimit && retries > 0) {
        // Jittered backoff to prevent thundering herd
        const jitter = Math.random() * 500;
        console.warn(`Quota reached. Cooling down for ${delay + jitter}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay + jitter));
        return this.withRetry(fn, retries - 1, delay * 2);
      }
      throw error;
    }
  }

  /**
   * High-efficiency batch extraction.
   * Sending larger chunks (100+ pages) reduces the total number of requests,
   * which is the most effective way to avoid 429 errors.
   */
  async analyzeBatch(text: string, isFirstBatch: boolean, isLastBatch: boolean): Promise<Partial<AnalysisReport>> {
    const prompt = `Forensic Extraction Mode. Output JSON only. 
    Fields: date (YYYY-MM-DD), description, category, amount (number), type (debit/credit), isReversal (bool).
    ${isFirstBatch ? "Detect CURRENCY symbol." : ""}
    Data:
    ${text}`;

    return this.withRetry(async () => {
      const response = await this.ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              currency: { type: Type.STRING },
              transactions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    date: { type: Type.STRING },
                    description: { type: Type.STRING },
                    category: { type: Type.STRING },
                    amount: { type: Type.NUMBER },
                    type: { type: Type.STRING, enum: ['credit', 'debit'] },
                    isReversal: { type: Type.BOOLEAN }
                  },
                  required: ['date', 'description', 'amount', 'type']
                }
              }
            },
            required: ['transactions']
          }
        }
      });

      if (!response.text) throw new Error("Batch payload empty.");
      return JSON.parse(response.text);
    });
  }

  async generateFinalInsights(allTransactions: Transaction[], currency: string): Promise<Partial<AnalysisReport>> {
    const slice = allTransactions.length > 200 
      ? [...allTransactions.slice(0, 100), ...allTransactions.slice(-100)] 
      : allTransactions;
      
    const prompt = `Direct Audit Summary (${allTransactions.length} items). Currency: ${currency}. Data Sample: ${JSON.stringify(slice)}`;

    return this.withRetry(async () => {
      const response = await this.ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: { type: Type.STRING },
              keyInsights: { type: Type.ARRAY, items: { type: Type.STRING } },
              anomalies: { type: Type.ARRAY, items: { type: Type.STRING } }
            }
          }
        }
      });

      return JSON.parse(response.text || "{}");
    });
  }

  createChat(report: AnalysisReport): Chat {
    return this.ai.chats.create({
      model: 'gemini-3-flash-preview',
      config: {
        systemInstruction: "Forensic Audit Assistant. Focus on transaction details."
      }
    });
  }
}
