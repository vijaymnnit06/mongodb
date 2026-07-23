const FILTER_EVENT = 'pk-filter-change';
const LOADED_EVENT = 'pk-assets-loaded';
const SELECTION_EVENT = 'pk-selection-change';

const FILE_ICON = {
  pdf: '#e5484d',
  svg: '#f5a623',
  png: '#4a90d9',
  jpg: '#7b61ff',
  jpeg: '#7b61ff',
  avif: '#4a90d9',
};

const DOC_TYPES = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'];

/**
 * Normalizes a spreadsheet row (columns `URL` + `Category`) into an asset.
 * Title and file type are derived from the Dynamic Media OpenAPI URL — the true
 * original name/extension come from the `assetName` query param when present
 * (rendition URLs), otherwise from the last path segment.
 */
function parseAsset(row) {
  const url = (row.URL || row.url || '').trim();
  const category = (row.Category || row.category || 'Uncategorized').trim();
  let name = '';
  try {
    const u = new URL(url);
    name = u.searchParams.get('assetName') || decodeURIComponent(u.pathname.split('/').pop() || '');
  } catch (e) {
    name = url.split('/').pop() || '';
  }
  const dot = name.lastIndexOf('.');
  const title = dot > 0 ? name.slice(0, dot) : name;
  const type = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  return {
    url, category, title, type, fileName: name,
  };
}

/**
 * Derives a thumbnail rendition URL from a Dynamic Media OpenAPI delivery URL.
 * SVGs render directly; documents get a raster first-page rendition; other
 * images get a width-constrained rendition off the delivery endpoint.
 */
function deriveThumbnail(asset) {
  const { url, type } = asset;
  try {
    const u = new URL(url);
    if (type === 'svg') return url;
    if (DOC_TYPES.includes(type)) {
      u.pathname = u.pathname.replace('/original/as/', '/as/').replace(/\.[^./]+$/i, '.png');
      u.searchParams.delete('assetName');
      u.searchParams.set('width', '400');
      u.searchParams.set('quality', '80');
      return u.toString();
    }
    u.searchParams.set('width', '400');
    return u.toString();
  } catch (e) {
    return url;
  }
}

