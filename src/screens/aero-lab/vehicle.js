/* SPDX-License-Identifier: MIT */
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { gsap } from 'gsap';
import { applyFinish } from './finish.js';
import { carProfile, flowField } from './airflow.js';
import { makeStudio } from './studio.js';
import { lightingRig, paintGrain } from './lighting.js';
import { rollingWheels } from './wheels.js';
import { DriveSimulation } from './driving.js';
import { createRoadScene } from './road-scene.js';
import { lineReflections, reflectLines } from './line-reflections.js';

const directions = { hero: [0.76, 0.24, 0.64], side: [1, 0.15, 0.015], top: [0.015, 1, 0.018] };
const studioLoadLimit = 40000;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const wrap = (a) => T.MathUtils.euclideanModulo(a + Math.PI, 2 * Math.PI) - Math.PI;

function release(root, extra = []) {
  const geometries = new Set(),
    materials = new Set(extra),
    textures = new Set();
  root.traverse((obj) => {
    if (obj.isInstancedMesh) obj.dispose();
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of list) materials.add(m);
    }
  });
  for (const mat of materials) {
    for (const v of Object.values(mat)) if (v?.isTexture) textures.add(v);
    mat.dispose();
  }
  for (const g of geometries) g.dispose();
  for (const t of textures) {
    t.dispose();
    t.source?.data?.close?.();
  }
}

function collectVehicle(gltf, filename, livery, grain, reflections) {
  const group = new T.Group();
  group.add(gltf.scene);
  const sourceMaterials = new Set(),
    meshes = [],
    painted = [];
  group.traverse((obj) => {
    if (obj.isMesh) {
      meshes.push(obj);
      sourceMaterials.add(obj.material);
    }
  });
  if (!meshes.length) throw new Error('GLB 中没有三角网格');
  const bounds = new T.Box3().setFromObject(group, true),
    size = bounds.getSize(new T.Vector3());
  if (!Number.isFinite(size.length()) || Math.max(size.x, size.z) < 0.00001)
    throw new Error('模型尺寸无效');
  if (size.x > size.z) group.rotation.y = Math.PI / 2;
  bounds.setFromObject(group, true);
  const center = bounds.getCenter(new T.Vector3());
  const nose = meshes.find((m) => /headlights?|frontbumper/i.test(m.name + ' ' + m.material.name));
  if (nose && new T.Box3().setFromObject(nose).getCenter(new T.Vector3()).z < center.z)
    group.rotation.y += Math.PI;
  group.scale.setScalar(5 / Math.max(size.x, size.z));
  // Rotated wheel bounding boxes extend below the tread. Use actual vertices
  // for ground contact and for the reflection plane.
  bounds.setFromObject(group, true);
  bounds.getCenter(center);
  group.position.set(-center.x, 0.006 - bounds.min.y, -center.z);
  group.updateMatrixWorld(true);
  const wheels = [];
  for (const m of meshes) {
    const mat = m.material,
      name = mat.name || '';
    const glass = /^(Glass$)|_mm_windows_/i.test(name);
    m.castShadow = !glass;
    m.receiveShadow = !glass;
    if (glass) {
      mat.transmission = 0;
      mat.transparent = true;
      mat.opacity = 0.62;
      mat.roughness = 0.09;
      mat.metalness = 0.2;
      mat.depthWrite = false;
      mat.color.set('#24333b');
      mat.envMapIntensity = 0.83;
      if (mat.isMeshStandardMaterial)
        mat.onBeforeCompile = (shader) => reflectLines(shader, reflections, true);
    }
    if (/^Interior 3 Carmine$/i.test(name)) mat.color.set('#74372a');
    if (/^Paint 2\b/.test(name)) {
      mat.color.set('#222b2f');
      mat.roughness = 0.32;
      mat.metalness = 0.55;
      mat.normalScale?.multiplyScalar(0.18);
    }
    if (/tire|tyre/i.test(name)) {
      mat.metalness = 0.04;
      mat.roughness = 0.8;
    }
    if (name === 'Aventador wheel atlas') {
      mat.roughness = 0.7;
      mat.metalness = 0.56;
      mat.clearcoat = 0.09;
    }
    if (/tiretread|_mm_tyre_/i.test(name)) {
      const tire = new T.Box3().setFromObject(m, true),
        p = tire.getCenter(new T.Vector3());
      if (tire.max.z - tire.min.z < 1.4 && !wheels.some((w) => w.distanceTo(p) < 0.16))
        wheels.push(p);
    }
    if (/^Headlight$/i.test(name)) {
      mat.emissive.set('#dbf6ff');
      mat.emissiveIntensity = 2.2;
    }
    if (
      /^Aventador body paint atlas$|^Paint 1\b|(?:HOOD|BODY|MIRROR_(?:LEFT|RIGHT)|WING_REAR|FRONTBUMPER|REARBUMPER|DOOR_(?:RIGHT|LEFT)|BOOT)_mm_ext_/i.test(
        name,
      )
    ) {
      painted.push(m);
    }
  }
  if (!painted.length) {
    for (const m of meshes)
      if (/paint|body|coat/i.test(m.material.name + ' ' + m.name) && !m.material.transparent)
        painted.push(m);
  }
  const extras = gltf.parser.json.asset.extras || {};
  const known = /centenario/i.test((extras.title || '') + ' ' + filename);
  const official = extras.source?.endsWith('888e37a3641d4f7b94bc1a39396e2441');
  const profile = carProfile(meshes, bounds.max.y - bounds.min.y, group.scale.x);
  const roll = rollingWheels(group, meshes, wheels);
  return {
    group,
    sourceMaterials,
    wheels,
    finish: applyFinish(painted, livery, bounds.max.y - bounds.min.y, grain, reflections),
    roll,
    count: painted.length,
    field: flowField(profile.sample),
    section: profile.section,
    model: known
      ? { name: 'CENTENARIO', make: '兰博基尼 · 2017 年', privateCar: true }
      : official
        ? { name: 'AVENTADOR', make: '兰博基尼' }
        : { name: filename.replace(/\.glb$/i, ''), make: '本地导入模型', custom: true },
  };
}

