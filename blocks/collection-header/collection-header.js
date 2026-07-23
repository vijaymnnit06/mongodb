const LOADED_EVENT = 'pk-assets-loaded';

export default function decorate(block) {
  const rows = [...block.children];
  const title = rows[0]?.textContent.trim() || 'Press Kit';
  block.innerHTML = '';

  const wrapper = document.createElement('div');
  wrapper.className = 'collection-header-inner';

  const h1 = document.createElement('h1');
  h1.textContent = title;

  const meta = document.createElement('div');
  meta.className = 'collection-header-meta';

  const count = document.createElement('p');
  count.className = 'collection-header-count';
  const countNum = document.createElement('span');
  countNum.className = 'collection-header-count-num';
  const countLabel = document.createElement('span');
  countLabel.textContent = 'Assets';
  count.append(countNum, document.createTextNode(' '), countLabel);

  const share = document.createElement('button');
  share.type = 'button';
  share.className = 'collection-header-share';
  share.textContent = 'Share Collection';
  share.addEventListener('click', async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
      } else {
        await navigator.clipboard.writeText(url);
        share.textContent = 'Link Copied';
        setTimeout(() => { share.textContent = 'Share Collection'; }, 2000);
      }
    } catch (e) {
      // user cancelled or unsupported — no action
    }
  });

  meta.append(count, share);
  wrapper.append(h1, meta);
  block.append(wrapper);

  const setCount = (total) => { countNum.textContent = total; };
  if (window.pressKitData) setCount(window.pressKitData.total);
  document.addEventListener(LOADED_EVENT, (e) => setCount(e.detail.total));
}
