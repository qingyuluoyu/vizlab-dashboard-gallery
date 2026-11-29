import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildWorld } from './world.js';
import { poseCamera } from './sequence.js';

const full = 0,
  balanced = 1,
  performanceMode = 2;
const frameBudgets = [64, 110, 450];

async function readModel(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('模型响应 ' + response.status);
  const bytes = await response.arrayBuffer();
  // Hosting may already have decoded a gzip Content-Encoding response.
  if (new Uint8Array(bytes)[0] !== 0x1f) return bytes;
  return new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer();
}

export async function createRenderer(container, assets, signal, invalidate, forceFull) {
  const renderer = new T.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
    stencil: false,
  });
  const gl = renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const description = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  const software = /swiftshader|llvmpipe|softpipe|software|basic render driver/i.test(description);
  if (!forceFull && software) {
    renderer.dispose();
    renderer.forceContextLoss();
    return null;
  }
  let quality = software
    ? performanceMode
    : matchMedia('(pointer: coarse)').matches
      ? balanced
      : full;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.setClearColor(0x10232e);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label', '实时三维站台与列车');
  container.append(canvas);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let world, composer, observer, orbit, sky;
  function disposeComposer() {
    for (const pass of composer?.passes ?? []) pass.dispose();
    composer?.dispose();
    composer = null;
  }
  function dispose() {
    observer?.disconnect();
    orbit?.dispose();
    disposeComposer();
    world?.dispose();
    if (!world) sky?.dispose();
    renderer.dispose();
    canvas.remove();
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
  }
  try {
    const [gltf, environment] = await Promise.all([
      readModel(assets.model, signal).then((data) => loader.parseAsync(data, '')),
      new T.TextureLoader().loadAsync(assets.sky),
    ]);
    sky = environment;
    signal.throwIfAborted();
    world = buildWorld(renderer, gltf, sky, quality === balanced, quality === performanceMode);
    const camera = new T.PerspectiveCamera(42, 1, 0.38, 390);
    const look = new T.Vector3();
    orbit = new OrbitControls(camera, canvas);
    orbit.enabled = false;
    orbit.enableDamping = false;
    orbit.minDistance = 2.2;
    orbit.maxDistance = 145;
    orbit.maxPolarAngle = Math.PI * 0.493;
    orbit.addEventListener('change', invalidate);
    if (quality !== performanceMode) {
      const target = new T.WebGLRenderTarget(1, 1, {
        type: T.HalfFloatType,
        samples: quality === full ? Math.min(2, renderer.capabilities.maxSamples) : 0,
      });
      composer = new EffectComposer(renderer, target);
      composer.addPass(new RenderPass(world.scene, camera));
      composer.addPass(new UnrealBloomPass(new T.Vector2(640, 360), 0.32, 0.3, 1.15));
      composer.addPass(new OutputPass());
    }
    const pixelLimits = [window.self === window.top ? 1650000 : 800000, 420000, 192000];
    let forceReflect = true,
      lastShot,
      lastShadow = -Infinity,
      previousTime,
      viewportWidth,
      viewportHeight,
      viewportRatio;
    function resize() {
      const w = Math.max(1, container.clientWidth),
        h = Math.max(1, container.clientHeight);
      const ratio = Math.min(devicePixelRatio || 1, 1.4, Math.sqrt(pixelLimits[quality] / (w * h)));
      if (w === viewportWidth && h === viewportHeight && ratio === viewportRatio) return;
      viewportWidth = w;
      viewportHeight = h;
      viewportRatio = ratio;
      renderer.setDrawingBufferSize(w, h, ratio);
      composer?.setSize(renderer.domElement.width, renderer.domElement.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      forceReflect = true;
      invalidate();
    }
    observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    let slowFrames = 0,
      slowTime = 0;
    function adapt(frameInterval) {
      if (frameInterval < frameBudgets[quality]) {
        slowFrames = 0;
        slowTime = 0;
        return true;
      }
      slowFrames++;
      slowTime += frameInterval;
      if (quality === performanceMode) return slowFrames < 5 || slowTime < 3000;
      if (slowFrames < 2 || (slowTime < 800 && (slowFrames < 5 || slowTime < 450))) return true;
      quality++;
      slowFrames = 0;
      slowTime = 0;
      if (quality === balanced) {
        for (const buffer of [composer.renderTarget1, composer.renderTarget2]) {
          buffer.samples = 0;
          buffer.dispose();
        }
        world.reduceEffects();
      } else {
        disposeComposer();
        world.usePerformanceMode();
      }
      forceReflect = true;
      resize();
      return true;
    }
    function draw(time, stamp, frameInterval = 0) {
      if (!adapt(frameInterval)) return false;
      const timeChanged = time !== previousTime;
      const seek =
        previousTime === undefined || time < previousTime || (timeChanged && !frameInterval);
      if (timeChanged) world.update(time);
      let shotChanged = false;
      if (!orbit.enabled) {
        const shot = poseCamera(camera, time, look);
        shotChanged = lastShot !== shot;
        lastShot = shot;
      }
      if (composer) {
        const refresh = forceReflect || seek || shotChanged;
        if (refresh || (timeChanged && (quality === full || stamp - lastShadow >= 90))) {
          renderer.shadowMap.needsUpdate = true;
          lastShadow = stamp;
        }
        world.reflection(camera, stamp, refresh);
        composer.render();
      } else {
        renderer.render(world.scene, camera);
      }
      forceReflect = false;
      previousTime = time;
      return true;
    }
    function setFree(enabled) {
      if (enabled) orbit.target.copy(look);
      orbit.enabled = enabled;
      if (enabled) orbit.update();
      canvas.style.cursor = enabled ? 'grab' : '';
      forceReflect = true;
      invalidate();
    }
    return { draw, setFree, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
