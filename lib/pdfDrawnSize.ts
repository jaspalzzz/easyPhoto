/**
 * How large each picture in a PDF is on the page, in inches: a 1.5 inch face
 * photo needs far fewer pixels than a scan that fills the sheet. Read from the
 * page content, where "cm" sets the scale and "Do" draws the picture.
 */
import type { PDFDict, PDFDocument, PDFObject, PDFRef, PDFStream } from "pdf-lib";

/** a, b, c, d of a PDF matrix; where a picture sits doesn't matter here. */
type Scale = readonly [number, number, number, number];
const SAME: Scale = [1, 0, 0, 1];

/** `m` applied first, then `n`. */
const times = (m: Scale, n: Scale): Scale => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
];

/** More page content than this is not worth a slow phone's time. */
const MAX_CONTENT_BYTES = 30e6;
const MAX_DEPTH = 12;

const isSpace = (c: number) => c === 32 || (c >= 9 && c <= 13) || c === 0;
/** ( ) < > [ ] { } / % end a word without a space. */
const isDelimiter = (c: number) =>
  c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;

/** The end of an inline picture's data: "EI" as a word, followed by page content, not by more data. */
function afterInlineImage(b: Uint8Array, from: number): number {
  for (let i = from; i + 1 < b.length; i++) {
    if (b[i] !== 69 || b[i + 1] !== 73 || !isSpace(b[i - 1])) continue;
    if (i + 2 < b.length && !isSpace(b[i + 2])) continue;
    if (b.subarray(i + 2, i + 12).every((c) => isSpace(c) || (c >= 32 && c < 127))) return i + 2;
  }
  return b.length;
}

/** Runs `onOperator` for each operator, with the numbers and the last name before it. */
export function readContent(
  b: Uint8Array,
  onOperator: (operator: string, numbers: readonly number[], name: string) => void,
): void {
  let numbers: number[] = [];
  let name = "";
  let i = 0;
  const word = () => {
    const from = i;
    while (i < b.length && !isSpace(b[i]) && !isDelimiter(b[i])) i++;
    return String.fromCharCode(...b.subarray(from, Math.min(i, from + 200)));
  };
  while (i < b.length) {
    const c = b[i];
    if (c === 37) {
      while (i < b.length && b[i] !== 10 && b[i] !== 13) i++;
    } else if (c === 40) {
      let open = 0;
      do {
        if (b[i] === 92) i++;
        else if (b[i] === 40) open++;
        else if (b[i] === 41) open--;
        i++;
      } while (open > 0 && i < b.length);
    } else if (c === 60 && b[i + 1] !== 60) {
      while (i < b.length && b[i] !== 62) i++;
    } else if (c === 47) {
      i++;
      name = word();
    } else if (isSpace(c) || isDelimiter(c)) {
      i++;
    } else {
      const text = word();
      const n = Number(text);
      if (Number.isFinite(n)) {
        numbers.push(n);
        continue;
      }
      if (text === "ID") i = afterInlineImage(b, i + 1);
      onOperator(text, numbers, name);
      numbers = [];
      name = "";
    }
  }
}

/**
 * For each picture, the inches its longer side in pixels stands for, at the
 * largest size it is drawn anywhere. A picture is left out when some use of it
 * can't be measured: a pattern, a form field, a mask. Throws when the content
 * can't be read at all.
 * @param pageScale inches to count one inch of this page as (a page measured in pixels is A4).
 */
