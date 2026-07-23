const FILTER_EVENT = 'pk-filter-change';
const LOADED_EVENT = 'pk-assets-loaded';

function emit(state) {
  document.dispatchEvent(new CustomEvent(FILTER_EVENT, { detail: { ...state } }));
}

export default function decorate(block) {
  block.innerHTML = '';
  const state = { category: 'All', search: '', match: 'any' };

  // --- Section tabs ---
  const tabsNav = document.createElement('div');
  tabsNav.className = 'asset-filters-tabs';
  const label = document.createElement('span');
  label.className = 'asset-filters-tabs-label';
  label.textContent = 'Sections:';
  tabsNav.append(label);

  const tabList = document.createElement('ul');
  tabList.className = 'asset-filters-tab-list';
  tabsNav.append(tabList);

  const makeTab = (name) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = name;
    btn.dataset.category = name;
    if (name === state.category) btn.setAttribute('aria-pressed', 'true');
    btn.addEventListener('click', () => {
      state.category = name;
      tabList.querySelectorAll('button').forEach((b) => b.removeAttribute('aria-pressed'));
      btn.setAttribute('aria-pressed', 'true');
      emit(state);
    });
    li.append(btn);
    tabList.append(li);
  };

  makeTab('All');

  // --- Toolbar ---
  const toolbar = document.createElement('div');
  toolbar.className = 'asset-filters-toolbar';

  const searchWrap = document.createElement('div');
  searchWrap.className = 'asset-filters-search';

  const matchSelect = document.createElement('select');
  matchSelect.className = 'asset-filters-match';
  matchSelect.setAttribute('aria-label', 'Search term matching');
  [['any', 'Any of these terms'], ['all', 'All of these terms'], ['exact', 'Exact phrase']]
    .forEach(([value, text]) => {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = text;
      matchSelect.append(opt);
    });
  matchSelect.addEventListener('change', () => {
    state.match = matchSelect.value;
    emit(state);
  });

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'asset-filters-search-input';
  searchInput.placeholder = 'Search';
  searchInput.setAttribute('aria-label', 'Search assets');
  let debounce;
  searchInput.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.search = searchInput.value;
      emit(state);
    }, 200);
  });

  searchWrap.append(matchSelect, searchInput);

  const controls = document.createElement('div');
  controls.className = 'asset-filters-controls';

  const toggleWrap = document.createElement('label');
  toggleWrap.className = 'asset-filters-toggle';
  const toggle = document.createElement('input');
  toggle.type = 'checkbox';
  toggle.checked = true;
  toggle.setAttribute('role', 'switch');
  const toggleText = document.createElement('span');
  toggleText.textContent = 'Organize by section';
  toggleWrap.append(toggle, toggleText);
  toggle.addEventListener('change', () => {
    document.querySelector('.asset-grid')?.classList.toggle('flat', !toggle.checked);
  });

  controls.append(toggleWrap);
  toolbar.append(searchWrap, controls);

  block.append(tabsNav, toolbar);

  // Populate category tabs once the grid announces its data
  const populate = (detail) => {
    if (!detail?.categories) return;
    detail.categories.forEach(({ name }) => {
      if (![...tabList.querySelectorAll('button')].some((b) => b.dataset.category === name)) {
        makeTab(name);
      }
    });
  };

  if (window.pressKitData) populate(window.pressKitData);
  document.addEventListener(LOADED_EVENT, (e) => populate(e.detail));
}
