
import * as pdfjsLib from 'pdfjs-dist';

// Configure the worker from a CDN
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.10.38/pdf.worker.min.mjs';

export class PdfService {
  /**
   * Optimized PDF Streamer for Free Tier Quotas.
   * Uses massive 125-page chunks to minimize API request frequency (RPM).
   */
  async *streamTextChunks(file: File, onProgress?: (percent: number) => void): AsyncGenerator<string> {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const numPages = pdf.numPages;
    
    const MAX_PAGES = 2000;
    const pagesToProcess = Math.min(numPages, MAX_PAGES);
    // Optimized: 125 pages per request reduces the chance of hitting 429 RPM limits.
    const CHUNK_SIZE = 125; 
    const PARALLEL_PAGE_READS = 15; 

    for (let i = 1; i <= pagesToProcess; i += CHUNK_SIZE) {
      const endPage = Math.min(i + CHUNK_SIZE - 1, pagesToProcess);
      const chunkPages: string[] = [];
      
      for (let sub = i; sub <= endPage; sub += PARALLEL_PAGE_READS) {
        const subEnd = Math.min(sub + PARALLEL_PAGE_READS - 1, endPage);
        const subBatchPromises = [];
        
        for (let p = sub; p <= subEnd; p++) {
          subBatchPromises.push((async (pageIndex) => {
            const page = await pdf.getPage(pageIndex);
            const textContent = await page.getTextContent();
            return `[P${pageIndex}] ` + textContent.items.map((item: any) => item.str).join(' ');
          })(p));
        }
        
        const results = await Promise.all(subBatchPromises);
        chunkPages.push(...results);
        
        if (onProgress) {
          onProgress(Math.round((subEnd / pagesToProcess) * 100));
        }
      }
      
      yield chunkPages.join('\n\n');
    }
  }

  async extractText(file: File): Promise<string> {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      pages.push(pdf.getPage(i).then(p => p.getTextContent()).then(tc => tc.items.map((item: any) => item.str).join(' ')));
    }
    const results = await Promise.all(pages);
    return results.join('\n');
  }
}
