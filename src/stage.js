import * as THREE from "three";
import {
  RuntimeClient,
  createApiGrantProvider,
  bindClipToPublishedSkeleton,
  withBindPose,
} from "@clonex-runtime/runtime-client";
import { invoke, isTauri } from "@tauri-apps/api/core";

const base = "https://assets.clonex.wtf/runtime/versions/2.0.0-rc.16/";
const endpoint = "https://api.clonex.wtf/v1/runtime-assets/grant";
function nativeAssets() {
  const urls = new Map();
  let disposed = false;
  return {
    async resolveUrl(url) {
      if (disposed) throw Error("Stage closed.");
      if (!urls.has(url)) {
        const pending = invoke("runtime_asset", { url })
          .then((bytes) => {
            if (disposed) throw Error("Stage closed.");
            const ext = new URL(url).pathname.split(".").pop().toLowerCase();
            const type =
              {
                json: "application/json",
                png: "image/png",
                jpg: "image/jpeg",
                jpeg: "image/jpeg",
                webp: "image/webp",
                glb: "model/gltf-binary",
              }[ext] || "application/octet-stream";
            return URL.createObjectURL(new Blob([bytes], { type }));
          })
          .catch((e) => {
            urls.delete(url);
            throw e;
          });
        urls.set(url, pending);
      }
      return urls.get(url);
    },
    clear() {
      disposed = true;
      for (const pending of urls.values())
        pending.then(
          (u) => URL.revokeObjectURL(u),
          () => {},
        );
      urls.clear();
    },
  };
}
const vec = () => new THREE.Vector3();
const poseClip = { front: "idle", wave: "am_stand_wave_02_lhand" };

