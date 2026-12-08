"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef } from "react";

// Turbopack can't bundle MapLibre's web worker, so it is served from /public (copied by predev/prebuild).
maplibregl.setWorkerUrl("/maplibre-gl-worker.js");

// Free vector tiles, no API key.
export const MAP_STYLE = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
export const BENGALURU: [number, number] = [77.6, 12.97];

function pinEl(color: string, label?: string) {
  const el = document.createElement("div");
  el.style.cssText = `width:22px;height:22px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35)`;
  if (label) el.title = label;
  return el;
}

/** Tap the map to drop or move the pin. Used when GPS is off, or to correct it. */
export default function PinPicker({ value, onChange }: { value?: { lat: number; lng: number }; onChange: (p: { lat: number; lng: number }) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const marker = useRef<maplibregl.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => { onChangeRef.current = onChange; });

  useEffect(() => {
    const map = new maplibregl.Map({ container: box.current!, style: MAP_STYLE.light, center: value ? [value.lng, value.lat] : BENGALURU, zoom: value ? 15 : 11, attributionControl: false });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const place = (lng: number, lat: number) => {
      if (!marker.current) {
        const m = new maplibregl.Marker({ element: pinEl("#0f766e"), draggable: true }).setLngLat([lng, lat]).addTo(map);
        m.on("dragend", () => { const p = m.getLngLat(); onChangeRef.current({ lat: p.lat, lng: p.lng }); });
        marker.current = m;
      }
      marker.current.setLngLat([lng, lat]);
    };
    if (value) place(value.lng, value.lat);
    map.on("click", (e) => { place(e.lngLat.lng, e.lngLat.lat); onChangeRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng }); });
    return () => { marker.current = null; map.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- create the map once; the pin then moves by itself
  }, []);

  return <div><div ref={box} className="h-56 w-full overflow-hidden rounded-xl border border-stone-200" /><p className="mt-1 text-[10px] text-stone-400">Map © OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors</p></div>;
}

/** Animal pin, rescuer base, and the line between them. */
export function RouteMap({ animal, org, orgName }: { animal: { lat: number; lng: number }; org?: { lat: number; lng: number }; orgName?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const map = new maplibregl.Map({ container: box.current!, style: MAP_STYLE.light, center: [animal.lng, animal.lat], zoom: 13, attributionControl: false, interactive: true });
    new maplibregl.Marker({ element: pinEl("#dc2626", "Animal") }).setLngLat([animal.lng, animal.lat]).addTo(map);
    if (org) {
      new maplibregl.Marker({ element: pinEl("#0f766e", orgName) }).setLngLat([org.lng, org.lat]).addTo(map);
      map.fitBounds([[Math.min(animal.lng, org.lng), Math.min(animal.lat, org.lat)], [Math.max(animal.lng, org.lng), Math.max(animal.lat, org.lat)]], { padding: 50, duration: 0 });
      map.on("load", () => {
        map.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[org.lng, org.lat], [animal.lng, animal.lat]] } } });
        map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#0f766e", "line-width": 4, "line-dasharray": [1.5, 1.5] } });
      });
    }
    return () => map.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuild only when coordinates change, not on every poll's new object
  }, [animal.lat, animal.lng, org?.lat, org?.lng, orgName]);
  return <div><div ref={box} className="h-48 w-full overflow-hidden rounded-xl" /><p className="mt-1 text-[10px] text-stone-400">Map © OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors</p></div>;
}
