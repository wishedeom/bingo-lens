import { cellCount, center, validNumber } from './odds.js';

const fullCrop = () => ({ left: 0, top: 0, right: 1, bottom: 1 });
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const vendor = name => new URL(`./vendor/${name}`, import.meta.url).href;
let loadingOcr;

function ocrScript() {
  if (!loadingOcr) {
    loadingOcr = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = vendor('tesseract.min.js');
      script.onload = () => resolve(window.Tesseract);
      script.onerror = () => {
        loadingOcr = null;
        script.remove();
        reject(new Error('Could not load the text reader.'));
      };
      document.head.append(script);
    });
  }
  return loadingOcr;
}

function canvas(width, height) {
  const result = document.createElement('canvas');
  result.width = Math.max(1, Math.round(width));
  result.height = Math.max(1, Math.round(height));
  return result;
}

async function readGrid(photo, crop, active, progress) {
  const engine = await ocrScript();
  if (!active()) return null;
  const worker = await engine.createWorker('eng', 1, {
    workerPath: vendor('worker.min.js'),
    corePath: vendor('tesseract-core-lstm.wasm.js'),
    langPath: new URL('./vendor', import.meta.url).href,
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789', user_defined_dpi: '300' });
    const values = Array(cellCount).fill(0);
    const results = new Map();
    const tile = canvas(170, 140);
    const context = tile.getContext('2d', { alpha: false });
    const x = crop.left * photo.width;
    const y = crop.top * photo.height;
    const width = (crop.right - crop.left) * photo.width / 5;
    const height = (crop.bottom - crop.top) * photo.height / 5;
    const size = Math.min(132 / width, 104 / height);
    let checked = 0;
    for (let cell = 0; cell < cellCount; cell++) {
      if (cell === center) continue;
      if (!active()) return null;
      const column = cell % 5;
      const left = x + (column + 0.09) * width;
      const top = y + (Math.floor(cell / 5) + 0.1) * height;
      const targetWidth = width * 0.82 * size;
      const targetHeight = height * 0.8 * size;
      context.fillStyle = '#fff';
      context.fillRect(0, 0, tile.width, tile.height);
      context.drawImage(photo, left, top, width * 0.82, height * 0.8,
        (tile.width - targetWidth) / 2, (tile.height - targetHeight) / 2, targetWidth, targetHeight);
      let { data } = await worker.recognize(tile);
      let number = readNumber(data.text);
      if (!validNumber(number, column)) {
        const enlarged = canvas(tile.width * 2, tile.height * 2);
        const larger = enlarged.getContext('2d', { alpha: false });
        larger.fillStyle = '#fff';
        larger.fillRect(0, 0, enlarged.width, enlarged.height);
        larger.drawImage(photo, left, top, width * 0.82, height * 0.8,
          tile.width - targetWidth, tile.height - targetHeight, targetWidth * 2, targetHeight * 2);
        await worker.setParameters({ tessedit_pageseg_mode: '13', tessedit_char_whitelist: '' });
        ({ data } = await worker.recognize(enlarged));
        await worker.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789' });
        number = readNumber(data.text);
      }
      if (validNumber(number, column)) {
        const previous = results.get(number);
        if (!previous || data.confidence > previous.confidence) {
          if (previous) values[previous.cell] = 0;
          values[cell] = number;
          results.set(number, { cell, confidence: data.confidence });
        }
      }
      checked++;
      if (active()) progress(checked);
    }
    return values;
  } finally {
    await worker.terminate();
  }
}

function readNumber(raw) {
  const digits = raw.replace(/\s/g, '');
  return /^\d{1,2}$/.test(digits) ? Number(digits) : 0;
}

export function attachScanner(onRead) {
  const $ = id => document.getElementById(id);
  const dialog = $('photo-dialog');
  const strip = $('crop-area');
  const preview = $('preview');
  const box = $('crop-box');
  const status = $('scan-status');
  let photo;
  let crop = fullCrop();
  let scanId = 0;
  let drag;

  function positionBox() {
    box.style.inset = `${crop.top * 100}% ${(1 - crop.right) * 100}% ${(1 - crop.bottom) * 100}% ${crop.left * 100}%`;
  }

  function showStatus(text, error = false) {
    status.hidden = !text;
    status.textContent = text;
    status.classList.toggle('error', error);
  }

  function buttons(enabled) {
    for (const id of ['read', 'rotate', 'reset-crop']) $(id).disabled = !enabled;
  }

  function updatePreview() {
    preview.src = photo.toDataURL('image/jpeg', 0.87);
    positionBox();
  }

  function discard() {
    scanId++;
    preview.removeAttribute('src');
    photo = null;
  }

  async function openFile(file) {
    discard();
    const current = scanId;
    crop = fullCrop();
    strip.hidden = true;
    buttons(false);
    showStatus('Opening photo…');
    dialog.showModal();
    const source = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = source;
      await image.decode();
      if (current !== scanId || !dialog.open) return;
      const scale = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
      photo = canvas(image.naturalWidth * scale, image.naturalHeight * scale);
      photo.getContext('2d').drawImage(image, 0, 0, photo.width, photo.height);
      updatePreview();
      strip.hidden = false;
      buttons(true);
      showStatus('');
    } catch {
      if (current === scanId && dialog.open) showStatus('This photo could not be opened. Try a JPG or PNG photo.', true);
    } finally {
      URL.revokeObjectURL(source);
    }
  }

  function adjust(corner, dx, dy) {
    if (corner === 'move') {
      dx = clamp(dx, -crop.left, 1 - crop.right);
      dy = clamp(dy, -crop.top, 1 - crop.bottom);
      crop.left += dx;
      crop.right += dx;
      crop.top += dy;
      crop.bottom += dy;
    } else {
      if (corner.endsWith('w')) crop.left = clamp(crop.left + dx, 0, crop.right - 0.18);
      else crop.right = clamp(crop.right + dx, crop.left + 0.18, 1);
      if (corner.startsWith('n')) crop.top = clamp(crop.top + dy, 0, crop.bottom - 0.18);
      else crop.bottom = clamp(crop.bottom + dy, crop.top + 0.18, 1);
    }
    positionBox();
  }

  box.addEventListener('pointerdown', event => {
    if (!event.isPrimary || $('read').disabled) return;
    drag = { corner: event.target.closest('button')?.dataset.corner ?? 'move', x: event.clientX, y: event.clientY };
    box.setPointerCapture(event.pointerId);
  });
  box.addEventListener('pointermove', event => {
    if (!drag || !event.isPrimary) return;
    const { width, height } = strip.getBoundingClientRect();
    adjust(drag.corner, (event.clientX - drag.x) / width, (event.clientY - drag.y) / height);
    drag.x = event.clientX;
    drag.y = event.clientY;
  });
  box.addEventListener('lostpointercapture', () => { drag = null; });
  box.addEventListener('keydown', event => {
    const corner = event.target.dataset.corner;
    if (!corner || !event.key.startsWith('Arrow') || $('read').disabled) return;
    event.preventDefault();
    const step = event.shiftKey ? 0.04 : 0.01;
    adjust(corner, event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0,
      event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0);
  });

  $('rotate').onclick = () => {
    if (!photo) return;
    const rotated = canvas(photo.height, photo.width);
    const context = rotated.getContext('2d');
    context.translate(rotated.width, 0);
    context.rotate(Math.PI / 2);
    context.drawImage(photo, 0, 0);
    photo = rotated;
    crop = { left: 1 - crop.bottom, top: crop.left, right: 1 - crop.top, bottom: crop.right };
    updatePreview();
  };
  $('reset-crop').onclick = () => { crop = fullCrop(); positionBox(); };
  $('read').onclick = async () => {
    if (!photo) return;
    const current = ++scanId;
    const active = () => dialog.open && current === scanId;
    buttons(false);
    showStatus('Starting the text reader…');
    try {
      const values = await readGrid(photo, { ...crop }, active, n => showStatus(`Reading numbers… ${n} of 24 checked.`));
      if (active() && values) {
        dialog.close();
        onRead(values);
      }
    } catch {
      if (active()) showStatus('Could not read this photo. Try adjusting the crop or enter the numbers manually.', true);
    } finally {
      if (active()) buttons(true);
    }
  };

  $('choose-photo').onclick = () => $('upload').click();
  $('take-photo').onclick = () => $('camera').click();
  for (const id of ['upload', 'camera']) {
    $(id).onchange = event => {
      const file = event.target.files[0];
      event.target.value = '';
      if (file) openFile(file);
    };
  }
  dialog.addEventListener('close', () => { scanId++; });
  return { discard, reopen() {
    if (!photo) return;
    showStatus('');
    buttons(true);
    dialog.showModal();
  } };
}
