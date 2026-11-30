/** Keep a full-screen 3D canvas and camera projection in sync with viewport changes. */
export function observeCanvasViewport({
  canvas,
  renderer,
  camera,
  windowRef = globalThis.window,
  ResizeObserverClass = globalThis.ResizeObserver,
  maxPixelRatio = 1.75
} = {}) {
  if (!canvas || !renderer?.setSize || !renderer?.setPixelRatio ||
      !camera || typeof camera.updateProjectionMatrix !== 'function' ||
      !windowRef?.addEventListener || !Number.isFinite(maxPixelRatio) || maxPixelRatio < 1) {
    throw new TypeError('canvas, renderer, camera, window and a valid pixel-ratio cap are required');
  }

  let disposed = false;
  let width = 0;
  let height = 0;
  let pixelRatio = 0;

  const resize = () => {
    if (disposed) return;
    const nextWidth = Math.max(0, Math.floor(canvas.clientWidth || windowRef.innerWidth || 0));
    const nextHeight = Math.max(0, Math.floor(canvas.clientHeight || windowRef.innerHeight || 0));
    if (!nextWidth || !nextHeight) return;

    const nextRatio = Math.min(
      Math.max(1, Number(windowRef.devicePixelRatio) || 1),
      maxPixelRatio
    );

    if (nextRatio !== pixelRatio) {
      renderer.setPixelRatio(nextRatio);
      pixelRatio = nextRatio;
    }
    if (nextWidth !== width || nextHeight !== height) {
      renderer.setSize(nextWidth, nextHeight, false);
      camera.aspect = nextWidth / nextHeight;
      camera.updateProjectionMatrix();
      width = nextWidth;
      height = nextHeight;
    }
  };

  const visualViewport = windowRef.visualViewport;
  windowRef.addEventListener('resize', resize, { passive: true });
  windowRef.addEventListener('orientationchange', resize, { passive: true });
  visualViewport?.addEventListener?.('resize', resize, { passive: true });
  const observer = typeof ResizeObserverClass === 'function'
    ? new ResizeObserverClass(resize)
    : null;
  observer?.observe(canvas);
  resize();

  return () => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    windowRef.removeEventListener('resize', resize);
    windowRef.removeEventListener('orientationchange', resize);
    visualViewport?.removeEventListener?.('resize', resize);
  };
}
