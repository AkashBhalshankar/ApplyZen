import { pdfTextWith } from './pdftext';

export const MAX_BYTES = 5 * 1024 * 1024;

/** The PDF and DOCX readers are large, so they load only when a resume is actually parsed. */
async function loadPdf() {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

export const pdfText = async (data: Uint8Array) => pdfTextWith((await loadPdf()) as never, data);

/** Plain text from a PDF or DOCX, with line breaks kept so heading detection works. */
export async function extractText(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) return pdfText(new Uint8Array(buf));
  if (name.endsWith('.docx')) {
    const mammoth = (await import('mammoth/mammoth.browser')).default;
    return (await mammoth.extractRawText({ arrayBuffer: buf })).value;
  }
  throw new Error('Use a PDF or DOCX file.');
}
