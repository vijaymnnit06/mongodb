const FILTER_EVENT = 'pk-filter-change';
const LOADED_EVENT = 'pk-assets-loaded';

const FILE_ICON = {
  pdf: '#e5484d',
  svg: '#f5a623',
  png: '#4a90d9',
  jpg: '#7b61ff',
  jpeg: '#7b61ff',
};

/**
 * Derives a preview/thumbnail URL from a Dynamic Media OpenAPI delivery URL.
 * Images get a web-optimized rendition; documents get a first-page preview rendition.
 */
function deriveThumbnail(assetUrl, type) {
  try {
    const url = new URL(assetUrl);
    // rendition path drops the "/original" segment: /original/as/name.ext -> /as/name.ext
    url.pathname = url.pathname.replace('/original/as/', '/as/');
    const isDoc = ['pdf', 'doc', 'docx', 'ppt', 'pptx'].includes(type);
    if (isDoc) {
      // request a raster preview of the first page
      url.pathname = url.pathname.replace(/\.[^./]+$/, '.png');
    }
    url.searchParams.set('width', '350');
    url.searchParams.set('preferwebp', 'true');
    return url.toString();
  } catch (e) {
    return '';
  }
}

/** Placeholder tile shown when a preview cannot be loaded (e.g. unresolved DM asset). */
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

function buildCard(asset) {
  const li = document.createElement('li');
  li.className = 'asset-card';
  li.dataset.category = asset.category;
  li.dataset.search = `${asset.title} ${asset.tags || ''} ${asset.category}`.toLowerCase();

  const thumbUrl = deriveThumbnail(asset.assetUrl, asset.type);
  const fallback = placeholder(asset.type);

  const download = document.createElement('a');
  download.className = 'asset-card-link';
  download.href = asset.assetUrl;
  download.setAttribute('download', '');
  download.setAttribute('aria-label', `Download ${asset.title}`);

  const thumb = document.createElement('div');
  thumb.className = 'asset-card-thumbnail';
  const img = document.createElement('img');
  img.loading = 'lazy';
  img.alt = asset.title;
  // show the file-type placeholder first, then upgrade to the real DM OpenAPI
  // rendition only once it has successfully loaded (unresolved URLs keep the placeholder)
  img.src = fallback;
  if (thumbUrl) {
    const real = new Image();
    real.addEventListener('load', () => { img.src = thumbUrl; }, { once: true });
    real.src = thumbUrl;
  }
  thumb.append(img);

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

function render(block, assets, state) {
  const { category, search } = state;
  const term = search.trim().toLowerCase();
  const terms = term ? term.split(/\s+/) : [];

  const matches = (asset) => {
    if (category && category !== 'All' && asset.category !== category) return false;
    if (!terms.length) return true;
    const haystack = `${asset.title} ${asset.tags || ''} ${asset.category}`.toLowerCase();
    if (state.match === 'all') return terms.every((t) => haystack.includes(t));
    if (state.match === 'exact') return haystack.includes(term);
    return terms.some((t) => haystack.includes(t)); // any
  };

  const visible = assets.filter(matches);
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
    const h2 = document.createElement('h2');
    h2.textContent = cat;
    const count = document.createElement('p');
    count.className = 'asset-grid-section-count';
    count.textContent = `${items.length} Asset${items.length === 1 ? '' : 's'}`;
    header.append(h2, count);

    const ul = document.createElement('ul');
    ul.className = 'asset-grid-list';
    items.forEach((asset) => ul.append(buildCard(asset)));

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
    assets = json.data || [];
  } catch (e) {
    block.innerHTML = '<p class="asset-grid-empty">Unable to load assets.</p>';
    return;
  }

  render(block, assets, state);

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
    render(block, assets, state);
  });
}