export class VehicleStudio {
  constructor(host, events) {
    this.host = host;
    this.events = events;
    this.canvas = host.querySelector('canvas');
    this.renderer = new T.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      stencil: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.VSMShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.info.autoReset = false;
    this.reflections = lineReflections(this.renderer);
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(29, 1, 0.08, 265);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.115;
    this.controls.minPolarAngle = 0.02;
    this.controls.maxPolarAngle = Math.PI * 0.481;
    this.controls.target.set(0, 0.35, 0);
    this.studio = makeStudio(this.scene, this.renderer);
    this.studio.light(false);
    this.drive = new DriveSimulation();
    this.dark = false;
    this.grain = paintGrain();
    this.cameraStart = new T.Spherical();
    this.chaseOrbit = new T.Spherical();
    this.chaseEye = new T.Vector3();
    this.chaseTarget = new T.Vector3();
    this.startTarget = new T.Vector3();
    this.paint = [2, 0, 1];
    this.yaw = 0;
    this.speed = 160;
    this.actual = 0;
    this.running = false;
    this.hasRun = false;
    this.revision = 0;
    this.frame = 0;
    this.disposed = false;
    this.disposables = new AbortController();
    const signal = this.disposables.signal;
    this.controls.addEventListener('change', () => this.request());
    this.controls.addEventListener('start', () => {
      this.takeCamera();
    });
    this.canvas.addEventListener('keydown', (e) => this.keys(e), { signal });
    this.canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault();
        this.events.failure('图形设备连接中断');
      },
      { signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        this.last = 0;
        this.request();
      },
      { signal },
    );
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
    this.preset('hero', true);
  }
  async init() {
    const manager = new T.LoadingManager();
    const signal = this.disposables.signal;
    const abort = () => manager.abort();
    const pending = new Map();
    let complete = false;
    let timer;
    const receive = (promise, dispose) =>
      promise.then((asset) => {
        if (complete || this.disposed) dispose(asset);
        else pending.set(asset, () => dispose(asset));
        return asset;
      });
    const id = ++this.revision;
    signal.addEventListener('abort', abort, { once: true });
    try {
      const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
      const [env, livery, gltf] = await Promise.race([
        Promise.all([
          receive(new HDRLoader(manager).loadAsync(this.host.dataset.studio), (asset) =>
            asset.dispose(),
          ),
          receive(new T.TextureLoader(manager).loadAsync(this.host.dataset.livery), (asset) =>
            asset.dispose(),
          ),
          receive(loader.loadAsync(this.host.dataset.model), (asset) => release(asset.scene)),
        ]),
        new Promise((_, reject) => {
          timer = setTimeout(
            () => reject(new DOMException('三维影棚资源加载超时', 'TimeoutError')),
            studioLoadLimit,
          );
        }),
      ]);
      if (this.disposed) return;
      this.env = env;
      pending.delete(env);
      env.mapping = T.EquirectangularReflectionMapping;
      this.lighting = lightingRig(this.renderer, env);
      this.scene.environment = this.lighting.get('studio');
      this.scene.environmentRotation.y = 0.32;
      this.livery = livery;
      pending.delete(livery);
      livery.colorSpace = T.SRGBColorSpace;
      livery.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      pending.delete(gltf);
      this.mountVehicle(gltf, '', id);
    } finally {
      complete = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      manager.abort();
      for (const dispose of pending.values()) dispose();
    }
  }
  async load(input, filename) {
    const id = ++this.revision;
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf =
      typeof input === 'string'
        ? await loader.loadAsync(input)
        : await loader.parseAsync(input, '');
    this.mountVehicle(gltf, filename, id);
  }
  mountVehicle(gltf, filename, id) {
    if (this.disposed || id !== this.revision) {
      release(gltf.scene);
      return;
    }
    let vehicle;
    try {
      vehicle = collectVehicle(gltf, filename, this.livery, this.grain, this.reflections.uniforms);
    } catch (e) {
      release(gltf.scene);
      throw e;
    }
    this.dropCar();
    this.car = vehicle;
    this.studio.placeWheels(vehicle.wheels);
    this.scene.add(vehicle.group, vehicle.field.mesh);
    vehicle.finish(...this.paint);
    vehicle.field.setYaw(this.yaw);
    vehicle.field.resize(this.host.clientWidth, this.host.clientHeight);
    vehicle.field.mesh.visible = this.drive.mode === 'studio' && this.hasRun && this.actual > 0;
    this.renderer.shadowMap.needsUpdate = true;
    this.canvas.dataset.paintMeshes = vehicle.count;
    if (this.drive.mode === 'studio') this.preset('hero', true);
    this.events.model(vehicle.model, vehicle.count, vehicle.section);
    this.request();
  }
  dropCar() {
    if (!this.car) return;
    const { group, field, sourceMaterials } = this.car;
    this.scene.remove(group, field.mesh);
    release(group, sourceMaterials);
    release(field.mesh);
    this.car = null;
  }
  resize() {
    if (this.disposed) return;
    const w = this.host.clientWidth,
      h = this.host.clientHeight;
    if (!w || !h) return;
    const ratio = this.fit ? this.camera.position.distanceTo(this.controls.target) / this.fit : 1;
    const span = Math.min(w * 0.65, h * 1.55);
    const oldFit = this.fit;
    this.fit = (((h * 0.5) / Math.tan(T.MathUtils.degToRad(29 / 2))) * 4.72) / span;
    const eye = this.camera.position.clone().sub(this.controls.target).normalize();
    if (this.drive.mode === 'studio')
      this.camera.position
        .copy(this.controls.target)
        .addScaledVector(eye, this.fit * T.MathUtils.clamp(ratio, 0.67, 1.88));
    else if (this.studioPose && oldFit)
      this.studioPose.eye
        .sub(this.studioPose.target)
        .multiplyScalar(this.fit / oldFit)
        .add(this.studioPose.target);
    this.camera.aspect = w / h;
    this.orbitLimits();
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.45));
    this.renderer.setSize(w, h, false);
    this.car?.field.resize(w, h);
    this.request();
  }
  preset(name, instant = false) {
    this.cameraTween?.kill();
    const target = this.controls.target;
    const dir = new T.Vector3(...directions[name]).normalize(),
      dest = new T.Spherical().setFromVector3(dir);
    const cur = new T.Spherical().setFromVector3(this.camera.position.clone().sub(target));
    const at = (r) => {
      this.camera.position.copy(target).add(new T.Vector3().setFromSpherical(r));
      this.controls.update();
      this.request();
    };
    const radius = this.fit * (name === 'top' ? 1.13 : name === 'side' ? 1.03 : 1);
    if (instant || reduced()) {
      dest.radius = radius;
      at(dest);
    } else
      this.cameraTween = gsap.to(cur, {
        radius,
        phi: dest.phi,
        theta: cur.theta + wrap(dest.theta - cur.theta),
        duration: 0.85,
        ease: 'power3.inOut',
        onUpdate: () => at(cur),
      });
    this.events.camera(name);
  }
  orbitLimits() {
    const tunnel = this.drive.mode === 'tunnel';
    this.controls.minDistance = tunnel ? 3.1 : this.fit * 0.67;
    this.controls.maxDistance = tunnel ? Math.max(15, this.fit * 1.7) : this.fit * 1.88;
  }
  takeCamera() {
    this.cameraTween?.kill();
    if (this.drive.mode === 'tunnel') {
      this.tunnelFree = true;
      this.transition = 1;
      this.events.camera('orbit');
    } else this.events.camera('custom');
  }
  resetTunnelCamera() {
    if (this.drive.mode !== 'tunnel') return;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = true;
    this.startTarget.copy(this.controls.target);
    this.cameraStart.setFromVector3(this.chaseEye.copy(this.camera.position).sub(this.startTarget));
    this.startFov = this.camera.fov;
    this.tunnelFree = false;
    this.transition = reduced() ? 1 : 0;
    this.events.camera('chase');
    this.request();
  }
  keys(e) {
    if (this.drive.mode === 'pilot') return;
    const orbit = new T.Spherical().setFromVector3(
      this.camera.position.clone().sub(this.controls.target),
    );
    if (e.key === 'Home') {
      e.preventDefault();
      if (this.drive.mode === 'tunnel') this.resetTunnelCamera();
      else this.preset('hero');
      return;
    }
    if (e.key === 'ArrowLeft') orbit.theta -= 0.12;
    else if (e.key === 'ArrowRight') orbit.theta += 0.12;
    else if (e.key === 'ArrowUp') orbit.phi -= 0.09;
    else if (e.key === 'ArrowDown') orbit.phi += 0.09;
    else if (e.key === '+' || e.key === '=') orbit.radius *= 0.91;
    else if (e.key === '-') orbit.radius *= 1.1;
    else return;
    e.preventDefault();
    this.takeCamera();
    orbit.phi = T.MathUtils.clamp(
      orbit.phi,
      this.controls.minPolarAngle,
      this.controls.maxPolarAngle,
    );
    orbit.radius = T.MathUtils.clamp(
      orbit.radius,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    this.camera.position.copy(this.controls.target).add(new T.Vector3().setFromSpherical(orbit));
    this.controls.update();
    this.request();
  }
  setPaint(from, to, t) {
    this.paint = [from, to, t];
    this.car?.finish(from, to, t);
    this.request();
  }
  light(dark) {
    this.dark = dark;
    if (this.drive.mode === 'studio') this.studio.light(dark, this.hasRun);
    this.request();
  }
  wind(speed, yaw, on) {
    if (yaw !== this.yaw) this.car?.field.setYaw(yaw);
    this.yaw = yaw;
    this.speed = speed;
    if (on && !this.hasRun) {
      this.actual = 0;
      this.hasRun = true;
      if (this.drive.mode === 'studio') this.studio.light(this.dark, true);
    }
    this.running = on;
    if (on && reduced()) this.actual = speed;
    if (this.car)
      this.car.field.mesh.visible = this.drive.mode === 'studio' && this.hasRun && this.actual > 0;
    this.request();
  }
  resetWind() {
    this.running = this.hasRun = false;
    this.actual = 0;
    if (this.car) this.car.field.mesh.visible = false;
    if (this.drive.mode === 'studio') this.studio.light(this.dark);
    this.request();
  }
  setMode(name, restart = false) {
    if (!this.car || (this.drive.mode === name && !restart)) return;
    this.cameraTween?.kill();
    if (this.drive.mode === 'studio')
      this.studioPose = {
        eye: this.camera.position.clone(),
        target: this.controls.target.clone(),
        view: this.canvas.dataset.view,
      };
    this.startTarget.copy(this.controls.target);
    this.cameraStart.setFromVector3(this.chaseEye.copy(this.camera.position).sub(this.startTarget));
    this.startFov = this.camera.fov;
    this.transition = reduced() ? 1 : 0;
    this.drive.reset(name);
    this.tunnelFree = false;
    this.controls.enabled = name !== 'pilot';
    this.orbitLimits();
    this.scene.environment = this.lighting.get(name);
    this.scene.environmentRotation.y = name === 'studio' ? 0.32 : 0;
    this.scene.background.set(
      name === 'studio' ? '#455052' : name === 'tunnel' ? '#030308' : '#a6b8c1',
    );
    this.scene.fog = name === 'pilot' ? new T.Fog('#99acb4', 45, 140) : null;
    this.studio.mode(name);
    if (name === 'studio') {
      this.studio.light(this.dark, this.hasRun);
      this.road?.show(name);
      this.car.roll(0);
      this.camera.fov = 29;
      this.camera.updateProjectionMatrix();
      this.controls.enableDamping = false;
      this.controls.update();
      this.controls.enableDamping = true;
      this.camera.position.copy(this.studioPose.eye);
      this.controls.target.copy(this.studioPose.target);
      this.controls.update();
      this.events.camera(this.studioPose.view);
      this.car.field.mesh.visible = this.hasRun && this.actual > 0.1;
    } else {
      if (!this.road) {
        this.road = createRoadScene();
        this.scene.add(this.road.root);
      }
      this.road.show(name);
      this.car.field.mesh.visible = false;
      if (reduced()) {
        this.drive.advance(name === 'tunnel' ? 3.8 : 1.05);
        this.drive.paused = true;
      }
      this.road.update(this.drive);
      this.events.camera('chase');
    }
    this.last = 0;
    this.events.driving(this.drive, true);
    this.request();
  }
  reducedMotion() {
    if (reduced() && this.drive.mode !== 'studio') {
      this.drive.paused = true;
      this.transition = 1;
      this.events.driving(this.drive, true);
      this.request();
    }
  }
  updateDriveView(dt) {
    const sim = this.drive,
      tunnel = sim.mode === 'tunnel';
    const boost = Math.min(1, sim.speed / 74);
    if (tunnel && this.tunnelFree) {
      this.controls.update();
      const fov = T.MathUtils.damp(this.camera.fov, 32 + boost * 8.5, 5, dt);
      if (Math.abs(this.camera.fov - fov) > 0.001) {
        this.camera.fov = fov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }
    const mobile = Math.max(1, (tunnel ? 1.75 : 1.29) / this.camera.aspect);
    this.chaseTarget.set(tunnel ? 0.66 : 0, tunnel ? 0.87 : 1.2, tunnel ? -0.25 : 6.0);
    this.chaseEye.set(tunnel ? 3.29 : 2.04, tunnel ? 1.14 : 4.75, tunnel ? 5.26 : -8.6);
    this.chaseOrbit.setFromVector3(this.chaseEye.sub(this.chaseTarget).multiplyScalar(mobile));
    this.transition = Math.min(1, this.transition + dt / 1.28);
    const s = T.MathUtils.smootherstep(this.transition, 0, 1);
    this.chaseOrbit.theta =
      this.cameraStart.theta + wrap(this.chaseOrbit.theta - this.cameraStart.theta) * s;
    this.chaseOrbit.phi = T.MathUtils.lerp(this.cameraStart.phi, this.chaseOrbit.phi, s);
    this.chaseOrbit.radius = T.MathUtils.lerp(this.cameraStart.radius, this.chaseOrbit.radius, s);
    this.controls.target.lerpVectors(this.startTarget, this.chaseTarget, s);
    this.camera.position
      .copy(this.controls.target)
      .add(this.chaseEye.setFromSpherical(this.chaseOrbit));
    this.camera.lookAt(this.controls.target);
    const fov = T.MathUtils.lerp(this.startFov, tunnel ? 32 + boost * 8.5 : 47, s);
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
  request() {
    if (this.disposed || this.frame || document.hidden) return;
    this.frame = requestAnimationFrame((time) => {
      this.frame = 0;
      const dt = this.last ? Math.min(0.09, (time - this.last) / 1000) : 0;
      this.last = time;
      const driving = this.drive.mode !== 'studio';
      if (driving) {
        if (!this.drive.paused) this.drive.advance(dt);
        this.updateDriveView(dt);
        this.car.roll(this.drive.distance);
        this.road.update(this.drive);
        this.studio.road(this.drive);
        this.events.driving(this.drive);
      } else this.controls.update();
      if (!driving && this.running && this.car) {
        const step = dt * 125;
        this.actual += T.MathUtils.clamp(this.speed - this.actual, -step, step);
        this.car.field.mesh.visible = this.actual > 0.1;
        this.car.field.advance(reduced() ? 0 : dt, this.actual);
        this.events.reading(this.actual);
      }
      this.renderer.info.reset();
      const wind = this.car?.field.mesh.visible;
      const reflectionMode = wind ? 'wind' : driving ? this.drive.mode : 'off';
      this.reflections.update(
        wind ? this.car.field.emitters : this.road?.emitters[this.drive.mode],
        reflectionMode,
        wind ? this.car.field.revision : this.drive.time,
        time,
        reduced() || this.drive.paused || (!driving && !this.running),
      );
      this.canvas.dataset.lineReflection = reflectionMode;
      this.renderer.render(this.scene, this.camera);
      const stats = this.renderer.info.render;
      this.canvas.dataset.calls = stats.calls;
      this.canvas.dataset.triangles = stats.triangles;
      if (
        driving
          ? !this.drive.paused || this.transition < 1
          : this.running && ((!reduced() && this.actual > 0) || this.actual !== this.speed)
      )
        this.request();
    });
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.revision++;
    this.disposables.abort();
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.cameraTween?.kill();
    cancelAnimationFrame(this.frame);
    this.dropCar();
    this.studio.dispose();
    this.reflections.dispose();
    release(this.scene);
    this.env?.dispose();
    this.lighting?.dispose();
    this.grain.dispose();
    this.livery?.dispose();
    this.renderer.dispose();
  }
}
