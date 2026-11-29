export async function trackWebGLDraws(page) {
  await page.addInitScript(() => {
    const counts = new WeakMap();
    const framebuffers = new WeakMap();
    window.presentedDraws = (canvas) => counts.get(canvas) || 0;

    for (const Context of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
      if (!Context) continue;
      const prototype = Context.prototype;
      if (Object.hasOwn(prototype, 'bindFramebuffer')) {
        const bindFramebuffer = prototype.bindFramebuffer;
        prototype.bindFramebuffer = function (target, buffer) {
          if (target === this.FRAMEBUFFER || target === this.DRAW_FRAMEBUFFER)
            framebuffers.set(this, buffer);
          return bindFramebuffer.call(this, target, buffer);
        };
      }
      for (const name of [
        'drawArrays',
        'drawElements',
        'drawArraysInstanced',
        'drawElementsInstanced',
      ]) {
        if (!Object.hasOwn(prototype, name)) continue;
        const draw = prototype[name];
        const countIndex = name.startsWith('drawArrays') ? 2 : 1;
        const instanced = name.endsWith('Instanced');
        prototype[name] = function (...args) {
          const result = draw.apply(this, args);
          if (
            args[countIndex] > 0 &&
            (!instanced || args.at(-1) > 0) &&
            !framebuffers.get(this) &&
            !this.isContextLost()
          )
            counts.set(this.canvas, (counts.get(this.canvas) || 0) + 1);
          return result;
        };
      }
    }
  });
}
