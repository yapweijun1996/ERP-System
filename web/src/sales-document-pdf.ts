import fontkit from '@pdf-lib/fontkit';
import { PDFDocument } from 'pdf-lib';
import { receiptPdfFontFeatures, savePdfWithOpenTypeFonts } from '../../src/modules/documents/pdfFont';

export interface SalesOutputDocument {
  title: string;
  details: string[];
  columns: string[];
  rows: string[][];
  totals: string[][];
}

const fontUrl = new URL('../../src/assets/fonts/NotoSansCJKsc-Regular.ttf', import.meta.url);

export async function renderSalesDocumentPdf(document: SalesOutputDocument) {
  const response = await fetch(fontUrl);
  if (!response.ok) throw new Error('Unable to load the document font.');
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(document.title);
  const font = await pdf.embedFont(await response.arrayBuffer(), {
    subset: true,
    features: receiptPdfFontFeatures,
  });

  const widths = document.columns.length === 4 ? [237, 68, 89, 81]
    : document.columns.length === 6 ? [64, 80, 117, 66, 75, 73]
      : document.columns.map(() => 523 / document.columns.length - 8);
  const columns = widths.map((_width, index) => 36 + widths.slice(0, index).reduce((x, width) => x + width + 8, 0));
  const fontSize = 10;
  let page = pdf.addPage([595, 842]);
  let y = 806;

  function wrap(value: string, width: number) {
    const lines: string[] = [];
    let line = '';
    for (const character of value.replace(/\s/g, ' ')) {
      if (line && font.widthOfTextAtSize(line + character, fontSize) > width) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
    lines.push(line);
    return lines;
  }

  function text(value: string, x: number, size = fontSize) {
    if (value) page.drawText(value, { x, y, size, font });
  }

  function startPage() {
    page = pdf.addPage([595, 842]);
    y = 806;
    for (const line of wrap(document.title, 523)) {
      text(line, 36);
      y -= 16;
    }
    headings();
  }

  function headings() {
    const labels = document.columns.map((value, index) => wrap(value, widths[index]));
    const count = Math.max(...labels.map(label => label.length));
    for (let index = 0; index < count; index++) {
      labels.forEach((label, column) => text(label[index], columns[column]));
      y -= 14;
    }
    y += 5;
    page.drawLine({ start: { x: 36, y }, end: { x: 559, y }, thickness: 0.5 });
    y -= 16;
  }

  for (const line of wrap(document.title, 410)) {
    text(line, 36, 13);
    y -= 20;
  }
  for (const detail of document.details) {
    for (const line of wrap(detail, 523)) {
      text(line, 36);
      y -= 15;
    }
  }
  y -= 14;
  headings();
  for (const row of document.rows) {
    const lines = row.map((value, index) => wrap(value, widths[index]));
    const count = Math.max(...lines.map((cell) => cell.length));
    if (y - count * 14 < 46 && count < 48) startPage();
    for (let index = 0; index < count; index++) {
      if (y < 46) startPage();
      lines.forEach((cell, column) => text(cell[index], columns[column]));
      y -= 14;
    }
    y -= 5;
  }
  if (y - document.totals.length * 17 < 46) startPage();
  y -= 8;
  for (const [label, value] of document.totals) {
    text(label, 270);
    text(value, 559 - font.widthOfTextAtSize(value, fontSize));
    y -= 17;
  }
  return savePdfWithOpenTypeFonts(pdf, [font]);
}
