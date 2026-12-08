"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

/** Live vgpu paw star field behind the hero; a pre-rendered frame of it is the fallback. */
export function GalaxyHero() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduce) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    import("./index").then(({ startGalaxy }) => {
      if (!cancelled) stop = startGalaxy(canvas, setLive);
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [reduce]);

  return (
    <div className="absolute inset-0 -z-10 overflow-hidden bg-[#060a12]" aria-hidden>
      {/* object position keeps the right-hand paw in frame when a phone crops the 16:9 still */}
      <Image src="/galaxy-fallback.png" alt="" fill priority sizes="100vw" className={`object-cover object-[66%_50%] transition-opacity duration-1000 ${live ? "opacity-0" : "opacity-100"}`} />
      <canvas ref={canvasRef} className={`absolute inset-0 h-full w-full transition-opacity duration-1000 ${live ? "opacity-100" : "opacity-0"}`} />
      <div className="absolute inset-0 bg-gradient-to-r from-[#060a12]/80 to-transparent to-60%" />
    </div>
  );
}
