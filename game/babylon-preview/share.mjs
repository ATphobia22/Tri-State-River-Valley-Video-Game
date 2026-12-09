/**
 * Social / share features (Row 32): Web Share API with fallbacks.
 *
 * Pure-ish: no Babylon imports — the caller passes a canvas and calls
 * captureScreenshot() immediately after a render (never with
 * preserveDrawingBuffer, which costs performance). navigator.share with
 * a canShare({files}) check first; on desktop where file sharing is
 * unavailable, fall back to downloading the image, then to copying the
 * link. The API deliberately does not report which app was chosen.
 * Share moments, not just the game: festival completion, a minigame
 * result, an Orbit photo with the HUD hidden.
 */
export const SHARE_BASE_TEXT = 'I helped Mount Vernon get ready for the Harvest Fair!';

export function shareSupport({navigatorObject = globalThis.navigator} = {}) {
  const nav = navigatorObject || {};
  const canShare = typeof nav.share === 'function';
  const canShareFiles = canShare && typeof nav.canShare === 'function';
  const canClipboard = !!(nav.clipboard && typeof nav.clipboard.writeText === 'function');
  return Object.freeze({canShare, canShareFiles, canClipboard});
}

/**
 * Capture the canvas to a PNG blob. Must be called synchronously right
 * after a render (scene.render() then toBlob in the same task), or the
 * drawing buffer is already cleared. Returns null when capture fails.
 */
export function captureCanvasBlob(canvas, {type = 'image/png'} = {}) {
  if (!canvas || typeof canvas.toBlob !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob || null), type);
    } catch {
      resolve(null);
    }
  });
}

export async function shareMoment({
  canvas = null, title = 'Mount Vernon — Tri-State River Valley',
  text = SHARE_BASE_TEXT, url = null, fileName = 'mount-vernon.png',
  navigatorObject = globalThis.navigator, downloadFallback = null,
} = {}) {
  const nav = navigatorObject || {};
  const support = shareSupport({navigatorObject: nav});
  const shareUrl = url || (typeof location !== 'undefined' ? location.href : 'https://atphobia22.github.io/Tri-State-River-Valley-Video-Game/');
  let file = null;
  if (canvas) {
    const blob = await captureCanvasBlob(canvas);
    if (blob && typeof File === 'function') {
      file = new File([blob], fileName, {type: blob.type || 'image/png'});
    }
  }
  if (support.canShare) {
    const payload = {title, text, url: shareUrl};
    if (file && support.canShareFiles) {
      try {
        if (nav.canShare({files: [file]})) payload.files = [file];
      } catch { /* canShare threw: share without the file */ }
    }
    try {
      await nav.share(payload);
      return Object.freeze({result: 'shared', withFile: !!payload.files});
    } catch (error) {
      // User cancelled the sheet — not an error.
      if (error && (error.name === 'AbortError' || /abort|cancel/i.test(String(error.message || '')))) {
        return Object.freeze({result: 'cancelled'});
      }
      // Fall through to download/clipboard.
    }
  }
  if (file && typeof downloadFallback === 'function') {
    try {
      downloadFallback(file);
      return Object.freeze({result: 'downloaded', withFile: true});
    } catch { /* fall through to clipboard */ }
  }
  if (support.canClipboard) {
    try {
      await nav.clipboard.writeText(text + ' ' + shareUrl);
      return Object.freeze({result: 'link-copied'});
    } catch { /* fall through */ }
  }
  return Object.freeze({result: 'unavailable'});
}

/** Download a File/Blob via a temporary object URL (fallback path). */
export function downloadFile(file, {documentObject = globalThis.document} = {}) {
  if (!file || !documentObject) return false;
  const url = URL.createObjectURL(file);
  const a = documentObject.createElement('a');
  a.href = url;
  a.download = file.name || 'mount-vernon.png';
  documentObject.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