export async function drawnInches(
  doc: PDFDocument,
  pageScale: (longSideInches: number) => number,
): Promise<Map<PDFRef, number>> {
  const { PDFName, PDFDict: Dict, PDFStream: Stream, PDFRawStream, PDFArray, PDFNumber, PDFRef: Ref, decodePDFRawStream } =
    await import("pdf-lib");
  const key = PDFName.of;
  const found = new Map<PDFRef, number>();
  /** Everything whose pictures were followed through its content. */
  const read = new Set<PDFObject>();
  const contents = new Map<PDFStream, Uint8Array>();
  let bytesRead = 0;

  const bytesOf = (stream: PDFObject | undefined): Uint8Array => {
    if (!(stream instanceof PDFRawStream)) throw new Error("page content of an unknown kind");
    let bytes = contents.get(stream);
    if (!bytes) contents.set(stream, (bytes = decodePDFRawStream(stream).decode()));
    bytesRead += bytes.length;
    if (bytesRead > MAX_CONTENT_BYTES) throw new Error("too much page content to measure");
    return bytes;
  };
  const picturesOf = (resources: PDFDict | undefined) => resources?.lookupMaybe(key("XObject"), Dict);
  const number = (dict: PDFDict, name: string) => dict.lookup(key(name), PDFNumber).asNumber();

  const walk = (bytes: Uint8Array, resources: PDFDict | undefined, start: Scale, inch: number, depth: number) => {
    if (depth > MAX_DEPTH) throw new Error("page content nested too deep");
    const pictures = picturesOf(resources);
    const saved: Scale[] = [];
    let scale = start;
    readContent(bytes, (operator, numbers, name) => {
      if (operator === "q") saved.push(scale);
      else if (operator === "Q") scale = saved.pop() ?? scale;
      else if (operator === "cm") {
        const [a, b, c, d] = numbers.slice(-6);
        scale = times([a, b, c, d], scale);
      } else if (operator === "Do") {
        const ref = pictures?.get(key(name));
        const drawn = pictures?.lookup(key(name));
        if (!(drawn instanceof Stream)) return;
        const kind = drawn.dict.lookup(key("Subtype"));
        if (kind === key("Form")) {
          read.add(drawn.dict);
          const matrix = drawn.dict.lookupMaybe(key("Matrix"), PDFArray);
          const own: Scale = matrix
            ? [0, 1, 2, 3].map((i) => matrix.lookup(i, PDFNumber).asNumber()) as unknown as Scale
            : SAME;
          walk(bytesOf(drawn), drawn.dict.lookupMaybe(key("Resources"), Dict) ?? resources, times(own, scale), inch, depth + 1);
        } else if (kind === key("Image") && ref instanceof Ref) {
          const width = number(drawn.dict, "Width");
          const height = number(drawn.dict, "Height");
          const acrossInch = (Math.hypot(scale[0], scale[1]) * inch) / width;
          const downInch = (Math.hypot(scale[2], scale[3]) * inch) / height;
          // The denser side decides, for a picture drawn stretched. NaN stays NaN.
          const inches = Math.max(acrossInch, downInch) * Math.max(width, height);
          found.set(ref, Math.max(found.get(ref) ?? 0, inches));
        }
      }
    });
  };

  for (const page of doc.getPages()) {
    const content = page.node.Contents();
    const parts = content instanceof PDFArray
      ? Array.from({ length: content.size() }, (_, i) => bytesOf(content.lookup(i)))
      : content ? [bytesOf(content)] : [];
    // One content in pieces: a piece can end between any two words.
    const whole = new Uint8Array(parts.reduce((n, p) => n + p.length + 1, 0)).fill(32);
    let at = 0;
    for (const part of parts) {
      whole.set(part, at);
      at += part.length + 1;
    }
    read.add(page.node);
    walk(whole, page.node.Resources(), SAME, pageScale(Math.max(page.getWidth(), page.getHeight()) / 72) / 72, 0);
  }

  // Pictures also used by something that was not read: their largest size is unknown.
  const check = (obj: PDFObject | undefined) => {
    const dict = obj instanceof Stream ? obj.dict : obj;
    if (dict instanceof PDFArray) dict.asArray().forEach(check);
    if (!(dict instanceof Dict)) return;
    dict.values().forEach(check);
    if (read.has(dict) || dict.get(key("Type")) === key("Pages")) return;
    const resources = dict.lookup(key("Resources"));
    if (!(resources instanceof Dict)) return;
    picturesOf(resources)?.values().forEach((value) => {
      if (value instanceof Ref) found.delete(value);
    });
  };
  doc.context.enumerateIndirectObjects().forEach(([, obj]) => check(obj));
  for (const [ref, inches] of found) if (!(inches > 0 && inches < Infinity)) found.delete(ref);
  return found;
}
