// Adapted from the vgpu Spiral Galaxy example (vercel-labs/vgpu, MIT)
import { clock, frameLoop, init, surface, type Gpu, type Surface } from "vgpu";
import { createAnimation, type Animation } from "./animation";
import { generateField, type StarField } from "./field";
import {
  bakeDirt,
  createEffects,
  createResources,
  createTargets,
  destroyTargets,
  prewarm,
  renderChain,
  setBindings,
  stepSimulation,
  type Effects,
  type Resources,
  type Targets,
} from "./pipeline";

const MAX_DPR = 1.6;

/**
 * Starts the paw star-field hero on `canvas`. Calls onReady(false) when WebGPU is
 * unavailable so the caller keeps its still image. The returned function stops the
 * loop and disposes the GPU device.
 */
export function startGalaxy(canvas: HTMLCanvasElement, onReady: (ok: boolean) => void): () => void {
  let disposed = false;
  let gpu: Gpu | undefined;
  let canvasSurface: Surface | undefined;
  let field: StarField | undefined;
  let animation: Animation | undefined;
  let resources: Resources | undefined;
  let effects: Effects | undefined;
  let targets: Targets | undefined;
  let observer: ResizeObserver | undefined;
  let resizeFrame = 0;
  let pixelRatio = 1;

  // Hover-to-scatter listens on the window: headline and buttons sit on top of the canvas.
  const onMove = (e: PointerEvent) => {
    if (!animation || !e.isPrimary || (e.pointerType !== "mouse" && e.pointerType !== "pen")) return;
    const r = canvas.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 2 - 1;
    const y = 1 - ((e.clientY - r.top) / r.height) * 2;
    if (Math.abs(x) > 1 || Math.abs(y) > 1) animation.clearPointer();
    else animation.setPointer(x, y, false);
  };
  const onLeave = () => animation?.clearPointer();

  const applyResize = () => {
    resizeFrame = 0;
    if (disposed || !gpu || !effects || !targets || !resources || !animation) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(MAX_DPR, Math.max(1, window.devicePixelRatio || 1));
    const width = Math.max(1, Math.round(rect.width * dpr));
    const height = Math.max(1, Math.round(rect.height * dpr));
    if (targets.scene.size[0] === width && targets.scene.size[1] === height && pixelRatio === dpr) return;
    const next = createTargets(gpu, [width, height]);
    pixelRatio = dpr;
    setBindings(effects, next, resources, { pixelRatio, repelRadius: animation.repelRadius });
    destroyTargets(targets);
    targets = next;
    animation.resetMotion(); // repel offsets are in screen space; a new size invalidates them
  };
  const measure = () => {
    if (!resizeFrame) resizeFrame = requestAnimationFrame(applyResize);
  };

  void (async () => {
    try {
      if (!("gpu" in navigator)) throw new Error("no WebGPU");
      // The star draw reads the simulation output from a vertex-stage storage buffer.
      const next = await init({ requiredLimits: { maxStorageBuffersInVertexStage: 1 } });
      if (disposed) return next.dispose();
      gpu = next;
      canvasSurface = surface(gpu, canvas, { dpr: [1, MAX_DPR] });
      pixelRatio = Math.min(MAX_DPR, Math.max(1, window.devicePixelRatio || 1));
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      // Phones get ~2,500 stars instead of ~4,500.
      field = generateField({ density: window.innerWidth < 768 ? 2.2 : 4 });
      animation = createAnimation(field, { reducedMotion });
      resources = createResources(gpu, field);
      effects = createEffects(gpu, field, resources);
      targets = createTargets(gpu, canvasSurface.size);
      setBindings(effects, targets, resources, { pixelRatio, repelRadius: animation.repelRadius });
      await prewarm(effects, targets, resources, canvasSurface);
      if (disposed) return;
      bakeDirt(gpu, effects, resources);

      window.addEventListener("pointermove", onMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);
      observer = new ResizeObserver(measure);
      observer.observe(canvas);
      measure();

      const gpuClock = clock(gpu);
      frameLoop(gpu, (frame) => {
        if (disposed || !effects || !targets || !resources || !field || !animation || !canvasSurface) return;
        stepSimulation(frame, effects, resources, field, animation, gpuClock.deltaTime);
        renderChain(frame, effects, targets, canvasSurface);
      });
      onReady(true);
    } catch (e) {
      console.info("[hero] WebGPU unavailable, showing the still image:", e instanceof Error ? e.message : e);
      onReady(false);
    }
  })();

  return () => {
    disposed = true;
    if (resizeFrame) cancelAnimationFrame(resizeFrame);
    observer?.disconnect();
    window.removeEventListener("pointermove", onMove);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    gpu?.dispose(); // also stops the frame loop
  };
}
