// Regenerates notebooks/marl_training_colab.ipynb from notebooks/marl_training_source.py.
// `# %%` markers split sections; each section's `# %% N. Title` line becomes a
// markdown heading cell, and the leading `#`-comment block of the file becomes
// the title markdown cell.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname ?? '.', '..');
const srcPath = path.join(root, 'notebooks', 'marl_training_source.py');
const outPath = path.join(root, 'notebooks', 'marl_training_colab.ipynb');

const toSource = (text) => {
  const lines = text.split('\n');
  return lines.map((l, idx) => (idx < lines.length - 1 ? l + '\n' : l)).filter((l, idx, arr) => !(idx === arr.length - 1 && l === ''));
};

const raw = fs.readFileSync(srcPath, 'utf8');
const [preamble, ...sections] = raw.split(/^# %% /m);

const cells = [];

// File header (leading #-comments) becomes the title markdown cell.
const headerLines = preamble.split('\n').filter((l) => l.startsWith('#')).map((l) => l.replace(/^# ?/, ''));
if (headerLines.length > 0) cells.push({ cell_type: 'markdown', metadata: {}, source: toSource(headerLines.join('\n')) });

for (const section of sections) {
  const lines = section.split('\n');
  // First line is the section title, e.g. "1. Setup".
  const title = lines[0].trim();
  const codeLines = lines.slice(1);
  if (title) cells.push({ cell_type: 'markdown', metadata: {}, source: toSource('## ' + title) });
  const code = codeLines.join('\n').replace(/^\n+/, '').replace(/\n+$/, '');
  if (code) cells.push({ cell_type: 'code', execution_count: null, metadata: {}, outputs: [], source: toSource(code) });
}

const notebook = {
  nbformat: 4,
  nbformat_minor: 0,
  metadata: {
    colab: { name: 'marl_training_colab.ipynb', provenance: [], toc_visible: true },
    kernelspec: { name: 'python3', display_name: 'Python 3' },
    language_info: { name: 'python' },
  },
  cells,
};

fs.writeFileSync(outPath, JSON.stringify(notebook, null, 1) + '\n');
console.log(`Wrote ${outPath} with ${cells.length} cells (${cells.filter((c) => c.cell_type === 'markdown').length} markdown, ${cells.filter((c) => c.cell_type === 'code').length} code)`);
