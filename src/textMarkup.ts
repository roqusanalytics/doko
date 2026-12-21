import { PDFDocument, PDFHexString, PDFString } from "pdf-lib/es";
import { checkPdfSize } from "./pdfInput";
import type { PDFViewer } from "./viewer";

export type TextMarkupStyle = "Underline" | "StrikeOut";

export interface TextMarkupQuad { page: number; points: number[] }

export function textMarkupQuads(range: Range, viewer: PDFViewer, pageCount: number): TextMarkupQuad[] {
  const rects = [...range.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0);
  const quads: TextMarkupQuad[] = [];

  for (let index = 0; index < pageCount; index++) {
    const view = viewer.getPageView(index);
    const layer = view?.div.querySelector(".textLayer");

    if (!layer) continue;
    const box = layer.getBoundingClientRect();
    const seen = new Set<string>();

    for (const rect of rects) {
      if (rect.left < box.left - 1 || rect.right > box.right + 1 || rect.top < box.top - 1 || rect.bottom > box.bottom + 1) continue;
      const key = [rect.left, rect.top, rect.right, rect.bottom].map(n => n.toFixed(1)).join();

      if (seen.has(key)) continue;
      seen.add(key);

      const points = [
        [rect.left, rect.top],
        [rect.right, rect.top],
        [rect.left, rect.bottom],
        [rect.right, rect.bottom],
      ].flatMap(([x, y]) => view.viewport.convertToPdfPoint(x - box.left, y - box.top));

      quads.push({ page: index + 1, points });
    }
  }

  return quads;
}

export async function addTextMarkup(bytes: Uint8Array, quads: TextMarkupQuad[], style: TextMarkupStyle, color: string, note = "") {
  checkPdfSize(bytes.byteLength);

  if (!["Underline", "StrikeOut"].includes(style) || !/^#[\da-f]{6}$/i.test(color)) throw new Error("Choose a valid text marking style and color.");

  if (note.length > 10000) throw new Error("Keep the note under 10,000 characters.");

  if (!quads.length || quads.length > 10000) throw new Error("Select some document text first.");
  const pdf = await PDFDocument.load(bytes.slice(), { updateMetadata: false });
  const rgb = [1,3,5].map(index => parseInt(color.slice(index,index+2),16)/255);

  for (const {page,points} of quads) {
    if (!Number.isInteger(page) || page < 1 || page > pdf.getPageCount() || points.length !== 8 || !points.every(Number.isFinite)) throw new Error("The text selection is no longer valid. Select it again.");
    const xs = points.filter((_,i) => i%2===0), ys = points.filter((_,i) => i%2===1);

    const annotation = pdf.context.obj({ Type:"Annot", Subtype:style, Rect:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],
      QuadPoints:points, C:rgb, F:4, Contents:PDFHexString.fromText(note), NM:PDFString.of(`doko-${crypto.randomUUID()}`) });

    pdf.getPage(page-1).node.addAnnot(pdf.context.register(annotation));
  }

  return pdf.save({ updateFieldAppearances:false });
}
