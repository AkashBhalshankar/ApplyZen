/** Minimal slice of pdfjs we use, so the browser and Node (tests) builds are interchangeable. */
interface PdfLib {
  getDocument(src: { data: Uint8Array; useSystemFonts?: boolean }): {
    promise: Promise<{
      numPages: number;
      getPage(n: number): Promise<{
        getTextContent(): Promise<{ items: Array<{ str?: string; transform?: number[]; width?: number }> }>;
      }>;
    }>;
  };
}

export async function pdfTextWith(pdfjs: PdfLib, data: Uint8Array): Promise<string> {
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    let line = '';
    let lastY: number | null = null;
    let lastEnd = 0;
    const out: string[] = [];
    for (const it of content.items) {
      if (typeof it.str !== 'string' || !it.transform) continue;
      const x = it.transform[4]!;
      const y = it.transform[5]!;
      // pdfjs emits a blank item as wide as a right-aligned gap: that is the column break.
      if (!it.str.trim() && (it.width ?? 0) > 14 && lastY !== null && Math.abs(y - lastY) <= 2) {
        if (line && !line.endsWith('\t')) line += '\t';
        lastEnd = x + (it.width ?? 0);
        continue;
      }
      if (lastY !== null && Math.abs(y - lastY) > 2) {
        out.push(line);
        line = '';
      } else if (line) {
        // A wide horizontal gap is a column break ("Title <tab> Dates"). Small gaps are word spaces.
        const gap = x - lastEnd;
        if (gap > 14) line += '\t';
        else if (gap > 1.2 && !line.endsWith(' ') && !it.str.startsWith(' ')) line += ' ';
      }
      line += it.str;
      lastY = y;
      lastEnd = x + (it.width ?? 0);
    }
    out.push(line);
    pages.push(out.join('\n'));
  }
  return pages.join('\n');
}
