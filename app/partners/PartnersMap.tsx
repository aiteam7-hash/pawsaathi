"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef } from "react";
import type { Org } from "@/lib/schemas";
import { BENGALURU, MAP_CREDIT, MAP_STYLE } from "../maps";

/** Satellite map of partner locations; each marker links to the partner's profile. */
export default function PartnersMap({ orgs, className = "h-80" }: { orgs: Org[]; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const key = orgs.map((o) => o.id).join(",");

  useEffect(() => {
    const single = orgs.length === 1 ? orgs[0] : undefined;
    const map = new maplibregl.Map({ container: box.current!, style: MAP_STYLE.satellite, center: single ? [single.lng, single.lat] : BENGALURU, zoom: single ? 14 : 10.4, attributionControl: false });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    for (const o of orgs) {
      const el = document.createElement("div");
      el.style.cssText = "width:18px;height:18px;border-radius:9999px;background:#14b8a6;border:3px solid #fff;box-shadow:0 0 0 4px rgba(20,184,166,.3),0 2px 8px rgba(0,0,0,.4);cursor:pointer";
      el.setAttribute("aria-label", o.name);
      const popup = new maplibregl.Popup({ offset: 14, closeButton: false });
      const content = document.createElement("div");
      content.style.cssText = "font:500 12px/1.4 var(--font-geist-sans),sans-serif;color:#0f172a";
      const link = document.createElement("a");
      link.href = `/partners/${o.id}`;
      link.textContent = o.name;
      link.style.cssText = "color:#0f766e;text-decoration:underline";
      const area = document.createElement("div");
      area.textContent = o.area;
      area.style.color = "#64748b";
      content.append(link, area);
      popup.setDOMContent(content);
      new maplibregl.Marker({ element: el }).setLngLat([o.lng, o.lat]).setPopup(popup).addTo(map);
    }
    if (orgs.length > 1) {
      const lngs = orgs.map((o) => o.lng), lats = orgs.map((o) => o.lat);
      map.fitBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: 50, duration: 0 });
    }
    return () => map.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuild only when the set of partners changes, not on every poll
  }, [key]);

  return (
    <div>
      <div ref={box} className={`w-full overflow-hidden rounded-xl ${className}`} />
      <p className="mt-1 text-[10px] text-slate-400">{MAP_CREDIT}</p>
    </div>
  );
}
