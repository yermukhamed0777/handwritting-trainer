import { copyFile, mkdir } from 'node:fs/promises';

const files = {
  'node_modules/pdfjs-dist/build/pdf.min.mjs': 'pdf.min.mjs',
  'node_modules/pdfjs-dist/build/pdf.worker.min.mjs': 'pdf.worker.min.mjs',
  'node_modules/pdfjs-dist/LICENSE': 'pdfjs-LICENSE.txt',
  'node_modules/jszip/dist/jszip.min.js': 'jszip.min.js',
  'node_modules/jszip/LICENSE.markdown': 'jszip-LICENSE.txt',
};

await mkdir('public/vendor', { recursive: true });
for (const [source, target] of Object.entries(files)) {
  await copyFile(source, `public/vendor/${target}`);
}