export class Stage {
  constructor(host) {
    this.assets = isTauri() ? nativeAssets() : null;
    this.client = new RuntimeClient(
      base,
      this.assets
        ? { resolveUrl: (url) => this.assets.resolveUrl(url) }
        : {
            signedAssets: {
              provider: createApiGrantProvider({
                endpoint,
                credentials: "omit",
              }),
            },
          },
    );
    this.host = host;
    this.scene = new THREE.Scene();
    const backdrop = document.createElement("canvas");
    backdrop.width = 256;
    backdrop.height = 256;
    const paint = backdrop.getContext("2d");
    const wash = paint.createRadialGradient(106, 86, 8, 125, 134, 198);
    wash.addColorStop(0, "#d9dfcc");
    wash.addColorStop(0.55, "#aab9ad");
    wash.addColorStop(1, "#657975");
    paint.fillStyle = wash;
    paint.fillRect(0, 0, 256, 256);
    this.scene.background = new THREE.CanvasTexture(backdrop);
    this.scene.background.colorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.01, 1000);
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "low-power",
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.host.replaceChildren(this.renderer.domElement);
    const sky = new THREE.HemisphereLight(0xfff9ed, 0xb5c3ca, 1.65);
    const key = new THREE.DirectionalLight(0xfff0d8, 2.3);
    key.position.set(3, 5, 4);
    const rim = new THREE.DirectionalLight(0xc6e7ed, 1.4);
    rim.position.set(-3, 2, -2);
    this.scene.add(sky, key, rim);
    this.resize = new ResizeObserver(() => this.draw());
    this.resize.observe(host);
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => {
      const dt = Math.min(this.clock.getDelta(), 0.05);
      if (this.playing && this.mixer && !document.hidden) {
        this.mixer.update(dt);
        this.draw();
      }
    });
  }
  draw() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h || !this.actor) return;
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.renderer.render(this.scene, this.camera);
  }
  async load(token) {
    const actor = await this.client.loadClone(token, "token", "web");
    this.replace(actor);
    await this.pose("front", true);
  }
  replace(actor) {
    if (actor.scene.diagnostics.some((d) => d.severity === "error")) {
      actor.scene.dispose();
      throw Error("The Runtime reported missing parts for this look.");
    }
    const previous = this.actor;
    this.mixer?.stopAllAction();
    if (previous) {
      this.scene.remove(previous.scene.root);
      previous.scene.dispose();
    }
    this.actor = actor;
    const root = actor.scene.root;
    this.scene.add(root);
    root.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(root);
    const joints = [];
    root.traverse((o) => {
      if (o.isBone) joints.push(o.getWorldPosition(vec()));
    });
    if (joints.length > 8) {
      const rig = new THREE.Box3().setFromPoints(joints);
      const height = Math.max(0.1, rig.max.y - rig.min.y);
      const bounded = bounds
        .clone()
        .intersect(
          rig.expandByVector(
            vec().set(height * 0.35, height * 0.25, height * 0.35),
          ),
        );
      if (!bounded.isEmpty()) bounds.copy(bounded);
    }
    this.bounds = bounds;
    this.lips = [];
    root.traverse((o) => {
      if (o.morphTargetDictionary)
        for (const [key, i] of Object.entries(o.morphTargetDictionary)) {
          if (
            /^(jawopen|mouthopen|viseme_aa|vrc[.]v_aa|a25_jawopen)$/i.test(key)
          )
            this.lips.push([o, i]);
        }
    });
    this.jaw = null;
    root.traverse((o) => {
      if (o.isBone && /^m_jaw_jnt$/i.test(o.name)) this.jaw = o;
    });
    this.jawRest = this.jaw?.quaternion.clone();
    this.mixer = new THREE.AnimationMixer(root);
    this.frame("portrait");
  }
  frame(mode) {
    if (!this.actor) return;
    const bounds = this.bounds,
      size = bounds.getSize(vec()),
      center = bounds.getCenter(vec());
    const full = mode === "wardrobe";
    const height = size.y * (full ? 1.15 : 0.43);
    const y = full ? center.y : bounds.max.y - height * 0.44;
    const distance =
      height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) +
      size.z * 0.38;
    this.camera.position.set(
      center.x + (full ? size.y * 0.07 : 0),
      y + height * 0.015,
      center.z + distance,
    );
    this.camera.lookAt(center.x, y, center.z);
    this.camera.near = Math.max(0.0001, distance / 1000);
    this.camera.far = distance * 120;
    this.camera.updateProjectionMatrix();
    this.draw();
  }
  async pose(id, animate = false) {
    const actor = this.actor;
    this.playing = false;
    this.clips ??= new Map();
    if (!this.clips.has(id)) {
      const raw =
        id === "front"
          ? await this.client.loadDefaultIdleClip()
          : await this.client.loadAnimationClip(poseClip[id]);
      this.clips.set(id, raw);
    }
    const raw = this.clips.get(id);
    if (actor !== this.actor) return;
    if (!raw) throw Error("This pose is unavailable in the current Runtime.");
    this.mixer.stopAllAction();
    const clip = withBindPose(actor.scene.root, () =>
      bindClipToPublishedSkeleton(actor.scene.root, raw),
    );
    if (!clip) throw Error("This pose does not fit this rig.");
    this.mixer.clipAction(clip).reset().play();
    this.poseId = id;
    this.mixer.setTime(id === "front" ? 0 : clip.duration * 0.5);
    this.playing =
      animate && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.draw();
  }
  hasMouth() {
    return Boolean(this.lips?.length || this.jaw);
  }
  mouth(value) {
    if (this.lips?.length)
      for (const [mesh, i] of this.lips) mesh.morphTargetInfluences[i] = value;
    else if (this.jaw) {
      this.jaw.quaternion.copy(this.jawRest);
      this.jaw.rotateX(value * 0.25);
    }
    if (this.actor) this.draw();
  }
  async wardrobe(tokens) {
    // Inventory needs only manifests. Geometry is requested solely for the selected avatar.
    const manifests = await Promise.all(
      tokens.map((token) => this.client.resolveManifest(token, "token")),
    );
    const actor = this.actor;
    const [available, catalogue] = await Promise.all([
      this.client.availableWearables(
        { clones: manifests },
        actor.bodyModel,
        actor.mintedManifest,
      ),
      this.client.wearables(),
    ]);
    return available
      .filter((row) => row.available && row.bodyCompatible && !row.hidden)
      .map((row) => ({
        slot: row.slot,
        id: row.traitId,
        label:
          catalogue.byTraitId.get(row.traitId.toLowerCase())?.label ||
          row.traitId,
      }));
  }
  async wear(slot, id) {
    const { clone } = await this.client.swap(this.actor, { [slot]: id });
    this.replace(clone);
  }
  snapshot() {
    this.playing = false;
    return {
      poseId: this.poseId,
      time: this.mixer.time,
      position: this.camera.position.toArray(),
      rotation: this.camera.quaternion.toArray(),
      fov: this.camera.fov,
      near: this.camera.near,
      far: this.camera.far,
    };
  }
  async restore(shot) {
    // Rebind the authored clip on the new outfit. Component skeletons can contain
    // duplicate joint names; copying transforms by joint name loses the live pose.
    await this.pose(shot.poseId);
    this.mixer.setTime(shot.time);
    this.camera.position.fromArray(shot.position);
    this.camera.quaternion.fromArray(shot.rotation);
    Object.assign(this.camera, {
      fov: shot.fov,
      near: shot.near,
      far: shot.far,
    });
    this.camera.updateProjectionMatrix();
    this.draw();
  }
  capture() {
    const r = this.renderer,
      c = this.camera;
    const ratio = r.getPixelRatio(),
      aspect = c.aspect;
    try {
      r.setPixelRatio(1);
      r.setSize(960, 1200, false);
      c.aspect = 0.8;
      c.updateProjectionMatrix();
      r.render(this.scene, c);
      return r.domElement.toDataURL("image/png");
    } finally {
      r.setPixelRatio(ratio);
      r.setSize(this.w || 1, this.h || 1, false);
      c.aspect = aspect;
      c.updateProjectionMatrix();
      this.draw();
    }
  }
  dispose() {
    this.assets?.clear();
    this.client.clearMemoryCaches();
    this.resize.disconnect();
    this.renderer.setAnimationLoop(null);
    this.mixer?.stopAllAction();
    this.actor?.scene.dispose();
    this.scene.background.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.host.replaceChildren();
  }
}
