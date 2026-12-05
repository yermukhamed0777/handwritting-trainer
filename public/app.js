import { sample, buildPrompts } from './study.js';
import { readDocument } from './read-document.js';

const icons = {
  logo: '<path d="m4 17 1-4L16 2l5 5-11 11-6 1zm10-13 5 5M3 22h17"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  book: '<path d="M12 6c-3-3-6-3-9-2v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 2zm0 0v15"/>',
  note: '<path d="M5 3h14v18H5zM8 7h8m-8 4h8m-8 4h5"/>',
  tablet: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><path d="M11 18.5h2"/>',
  'arrow-right': '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  'arrow-left': '<path d="M20 12H5m6-6-6 6 6 6"/>',
  'arrow-up-right': '<path d="M6 18 18 6M7 6h11v11"/>',
  user: '<circle cx="12" cy="8" r="3"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  home: '<path d="m3 11 9-8 9 8m-2-1v10H5V10m5 10v-6h4v6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  pen: '<path d="m4 17-1 4 4-1L20 7l-3-3zm11-11 3 3"/>',
  expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  eraser: '<path d="m4 13 8-9a2 2 0 0 1 3 0l5 5a2 2 0 0 1 0 3l-7 8H8l-4-4a2 2 0 0 1 0-3zm4-4 8 8m-3 3h8"/>',
  undo: '<path d="M8 7 4 11l4 4m-4-4h10a5 5 0 0 1 5 5v2"/>',
  redo: '<path d="m16 7 4 4-4 4m4-4H10a5 5 0 0 0-5 5v2"/>',
  trash: '<path d="M4 7h16m-14 0 1 14h10l1-14M9 7V4h6v3m-5 4v6m4-6v6"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  sparkle: '<path d="M10 3c0 5-2 7-7 7 5 0 7 2 7 7 0-5 2-7 7-7-5 0-7-2-7-7zm8 10c0 3-1 4-4 4 3 0 4 1 4 4 0-3 1-4 4-4-3 0-4-1-4-4z"/>',
  bulb: '<path d="M9 18h6m-5 3h4m-5-5v-2a6 6 0 1 1 6 0v2z"/>',
  doc: '<path d="M6 3h8l4 4v14H6zm8 0v5h4m-9 4h6m-6 4h6"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  download: '<path d="M12 3v13m-5-5 5 5 5-5M4 17v4h16v-4"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const $ = (id) => document.getElementById(id);
const hydrate = (root = document) => root.querySelectorAll('[data-icon]').forEach((node) => {
  node.innerHTML = icon(node.dataset.icon);
});
hydrate();

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(`handwritting:${key}`)) ?? fallback;
  } catch {
    return fallback;
  }
}

function store(key, value) {
  try {
    localStorage.setItem(`handwritting:${key}`, JSON.stringify(value));
    return true;
  } catch {
    notify('Browser storage is unavailable or full. Free up space and try again.');
    return false;
  }
}

