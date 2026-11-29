/* SPDX-License-Identifier: MIT */
(() => {
  'use strict';
  const cleanups = new Set();
  function onDispose(callback) {
    cleanups.add(callback);
    return () => cleanups.delete(callback);
  }
  function watchWebGL(canvas, onAvailable) {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault();
        onAvailable(false);
      },
      options,
    );
    canvas.addEventListener('webglcontextrestored', () => onAvailable(true), options);
    onDispose(() => controller.abort());
  }
  addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    for (const callback of cleanups) callback();
    cleanups.clear();
  });
  function mountStage(element, width, height, onResize = () => {}, { reflow } = {}) {
    if (!element || width <= 0 || height <= 0) throw new Error('Invalid stage dimensions');
    const narrow = matchMedia('(max-width: 740px) and (orientation: portrait)');
    const shortTouch = matchMedia(
      '(pointer: coarse) and (max-height: 540px) and (orientation: landscape)',
    );
    const naturalLayout = reflow && matchMedia(reflow);
    const root = document.documentElement;
    const viewport = document.createElement('div');
    const extent = document.createElement('div');
    viewport.className = 'scene-viewport';
    extent.className = 'scene-extent';
    element.before(viewport);
    viewport.append(extent);
    extent.append(element);

    const toolbar = document.createElement('nav');
    toolbar.className = 'scene-view-controls';
    toolbar.setAttribute('aria-label', '大屏视图');
    toolbar.innerHTML = `
      <div><a href="home.html">返回展厅</a><button type="button" class="scene-view-toggle"></button></div>
      <div class="scene-pan-controls">
        <button type="button" data-pan-x="-1" aria-label="向左查看">←</button>
        <button type="button" data-pan-x="1" aria-label="向右查看">→</button>
        <button type="button" data-pan-y="-1" aria-label="向上查看">↑</button>
        <button type="button" data-pan-y="1" aria-label="向下查看">↓</button>
      </div>`;
    document.body.prepend(toolbar);
    const toggle = toolbar.querySelector('.scene-view-toggle');
    const pan = toolbar.querySelector('.scene-pan-controls');
    const verticalButtons = pan.querySelectorAll('[data-pan-y]');
    let expanded = true;
    let wasNarrow = false;
    const fit = () => {
      const fluid = naturalLayout?.matches;
      const compact = !fluid && (narrow.matches || shortTouch.matches);
      toolbar.hidden = !compact;
      viewport.classList.toggle('scene-viewport-compact', compact);
      viewport.tabIndex = compact && expanded ? 0 : -1;
      if (fluid) {
        Object.assign(element.style, {
          position: '',
          left: '',
          top: '',
          transformOrigin: '',
          transform: '',
        });
        wasNarrow = false;
        onResize(1);
        return;
      }
      if (compact) {
        toggle.textContent = expanded ? '查看总览' : '放大操作';
        pan.hidden = !expanded;
        viewport.style.top = `${toolbar.offsetHeight}px`;
      }
      const viewWidth = compact ? viewport.clientWidth : root.clientWidth;
      const viewHeight = compact ? viewport.clientHeight : root.clientHeight;
      const overview = Math.min(viewWidth / width, viewHeight / height);
      const scale =
        compact && expanded ? Math.max(shortTouch.matches ? 0.72 : 0.62, overview) : overview;
      Object.assign(element.style, {
        position: 'absolute',
        left: compact ? '0' : '50%',
        top: compact ? '0' : '50%',
        transformOrigin: compact ? 'top left' : 'center',
        transform: compact ? `scale(${scale})` : `translate(-50%, -50%) scale(${scale})`,
      });
      if (compact) {
        extent.style.width = `${width * scale}px`;
        extent.style.height = `${height * scale}px`;
        for (const button of verticalButtons) button.hidden = height * scale <= viewHeight + 1;
        if (expanded && !wasNarrow) viewport.scrollLeft = (viewport.scrollWidth - viewWidth) / 2;
      }
      wasNarrow = compact;
      onResize(scale);
    };
    toggle.onclick = () => {
      expanded = !expanded;
      wasNarrow = false;
      viewport.scrollTo(0, 0);
      fit();
    };
    pan.onclick = (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      viewport.scrollBy(
        Number(button.dataset.panX || 0) * viewport.clientWidth * 0.85,
        Number(button.dataset.panY || 0) * viewport.clientHeight * 0.75,
      );
    };
    addEventListener('resize', fit, { passive: true });
    fit();
    const dispose = () => removeEventListener('resize', fit);
    onDispose(dispose);
    return { fit, dispose };
  }
  window.VizLabRuntime = Object.freeze({ mountStage, onDispose, watchWebGL });
})();
