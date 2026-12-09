/**
 * Honest loading screen (Row 35): shows WHAT is loading (terrain ->
 * buildings -> roads -> hero -> ready) as a determinate progress bar
 * from the asset loaders, plus a "Play with low detail" button that
 * skips high-res tiles and starts immediately. The screen is plain
 * DOM in babylon-preview.html (#loading-screen); this module only
 * drives it, so it is testable without Babylon.
 */
export const LOAD_STEPS = Object.freeze([
  'engine', 'terrain', 'buildings', 'roads', 'hero', 'ready',
]);

export function createLoadingScreen({
  root = null, bar = null, label = null, lowDetailButton = null,
  onLowDetail = null,
} = {}) {
  const steps = new Map(LOAD_STEPS.map((s) => [s, false]));
  let done = 0;
  let lowDetail = false;
  let hidden = false;
  function render() {
    const total = LOAD_STEPS.length;
    const pct = Math.round((done / total) * 100);
    if (bar) {
      bar.style.width = pct + '%';
      bar.setAttribute('aria-valuenow', String(pct));
    }
    if (root) root.setAttribute('data-progress', String(pct));
  }
  function mark(step, text = null) {
    if (!steps.has(step)) return;
    // Re-marking a step with new text updates the label (progress
    // callers report counts per asset on the same step); only the
    // first mark advances the bar. The old early-return froze the
    // label at the first mark of a step, hiding later progress.
    if (label && text) label.textContent = text;
    if (steps.get(step)) return;
    steps.set(step, true);
    done++;
    render();
  }
  function fail(step, message) {
    if (label) label.textContent = 'Could not load ' + step + ' — ' + message + '. You can still play with low detail.';
    render();
  }
  function hide() {
    hidden = true;
    if (root) root.style.display = 'none';
  }
  function show() {
    hidden = false;
    if (root) root.style.display = '';
  }
  if (lowDetailButton) {
    lowDetailButton.addEventListener('click', () => {
      lowDetail = true;
      if (typeof onLowDetail === 'function') onLowDetail();
      if (label) label.textContent = 'Low detail — starting with the town overview…';
    });
  }
  render();
  return Object.freeze({
    mark, fail, hide, show,
    get progress() { return Math.round((done / LOAD_STEPS.length) * 100); },
    get lowDetail() { return lowDetail; },
    get hidden() { return hidden; },
  });
}