let toastTimer;
function notify(text) {
  $('toast').textContent = text;
  $('toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('visible'), 3200);
}

function confirmAction(title, copy, callback) {
  const dialog = $('confirm-dialog');
  $('confirm-title').textContent = title;
  $('confirm-copy').textContent = copy;
  dialog.returnValue = 'cancel';
  dialog.addEventListener('close', () => {
    if (dialog.returnValue === 'yes') callback();
  }, { once: true });
  dialog.showModal();
}

const labels = { practice: 'Practice desk', syllabus: 'Syllabus library', notes: 'Saved notes' };
let documents = read('syllabi', []);
let savedNotes = read('notes', []);
let study = read('study', { id: sample.id, position: 0 });
let view = 'practice';
let pairing = null;
let remoteConnected = false;
let remoteVersion = -1;
let remoteInk = [];

function activeDocument() {
  return documents.find((document) => document.id === study.id) || sample;
}

function currentPrompt() {
  const prompts = activeDocument().prompts;
  return prompts[Math.min(study.position, prompts.length - 1)] || prompts[0];
}

function renderPrompt() {
  const source = activeDocument();
  const index = Math.max(0, source.prompts.indexOf(currentPrompt()));
  const prompt = source.prompts[index];
  $('prompt-count').textContent = `${String(index + 1).padStart(2, '0')} / ${String(source.prompts.length).padStart(2, '0')}`;
  $('prompt-progress').style.width = `${((index + 1) / source.prompts.length) * 100}%`;
  $('prompt-topic').textContent = prompt.topic;
  $('prompt-title').textContent = prompt.title;
  $('prompt-detail').textContent = prompt.detail;
  $('formula-art').firstElementChild.textContent = prompt.art;
  $('hint-text').textContent = prompt.hint;
  $('answer-text').textContent = prompt.answer;
  $('answer').hidden = !prompt.answer;
  $('hint-text').hidden = true;
  $('answer-text').hidden = true;
  $('hint').innerHTML = `${icon('bulb')} Show hint`;
  $('answer').textContent = 'Reveal answer';
  $('previous').disabled = index === 0;
  $('next').innerHTML = `${index + 1 === source.prompts.length ? 'Start again' : 'Next prompt'} ${icon('arrow-right')}`;
  $('source-title').textContent = source.title;
  $('source-detail').textContent = `${source.prompts.length} ${source.prompts.length === 1 ? 'prompt' : 'prompts'} · ${source.id === sample.id ? 'Sample syllabus' : 'Uploaded syllabus'}`;
}

function stepPrompt(step) {
  const source = activeDocument();
  const count = source.prompts.length;
  study = { id: source.id, position: (source.prompts.indexOf(currentPrompt()) + step + count) % count };
  store('study', study);
  renderPrompt();
}

for (const [button, box, show, hide] of [
  ['hint', 'hint-text', 'Show hint', 'Hide hint'],
  ['answer', 'answer-text', 'Reveal answer', 'Hide answer'],
]) {
  $(button).addEventListener('click', () => {
    const target = $(box);
    target.hidden = !target.hidden;
    $(button).innerHTML = (button === 'hint' ? icon('bulb') : '') + (target.hidden ? show : hide);
  });
}
$('previous').onclick = () => stepPrompt(-1);
$('next').onclick = () => stepPrompt(1);

function makeButton(label, className, onClick, graphic = '') {
  const button = element('button', className);
  if (graphic) button.innerHTML = icon(graphic);
  button.append(document.createTextNode(label));
  button.onclick = onClick;
  return button;
}

function openSyllabus(source) {
  study = { id: source.id, position: source.id === study.id ? study.position : 0 };
  store('study', study);
  location.hash = 'practice';
  renderPrompt();
}

function renderLibrary() {
  $('library').replaceChildren(...[...documents, sample].map((source) => {
    const card = element('article', 'card library-card');
    const graphic = element('span', 'small-icon source-icon');
    graphic.innerHTML = icon('doc');
    card.append(graphic, element('h2', '', source.title), element('p', '', `${source.prompts.length} ${source.prompts.length === 1 ? 'prompt' : 'prompts'} · ${source.id === sample.id ? 'Sample syllabus' : source.id === study.id ? 'Active syllabus' : 'Uploaded syllabus'}`));
    const contents = element('details');
    contents.append(element('summary', '', 'View syllabus text'), element('pre', '', source.text));
    const actions = element('div', 'actions');
    actions.append(makeButton('Practice', 'button primary', () => openSyllabus(source), 'pen'));
    if (source.id !== sample.id) {
      const remove = makeButton('', 'icon-btn', () => confirmAction('Remove syllabus?', 'This removes the syllabus and its prompts from this browser.', () => {
        const remaining = documents.filter((item) => item.id !== source.id);
        if (!store('syllabi', remaining)) return;
        documents = remaining;
        if (study.id === source.id) {
          study = { id: sample.id, position: 0 };
          store('study', study);
        }
        renderLibrary();
        renderPrompt();
        notify('Syllabus removed.');
      }), 'trash');
      remove.setAttribute('aria-label', `Remove ${source.title}`);
      actions.append(remove);
    }
    card.append(contents, actions);
    return card;
  }));
}

function renderNotes() {
  if (!savedNotes.length) {
    const card = element('div', 'card empty-library');
    const graphic = element('span', 'small-icon rose');
    graphic.innerHTML = icon('note');
    card.append(graphic, element('h2', '', 'No notes yet'), element('p', '', 'Write on the practice canvas, then save your work.'));
    $('notes').replaceChildren(card);
    return;
  }
  $('notes').replaceChildren(...savedNotes.map((note) => {
    const card = element('article', 'card library-card');
    const image = element('img', 'note-image');
    image.src = note.image;
    image.alt = `Handwritten note for ${note.title}`;
    card.append(image, element('h2', '', note.title), element('p', '', `${note.source} · ${new Date(note.date).toLocaleDateString()}`));
    const actions = element('div', 'actions');
    const download = element('a', 'button secondary');
    download.href = note.image;
    download.download = 'handwritting-note.png';
    download.innerHTML = `${icon('download')} Download PNG`;
    const remove = makeButton('', 'icon-btn', () => confirmAction('Delete note?', 'This removes the saved note from this browser.', () => {
      const remaining = savedNotes.filter((item) => item.id !== note.id);
      if (!store('notes', remaining)) return;
      savedNotes = remaining;
      renderNotes();
      notify('Note deleted.');
    }), 'trash');
    remove.setAttribute('aria-label', 'Delete note');
    actions.append(download, remove);
    card.append(actions);
    return card;
  }));
}

function navigate() {
  const route = location.hash.slice(1);
  view = pairing?.role === 'tablet' || !Object.hasOwn(labels, route) ? 'practice' : route;
  for (const name of Object.keys(labels)) {
    $(`${name}-view`).hidden = view !== name;
    const link = document.querySelector(`[data-view="${name}"]`);
    if (view === name) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  $('breadcrumb').textContent = pairing?.role === 'tablet' ? 'iPad drawing pad' : labels[view];
  toggleSidebar(false);
  setExpanded(false);
  if (view === 'syllabus') renderLibrary();
  if (view === 'notes') renderNotes();
}

function toggleSidebar(open) {
  $('sidebar').classList.toggle('open', open);
  $('menu-toggle').setAttribute('aria-expanded', String(open));
}
$('menu-toggle').onclick = () => toggleSidebar(!$('sidebar').classList.contains('open'));
window.addEventListener('hashchange', navigate);
document.querySelectorAll('.close-dialog').forEach((button) => {
  button.onclick = () => button.closest('dialog').close();
});

const upload = $('upload-dialog');
$('upload-main').onclick = $('upload-library').onclick = () => upload.showModal();
const makeId = () => globalThis.crypto?.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function request(path, body, headers = { 'Content-Type': 'application/json' }) {
  const payload = headers['Content-Type'] === 'application/json' ? JSON.stringify(body) : body;
  const response = await fetch(path, { method: 'POST', headers, body: payload, signal: AbortSignal.timeout(20000) });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error || 'Request failed.'), { status: response.status });
  return result;
}

