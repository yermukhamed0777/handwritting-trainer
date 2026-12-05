async function pdfText(file) {
  const pdf = await import('./vendor/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href;
  const task = pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
  try {
    const document = await task.promise;
    const lines = [];
    let length = 0;
    for (let page = 1; page <= document.numPages; page++) {
      const content = await (await document.getPage(page)).getTextContent();
      let line = '';
      let previous;
      for (const item of content.items) {
        if (typeof item.str !== 'string') continue;
        const [,,,, x, y] = item.transform;
        if (previous && Math.abs(previous.y - y) > Math.max(3, item.height * .65)) {
          lines.push(line.trim());
          line = '';
        }
        if (line && previous && x - previous.end > Math.max(1, item.height * .15)) line += ' ';
        line += item.str;
        previous = { y, end: x + item.width };
        length += item.str.length;
        if (length > 500_000) throw new Error('This file contains too much text. Split it into sections.');
        if (item.hasEOL) {
          lines.push(line.trim());
          line = '';
          previous = undefined;
        }
      }
      if (line.trim()) lines.push(line.trim());
    }
    return lines.join('\n');
  } finally {
    await task.destroy();
  }
}

let zipLibrary;
function loadZip() {
  zipLibrary ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('./vendor/jszip.min.js', import.meta.url).href;
    script.onload = () => resolve(globalThis.JSZip);
    script.onerror = () => {
      zipLibrary = undefined;
      script.remove();
      reject(new Error('Could not load the Word document reader.'));
    };
    document.head.append(script);
  });
  return zipLibrary;
}

async function wordText(file) {
  const Zip = await loadZip();
  const zip = await Zip.loadAsync(file);
  const main = zip.file('word/document.xml');
  if (!main) throw new Error('This Word document has no readable text.');
  const xml = new DOMParser().parseFromString(await main.async('string'), 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('The Word document could not be parsed.');
  const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const math = 'http://schemas.openxmlformats.org/officeDocument/2006/math';
  return Array.from(xml.getElementsByTagNameNS(word, 'p'), (paragraph) =>
    Array.from(paragraph.getElementsByTagNameNS('*', 't'))
      .filter((part) => part.namespaceURI === word || part.namespaceURI === math)
      .map((part) => part.textContent).join(''),
  ).join('\n');
}

export async function readDocument(file, kind) {
  let text;
  try {
    if (kind === '.pdf') text = await pdfText(file);
    else if (kind === '.docx') text = await wordText(file);
    else text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  } catch (error) {
    if (error.message.startsWith('This file contains too much text')) throw error;
    throw new Error('Could not read this document. Try exporting it again or pasting its text.');
  }
  text = text.trim();
  if (!text) throw new Error('No text was found. For a scanned PDF, paste OCR text.');
  if (text.length > 500_000) throw new Error('This file contains too much text. Split it into sections.');
  return text;
}
