import { clock, effect, frameLoop, init, surface } from "vgpu";
import type { FrameLoopHandle } from "vgpu";
import cityShader from "./city.wgsl";

/**
 * Starts the vgpu city hero on `canvas`. Resolves false when WebGPU is unavailable
 * so the caller can keep the static fallback image. Call the returned stop() to tear down.
 */
export function startCity(canvas: HTMLCanvasElement, onReady: (ok: boolean) => void): () => void {
  let disposed = false;
  let loop: FrameLoopHandle | undefined;
  let gpu: Awaited<ReturnType<typeof init>> | undefined;
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e: PointerEvent) => {
    mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
  };

  void (async () => {
    try {
      if (!("gpu" in navigator)) throw new Error("no WebGPU");
      gpu = await init();
      if (disposed) return gpu.dispose();
      const canvasSurface = surface(gpu, canvas, { dpr: [1, 1.5] });
      const city = effect(gpu, cityShader, {
        label: "city-hero",
        set: { params: { time: 0, texel: canvasSurface.texelSize, mouse: [0, 0] } },
      });
      canvasSurface.onResize(() => city.set({ params: { texel: canvasSurface.texelSize } }));
      window.addEventListener("pointermove", onMove, { passive: true });
      const time = clock(gpu);
      loop = frameLoop(gpu, (frame) => {
        mouse.x += (mouse.tx - mouse.x) * 0.04; // eased parallax
        mouse.y += (mouse.ty - mouse.y) * 0.04;
        city.set({ params: { time: time.time + 7, mouse: [mouse.x, mouse.y] } });
        frame.pass(canvasSurface, city);
      });
      onReady(true);
    } catch (e) {
      console.info("[hero] WebGPU unavailable, showing the still image:", e instanceof Error ? e.message : e);
      onReady(false);
    }
  })();

  return () => {
    disposed = true;
    window.removeEventListener("pointermove", onMove);
    loop?.stop();
    gpu?.dispose();
  };
}