$('upload-form').onsubmit = async (event) => {
  event.preventDefault();
  const files = [...$('files').files];
  const pasted = $('paste').value.trim();
  const status = $('import-status');
  if (!pasted && !files.length) {
    status.textContent = 'Choose a file or paste some syllabus text.';
    return;
  }
  const sources = [];
  const errors = [];
  const add = (title, text) => {
    const prompts = buildPrompts(text);
    if (!prompts.length) throw new Error('No study topics were found.');
    sources.push({ title, text, prompts, id: makeId() });
  };
  event.submitter.disabled = true;
  status.textContent = 'Generating prompts…';
  if (pasted) {
    try {
      add('Pasted syllabus', pasted);
    } catch (error) {
      errors.push(`Pasted syllabus. ${error.message}`);
    }
  }
  for (const file of files) {
    try {
      const kind = file.name.match(/\.[a-z]+$/i)?.[0].toLowerCase();
      if (!['.pdf', '.docx', '.txt', '.md'].includes(kind)) throw new Error('Unsupported file type.');
      if (file.size > 10 * 1024 * 1024) throw new Error('File exceeds 10 MB.');
      const text = await readDocument(file, kind);
      add(file.name.slice(0, -kind.length) || 'Untitled syllabus', text);
    } catch (error) {
      errors.push(`${file.name}. ${error.message}`);
    }
  }
  event.submitter.disabled = false;
  if (sources.length && store('syllabi', [...sources, ...documents])) {
    documents = [...sources, ...documents];
    openSyllabus(sources[0]);
    if (pasted) $('paste').value = '';
    $('files').value = '';
    const count = sources.reduce((total, source) => total + source.prompts.length, 0);
    notify(`${count} practice ${count === 1 ? 'prompt' : 'prompts'} generated.`);
    if (!errors.length) upload.close();
  } else if (sources.length) {
    errors.push('Your browser could not save this import.');
  }
  status.textContent = errors.join(' ');
};

