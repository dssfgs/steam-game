const PDFJS_VERSION = '4.8.69';
const PDFJS_BASE = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build`;

let pdfjsLibPromise = null;

export function framedInSandbox() {
  try {
    let current = window;
    while (current && current !== current.top) {
      const frame = current.frameElement;
      if (!frame) return true;
      if (frame.hasAttribute('sandbox')) return true;
      current = current.parent;
    }
  } catch {
    return true;
  }
  return false;
}

async function loadPdfJs() {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = import(`${PDFJS_BASE}/pdf.min.mjs`).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}/pdf.worker.min.mjs`;
      return lib;
    });
  }
  return pdfjsLibPromise;
}

export async function renderPdfPages(container, url, token, currentToken) {
  const pdfjsLib = await loadPdfJs();
  const response = await fetch(url);
  if (!response.ok) throw new Error(`PDF ${response.status}`);
  const data = await response.arrayBuffer();
  if (token !== currentToken()) return;

  const pdf = await pdfjsLib.getDocument({ data }).promise;
  if (token !== currentToken()) return;

  container.replaceChildren();
  const width = Math.max(280, container.clientWidth - 24);
  const outputScale = window.devicePixelRatio || 1;

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    if (token !== currentToken()) return;
    const page = await pdf.getPage(pageNumber);
    const unscaled = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: width / unscaled.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;
    canvas.setAttribute('aria-label', `第 ${pageNumber} 頁`);
    container.appendChild(canvas);
    const context = canvas.getContext('2d');
    const transform = outputScale === 1 ? null : [outputScale, 0, 0, outputScale, 0, 0];
    await page.render({ canvasContext: context, viewport, transform }).promise;
  }
}

export async function openPdf(url) {
  const pdfjsLib = await loadPdfJs();
  return pdfjsLib.getDocument(url).promise;
}

/** Worksheets print their source on each question page, e.g. "(DSE-2024 PII Q15)" or "(SCHOOL-…-P1-Q03)". */
export async function questionOn(pdf, pageNumber) {
  const { items } = await (await pdf.getPage(pageNumber)).getTextContent();
  const source = items.map((i) => i.str).join('').match(/\([^()]*P(II|I|2|1)[\s-]*Q\s*(\d+)\s*\)/);
  if (!source) return null;
  const paper = source[1] === 'II' || source[1] === '2' ? 2 : 1;
  const number = Number(source[2]);
  return { id: `${paper}-${number}`, paper, number, page: pageNumber };
}

export async function drawPage(pdf, pageNumber, width) {
  const page = await pdf.getPage(pageNumber);
  const scale = (width / page.getViewport({ scale: 1 }).width) * Math.min(2, window.devicePixelRatio || 1);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', `第 ${pageNumber} 頁`);
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  return canvas;
}
