// A previous release can request a retired module while the worker changes.
// Recover only an empty app shell, at most once for this entry in this tab.
const entry = document.querySelector('script[type="module"][src^="/assets/index-"]');
const root = document.getElementById('root');
if (entry && root && !root.hasChildNodes()) {
  // A privacy mode may disable storage. Keep a manual way out in that case
  // and when a partially published release is still missing its new entry.
  const retry = document.createElement('button');
  retry.textContent = 'Reload tabitomo';
  retry.addEventListener('click', () => window.location.reload());
  root.append(retry);
  try {
    const key = 'tabitomo_recovered_entry';
    if (sessionStorage.getItem(key) !== entry.src) {
      sessionStorage.setItem(key, entry.src);
      window.location.reload();
    }
  } catch {
    // Without tab storage an automatic retry could loop.
  }
}