const canvas = $('writing');
const context = canvas.getContext('2d');
let strokes = [];
let undone = [];
let tool = 'pen';
let color = '#30272a';
let pointer = null;
let pendingStroke = null;
let lastSave = 0;

function setExpanded(expanded) {
  if (pairing?.role === 'tablet') expanded = false;
  document.querySelector('.canvas-card').classList.toggle('expanded', expanded);
  document.body.classList.toggle('has-expanded', expanded);
  $('expand').setAttribute('aria-label', expanded ? 'Exit expanded canvas' : 'Expand writing canvas');
}
$('expand').onclick = () => setExpanded(!document.body.classList.contains('has-expanded'));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    setExpanded(false);
    toggleSidebar(false);
  }
});

function renderInk(target, ink, width, height) {
  const unit = Math.min(width, height);
  target.lineJoin = 'round';
  target.lineCap = 'round';
  for (const stroke of ink) {
    if (!Array.isArray(stroke?.points) || !stroke.points.length || !/^#[0-9a-f]{6}$/i.test(stroke.color)) continue;
    target.globalCompositeOperation = stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
    target.strokeStyle = target.fillStyle = stroke.color;
    for (let i = 0; i < stroke.points.length; i++) {
      const point = stroke.points[i];
      if (!Array.isArray(point) || point.length !== 3 || !point.every(Number.isFinite)) continue;
      const previous = stroke.points[i - 1] || point;
      if (!Array.isArray(previous) || previous.length !== 3 || !previous.every(Number.isFinite)) continue;
      const size = unit * (stroke.tool === 'eraser' ? .043 : .004 + .006 * Math.max(0, Math.min(1, point[2])));
      target.beginPath();
      if (!i) {
        target.arc(point[0] * width, point[1] * height, size / 2, 0, Math.PI * 2);
        target.fill();
      } else {
        target.lineWidth = size;
        target.moveTo(previous[0] * width, previous[1] * height);
        target.lineTo(point[0] * width, point[1] * height);
        target.stroke();
      }
    }
  }
  target.globalCompositeOperation = 'source-over';
}

const canDraw = () => !remoteConnected;
const activeInk = () => remoteConnected || remoteInk.length ? remoteInk : strokes;
function repaint() {
  if (!canvas.clientWidth || !canvas.clientHeight) return;
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const width = Math.round(canvas.clientWidth * ratio);
  const height = Math.round(canvas.clientHeight * ratio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  context.clearRect(0, 0, width, height);
  const ink = activeInk();
  renderInk(context, ink, width, height);
  $('paper-empty').hidden = ink.some((stroke) => stroke?.tool === 'pen');
  $('undo').disabled = !canDraw() || !strokes.length;
  $('redo').disabled = !canDraw() || !undone.length;
  $('clear').disabled = !canDraw() || !strokes.length;
}
new ResizeObserver(repaint).observe(canvas);

function pointFrom(event, rect) {
  const normalize = (value) => Number(Math.min(1, Math.max(0, value)).toFixed(4));
  return [
    normalize((event.clientX - rect.left) / rect.width),
    normalize((event.clientY - rect.top) / rect.height),
    normalize(event.pointerType === 'pen' ? event.pressure || .5 : .5),
  ];
}

function setTool(value) {
  tool = value;
  document.querySelectorAll('[data-tool]').forEach((button) => {
    const selected = button.dataset.tool === tool;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

document.querySelectorAll('[data-tool]').forEach((button) => {
  button.onclick = () => setTool(button.dataset.tool);
});
document.querySelectorAll('[data-color]').forEach((button) => {
  button.onclick = () => {
    color = button.dataset.color;
    setTool('pen');
    document.querySelectorAll('[data-color]').forEach((swatch) => {
      swatch.classList.toggle('selected', swatch === button);
      swatch.setAttribute('aria-pressed', String(swatch === button));
    });
  };
});

canvas.onpointerdown = (event) => {
  if (!canDraw() || pointer !== null || event.button !== 0) return;
  if (remoteInk.length) {
    strokes = remoteInk;
    remoteInk = [];
  }
  event.preventDefault();
  pointer = event.pointerId;
  canvas.setPointerCapture(pointer);
  pendingStroke = { color, tool, points: [pointFrom(event, canvas.getBoundingClientRect())] };
  document.querySelector('.paper-empty').hidden = true;
  strokes.push(pendingStroke);
  undone = [];
  repaint();
};
canvas.onpointermove = (event) => {
  if (pointer !== event.pointerId) return;
  const rect = canvas.getBoundingClientRect();
  const events = event.getCoalescedEvents?.();
  for (const item of events?.length ? events : [event]) {
    const point = pointFrom(item, rect);
    const previous = pendingStroke.points.at(-1);
    if (Math.hypot(point[0] - previous[0], point[1] - previous[1]) > .001) pendingStroke.points.push(point);
  }
  repaint();
};
function finishStroke(event) {
  if (event.pointerId !== pointer) return;
  pointer = null;
  pendingStroke = null;
  sendInk();
}
canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = finishStroke;
$('undo').onclick = () => {
  if (!canDraw() || pointer !== null || !strokes.length) return;
  undone.push(strokes.pop());
  repaint();
  sendInk();
};
$('redo').onclick = () => {
  if (!canDraw() || pointer !== null || !undone.length) return;
  strokes.push(undone.pop());
  repaint();
  sendInk();
};
$('clear').onclick = () => {
  if (!canDraw() || pointer !== null) return;
  confirmAction('Clear writing canvas?', 'Save your note first if you want to keep this page.', () => {
    strokes = [];
    remoteInk = [];
    undone = [];
    repaint();
    sendInk();
  });
};

$('save-note').onclick = () => {
  if (Date.now() - lastSave < 500) return;
  if (!context.getImageData(0, 0, canvas.width, canvas.height).data.some((value, index) => index % 4 === 3 && value > 0)) {
    notify('Write something on the canvas before saving.');
    return;
  }
  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = canvas.width;
  exportCanvas.height = canvas.height;
  const exportContext = exportCanvas.getContext('2d');
  exportContext.fillStyle = '#fffcf7';
  exportContext.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  exportContext.drawImage(canvas, 0, 0);
  const note = {
    id: makeId(), title: currentPrompt().title, source: activeDocument().title,
    date: Date.now(), image: exportCanvas.toDataURL('image/png'),
  };
  if (store('notes', [note, ...savedNotes])) {
    savedNotes.unshift(note);
    lastSave = Date.now();
    notify('Note saved to your workspace.');
  }
};

function pairRequest(action, body) {
  return request(`/api/pair/${action}`, body);
}

let polling = false;
let sending = false;
let inkDirty = false;

async function sendInk() {
  if (pairing?.role !== 'tablet') return;
  inkDirty = true;
  if (sending) return;
  sending = true;
  const session = pairing;
  try {
    while (inkDirty && pairing === session) {
      inkDirty = false;
      await pairRequest('ink', { ...session, ink: strokes });
    }
    $('input-label').textContent = 'Mirroring to practice desk';
  } catch (error) {
    if (pairing === session) {
      if ([403, 404].includes(error.status)) closePair('The pairing session ended.');
      else {
        inkDirty = !error.status || error.status >= 500;
        $('input-label').textContent = inkDirty ? 'Waiting to reconnect…' : 'Page too large to mirror';
        if (!inkDirty) notify(error.message);
      }
    }
  } finally {
    sending = false;
  }
}

function closePair(message) {
  if (pairing?.role === 'host' && remoteInk.length) {
    strokes = remoteInk;
    undone = [];
  }
  if (pairing?.role === 'tablet') {
    strokes = [];
    undone = [];
  }
  pairing = null;
  remoteVersion = -1;
  remoteConnected = false;
  remoteInk = [];
  inkDirty = false;
  document.body.classList.remove('tablet-mode');
  syncPairUi();
  navigate();
  if (message) notify(message);
}

async function disconnect() {
  const session = pairing;
  if (session) {
    try {
      await pairRequest('leave', session);
    } catch (error) {
      if (![403, 404].includes(error.status)) {
        notify('Could not end the session. Try again when your connection returns.');
        return;
      }
    }
  }
  closePair('Device disconnected.');
}

async function pollPair() {
  if (!pairing || polling) return;
  const session = pairing;
  polling = true;
  try {
    if (session.role === 'tablet' && inkDirty) await sendInk();
    const status = await pairRequest('status', { ...session, version: remoteVersion });
    if (pairing !== session) return;
    if (session.role === 'host') {
      if (Array.isArray(status.ink)) remoteInk = status.ink;
      remoteVersion = status.version;
      const wasConnected = remoteConnected;
      remoteConnected = status.connected;
      if (wasConnected && !remoteConnected && remoteInk.length) {
        strokes = remoteInk;
        undone = [];
        remoteInk = [];
      }
      if (wasConnected !== remoteConnected || status.ink) syncPairUi();
    }
  } catch (error) {
    if (pairing !== session) return;
    if ([403, 404].includes(error.status)) closePair('The pairing session ended.');
    else $('input-label').textContent = 'Waiting to reconnect…';
  } finally {
    polling = false;
  }
}

const pairDialog = $('pair-dialog');
function syncPairUi() {
  const tablet = pairing?.role === 'tablet';
  $('pair-label').textContent = tablet ? 'Drawing pad settings' : remoteConnected ? 'iPad connected' : pairing ? 'Pairing code' : 'Connect iPad';
  $('device-copy').textContent = remoteConnected ? 'Your iPad ink is mirrored on the canvas.' : 'Use Apple Pencil to write on your practice canvas.';
  $('input-label').textContent = tablet ? 'Mirroring to practice desk' : remoteConnected ? 'Mirroring iPad handwriting' : 'Mouse, touch & Apple Pencil';
  document.querySelectorAll('[data-tool], [data-color]').forEach((button) => { button.disabled = remoteConnected; });
  if (pairDialog.open) renderPairDialog();
  repaint();
}

function renderPairDialog(showJoin = false) {
  const content = $('pair-content');
  content.replaceChildren();
  if (pairing) {
    const waiting = pairing.role === 'host' && !remoteConnected;
    if (waiting) {
      content.append(
        element('p', '', 'Open the same website on your iPad. Choose Connect iPad, then Enter a code.'),
        element('div', 'code', pairing.code),
      );
    } else {
      content.append(element('p', '', pairing.role === 'tablet' ? 'Your writing appears on the practice desk as you finish each stroke.' : 'Save the mirrored handwriting with Save note on the practice desk.'));
    }
    content.append(makeButton(waiting ? 'Cancel pairing' : 'Disconnect', 'button secondary', disconnect));
    return;
  }
  if (showJoin) {
    const form = element('form');
    const label = element('label', '', 'Pairing code');
    label.htmlFor = 'join-code';
    const input = element('input', 'code-input');
    input.id = 'join-code';
    input.maxLength = 8;
    input.required = true;
    input.autocapitalize = 'characters';
    input.autocomplete = 'off';
    input.placeholder = '8-character code';
    const message = element('div', 'message');
    message.setAttribute('role', 'status');
    const button = element('button', 'button primary', 'Join as drawing pad');
    form.append(label, input, message, button);
    form.onsubmit = async (event) => {
      event.preventDefault();
      const code = input.value.trim().toUpperCase();
      if (!/^[A-Z2-9]{8}$/.test(code)) {
        message.textContent = 'Enter the eight characters shown on your practice desk.';
        return;
      }
      button.disabled = true;
      try {
        pairing = { ...await pairRequest('join', { code }), role: 'tablet' };
        strokes = [];
        undone = [];
        document.body.classList.add('tablet-mode');
        pairDialog.close();
        navigate();
        syncPairUi();
        notify('Connected to practice desk.');
      } catch (error) {
        message.textContent = error.message;
        button.disabled = false;
      }
    };
    content.append(form);
    input.focus();
    return;
  }
  const options = element('div', 'pair-options');
  const start = makeButton('Create pairing code', 'button primary', async () => {
    start.disabled = true;
    try {
      pairing = { ...await pairRequest('create', {}), role: 'host' };
      syncPairUi();
      pollPair();
    } catch (error) {
      notify(error.message);
      start.disabled = false;
    }
  });
  options.append(start, makeButton('Enter a code', 'button secondary', () => renderPairDialog(true)));
  content.append(options);
}

$('pair-top').onclick = $('pair-side').onclick = () => {
  renderPairDialog();
  pairDialog.showModal();
};
setInterval(pollPair, 650);
renderPrompt();
navigate();
