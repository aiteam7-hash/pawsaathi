"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";

/** Live vgpu city behind the hero; a pre-rendered frame of the same shader is the fallback. */
export function CityHero() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [live, setLive] = useState(false);
  const reduce = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reduce) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    import("./city").then(({ startCity }) => {
      if (!cancelled) stop = startCity(canvas, setLive);
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [reduce]);

  return (
    <div className="absolute inset-0 -z-10 overflow-hidden" aria-hidden>
      <Image src="/hero-fallback.png" alt="" fill priority sizes="100vw" className={`object-cover transition-opacity duration-1000 ${live ? "opacity-0" : "opacity-100"}`} />
      <canvas ref={canvasRef} className={`absolute inset-0 h-full w-full transition-opacity duration-1000 ${live ? "opacity-100" : "opacity-0"}`} />
      <div className="absolute inset-0 bg-gradient-to-b from-[#020c0e]/70 via-transparent to-[#020c0e]" />
    </div>
  );
}
