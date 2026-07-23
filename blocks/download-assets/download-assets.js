/* eslint-disable no-bitwise */
// Bitwise ops are intrinsic to CRC32 and the binary ZIP header layout below.

const SELECTION_EVENT = 'pk-selection-change';
const SELECT_ALL_EVENT = 'pk-select-all-visible';
const CLEAR_EVENT = 'pk-selection-clear';

/* ---------- Minimal, dependency-free ZIP (STORE / no compression) ---------- */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date) {
  const time = ((date.getHours() & 0x1f) << 11)
    | ((date.getMinutes() & 0x3f) << 5)
    | ((date.getSeconds() / 2) & 0x1f);
  const day = (((date.getFullYear() - 1980) & 0x7f) << 9)
    | (((date.getMonth() + 1) & 0xf) << 5)
    | (date.getDate() & 0x1f);
  return { time, day };
}

/**
 * Builds a ZIP archive (STORE method) from [{ name, bytes }] entries.
 * Returns a Blob. Uses UTF-8 filename flag so names with spaces survive.
 */
function buildZip(files) {
  const encoder = new TextEncoder();
  const chunks = [];
  const central = [];
  let offset = 0;
  const { time, day } = dosDateTime(new Date());

  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const data = file.bytes;
    const crc = crc32(data);
    const size = data.length;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); // local file header sig
    local.setUint16(4, 20, true); // version needed
    local.setUint16(6, 0x0800, true); // UTF-8 flag
    local.setUint16(8, 0, true); // method = store
    local.setUint16(10, time, true);
    local.setUint16(12, day, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, size, true); // compressed size
    local.setUint32(22, size, true); // uncompressed size
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true); // extra len

    chunks.push(new Uint8Array(local.buffer), nameBytes, data);

    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); // central dir sig
    cd.setUint16(4, 20, true); // version made by
    cd.setUint16(6, 20, true); // version needed
    cd.setUint16(8, 0x0800, true); // UTF-8 flag
    cd.setUint16(10, 0, true); // method
    cd.setUint16(12, time, true);
    cd.setUint16(14, day, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, size, true);
    cd.setUint32(24, size, true);
    cd.setUint16(28, nameBytes.length, true);
    cd.setUint16(30, 0, true); // extra len
    cd.setUint16(32, 0, true); // comment len
    cd.setUint16(34, 0, true); // disk number
    cd.setUint16(36, 0, true); // internal attrs
    cd.setUint32(38, 0, true); // external attrs
    cd.setUint32(42, offset, true); // local header offset

    central.push(new Uint8Array(cd.buffer), nameBytes);
    offset += 30 + nameBytes.length + size;
  });

  const centralStart = offset;
  let centralSize = 0;
  central.forEach((c) => { centralSize += c.length; });

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); // end of central dir sig
  end.setUint16(4, 0, true);
  end.setUint16(6, 0, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, centralStart, true);
  end.setUint16(20, 0, true);

  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

/* ---------- Fetch + filename helpers ---------- */

/** Ensures filenames are unique within the archive (a (1), a (2), ...). */
function uniqueName(name, used) {
  if (!used.has(name)) {
    used.set(name, 1);
    return name;
  }
  const n = used.get(name) + 1;
  used.set(name, n);
  const dot = name.lastIndexOf('.');
  if (dot > 0) return `${name.slice(0, dot)} (${n})${name.slice(dot)}`;
  return `${name} (${n})`;
}

async function fetchAsset(asset) {
  const resp = await fetch(asset.url, { mode: 'cors' });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const buf = await resp.arrayBuffer();
  return new Uint8Array(buf);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- Block ---------- */

export default function decorate(block) {
  block.innerHTML = '';
  block.classList.add('is-hidden');

  let current = [];

  const info = document.createElement('div');
  info.className = 'download-assets-info';
  const countEl = document.createElement('span');
  countEl.className = 'download-assets-count';

  const selectLabel = document.createElement('span');
  selectLabel.className = 'download-assets-select-label';
  selectLabel.textContent = 'Select:';
  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = 'download-assets-link';
  allBtn.textContent = 'All Visible';
  allBtn.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent(SELECT_ALL_EVENT));
  });
  const noneBtn = document.createElement('button');
  noneBtn.type = 'button';
  noneBtn.className = 'download-assets-link';
  noneBtn.textContent = 'None';
  noneBtn.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent(CLEAR_EVENT));
  });
  info.append(countEl, selectLabel, allBtn, noneBtn);

  const actions = document.createElement('div');
  actions.className = 'download-assets-actions';
  const status = document.createElement('span');
  status.className = 'download-assets-status';
  const downloadBtn = document.createElement('button');
  downloadBtn.type = 'button';
  downloadBtn.className = 'download-assets-download';
  downloadBtn.setAttribute('aria-label', 'Download selected assets');
  downloadBtn.innerHTML = '<span class="download-assets-icon" aria-hidden="true"></span><span>Download</span>';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'download-assets-close';
  closeBtn.setAttribute('aria-label', 'Clear selection');
  closeBtn.textContent = '×';
  closeBtn.addEventListener('click', () => {
    document.dispatchEvent(new CustomEvent(CLEAR_EVENT));
  });

  actions.append(status, downloadBtn, closeBtn);
  block.append(info, actions);

  const setBusy = (busy, msg = '') => {
    downloadBtn.disabled = busy;
    block.classList.toggle('is-busy', busy);
    status.textContent = msg;
  };

  downloadBtn.addEventListener('click', async () => {
    if (!current.length) return;
    setBusy(true, `Preparing ${current.length} asset${current.length === 1 ? '' : 's'}...`);
    try {
      const used = new Map();
      const results = await Promise.all(current.map(async (asset) => {
        const bytes = await fetchAsset(asset);
        return { name: uniqueName(asset.fileName || asset.title, used), bytes };
      }));
      // single asset: download the file directly; multiple: zip them
      if (results.length === 1) {
        triggerDownload(new Blob([results[0].bytes]), results[0].name);
      } else {
        const zip = buildZip(results);
        triggerDownload(zip, 'mongodb-press-kit.zip');
      }
      setBusy(false, '');
    } catch (e) {
      setBusy(false, 'Download failed. Please try again.');
    }
  });

  document.addEventListener(SELECTION_EVENT, (e) => {
    current = e.detail.assets || [];
    const n = current.length;
    countEl.textContent = `${n} selected`;
    block.classList.toggle('is-hidden', n === 0);
    if (n > 0) status.textContent = '';
  });
}