/** File-type placeholder tile shown while/if a rendition cannot be loaded. */
function placeholder(type) {
  const color = FILE_ICON[type] || '#4a4a4a';
  const label = (type || 'file').toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100" role="img" aria-hidden="true">
    <rect width="120" height="100" fill="#f3f3f3"/>
    <rect x="42" y="24" width="36" height="46" rx="3" fill="#fff" stroke="${color}" stroke-width="2"/>
    <text x="60" y="82" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="${color}">${label}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function buildCard(asset, ctx) {
  const li = document.createElement('li');
  li.className = 'asset-card';
  li.dataset.category = asset.category;
  const selected = ctx.selected.has(asset.url);
  if (selected) li.classList.add('is-selected');

  const thumbUrl = deriveThumbnail(asset);
  const fallback = placeholder(asset.type);

  const download = document.createElement('a');
  download.className = 'asset-card-link';
  download.href = asset.url;
  download.setAttribute('download', asset.fileName || '');
  download.setAttribute('aria-label', `Download ${asset.title}`);

  const thumb = document.createElement('div');
  thumb.className = 'asset-card-thumbnail';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'asset-card-select';
  checkbox.checked = selected;
  checkbox.setAttribute('aria-label', `Select ${asset.title}`);
  checkbox.addEventListener('click', (e) => e.stopPropagation());
  checkbox.addEventListener('change', () => {
    ctx.toggle(asset, checkbox.checked);
    li.classList.toggle('is-selected', checkbox.checked);
  });

  const picture = document.createElement('picture');
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.alt = asset.title;
  img.src = thumbUrl || fallback;
  img.addEventListener('error', () => {
    if (img.src !== fallback) {
      img.removeAttribute('srcset');
      img.src = fallback;
    }
  }, { once: true });
  picture.append(img);
  thumb.append(checkbox, picture);

  const footer = document.createElement('div');
  footer.className = 'asset-card-footer';
  const name = document.createElement('span');
  name.className = 'asset-card-name';
  name.textContent = asset.title;
  const badge = document.createElement('span');
  badge.className = 'asset-card-badge';
  badge.dataset.type = asset.type;
  badge.textContent = asset.type;
  footer.append(name, badge);

  download.append(thumb, footer);
  li.append(download);
  return li;
}

function groupByCategory(assets) {
  const groups = new Map();
  assets.forEach((asset) => {
    if (!groups.has(asset.category)) groups.set(asset.category, []);
    groups.get(asset.category).push(asset);
  });
  return groups;
}

function buildMatcher(state) {
  const term = state.search.trim().toLowerCase();
  const terms = term ? term.split(/\s+/) : [];
  return (asset) => {
    if (state.category && state.category !== 'All' && asset.category !== state.category) return false;
    if (!terms.length) return true;
    const haystack = `${asset.title} ${asset.category}`.toLowerCase();
    if (state.match === 'all') return terms.every((t) => haystack.includes(t));
    if (state.match === 'exact') return haystack.includes(term);
    return terms.some((t) => haystack.includes(t)); // any
  };
}

function render(block, assets, state, ctx) {
  const visible = assets.filter(buildMatcher(state));
  block.innerHTML = '';

  if (!visible.length) {
    const empty = document.createElement('p');
    empty.className = 'asset-grid-empty';
    empty.textContent = 'No assets match your search.';
    block.append(empty);
    return;
  }

  const groups = groupByCategory(visible);
  groups.forEach((items, cat) => {
    const section = document.createElement('section');
    section.className = 'asset-grid-section';

    const header = document.createElement('div');
    header.className = 'asset-grid-section-header';

    const catSelect = document.createElement('input');
    catSelect.type = 'checkbox';
    catSelect.className = 'asset-grid-section-select';
    catSelect.setAttribute('aria-label', `Select all in ${cat}`);
    const selectedCount = items.filter((a) => ctx.selected.has(a.url)).length;
    catSelect.checked = selectedCount === items.length;
    catSelect.indeterminate = selectedCount > 0 && selectedCount < items.length;
    catSelect.addEventListener('change', () => {
      items.forEach((a) => ctx.toggle(a, catSelect.checked, true));
      ctx.flush();
      render(block, assets, state, ctx);
    });

    const h2 = document.createElement('h2');
    h2.textContent = cat;
    const count = document.createElement('p');
    count.className = 'asset-grid-section-count';
    count.textContent = `${items.length} Asset${items.length === 1 ? '' : 's'}`;
    header.append(catSelect, h2, count);

    const ul = document.createElement('ul');
    ul.className = 'asset-grid-list';
    items.forEach((asset) => ul.append(buildCard(asset, ctx)));

    section.append(header, ul);
    block.append(section);
  });
}

export default async function decorate(block) {
  const sheetPath = block.textContent.trim() || block.querySelector('a')?.getAttribute('href') || '/press-kit-assets.json';
  block.innerHTML = '';

  const state = { category: 'All', search: '', match: 'any' };
  let assets = [];

  try {
    const resp = await fetch(sheetPath);
    const json = await resp.json();
    // DA/EDS sheets serve either a single sheet ({ data: [...] }) or a
    // multi-sheet workbook ({ ':names': ['assets'], assets: { data: [...] } }).
    let rows = [];
    if (Array.isArray(json.data)) {
      rows = json.data;
    } else if (Array.isArray(json[':names'])) {
      const name = json[':names'].includes('assets') ? 'assets' : json[':names'][0];
      rows = json[name]?.data || [];
    }
    assets = rows.map(parseAsset).filter((a) => a.url);
  } catch (e) {
    block.innerHTML = '<p class="asset-grid-empty">Unable to load assets.</p>';
    return;
  }

  // Shared selection state; keyed by asset url. Selection survives re-render.
  const selected = new Map();
  const announceSelection = () => {
    document.dispatchEvent(new CustomEvent(SELECTION_EVENT, {
      detail: { assets: [...selected.values()] },
    }));
  };
  const ctx = {
    selected,
    toggle(asset, on, defer = false) {
      if (on) selected.set(asset.url, asset);
      else selected.delete(asset.url);
      if (!defer) announceSelection();
    },
    flush: announceSelection,
  };
  window.pressKitSelection = ctx;

  render(block, assets, state, ctx);

  // announce categories + counts so filters and header can populate
  const categories = [...groupByCategory(assets)].map(([name, items]) => ({
    name,
    count: items.length,
  }));
  const payload = { total: assets.length, categories };
  window.pressKitData = payload;
  document.dispatchEvent(new CustomEvent(LOADED_EVENT, { detail: payload }));

  document.addEventListener(FILTER_EVENT, (e) => {
    Object.assign(state, e.detail);
    render(block, assets, state, ctx);
  });

  // let the download bar request a full clear of selection
  document.addEventListener('pk-selection-clear', () => {
    selected.clear();
    announceSelection();
    render(block, assets, state, ctx);
  });

  // select all currently-visible (filtered) assets
  document.addEventListener('pk-select-all-visible', () => {
    assets.filter(buildMatcher(state)).forEach((a) => selected.set(a.url, a));
    announceSelection();
    render(block, assets, state, ctx);
  });
}
