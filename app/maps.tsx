"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { useEffect, useRef } from "react";

// Turbopack can't bundle MapLibre's web worker, so it is served from /public (copied by predev/prebuild).
maplibregl.setWorkerUrl("/maplibre-gl-worker.js");

// Satellite imagery with road and place-name overlays (Esri World Imagery; fine for a demo, check Esri's terms before production).
const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services";
const raster = (path: string, attribution?: string) => ({ type: "raster" as const, tiles: [`${ESRI}/${path}/MapServer/tile/{z}/{y}/{x}`], tileSize: 256, maxzoom: 19, attribution });
export const SATELLITE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    imagery: raster("World_Imagery", "Imagery © Esri, Maxar, Earthstar Geographics"),
    roads: raster("Reference/World_Transportation"),
    places: raster("Reference/World_Boundaries_and_Places"),
  },
  layers: [
    { id: "imagery", type: "raster", source: "imagery" },
    { id: "roads", type: "raster", source: "roads", paint: { "raster-opacity": 0.7 } },
    { id: "places", type: "raster", source: "places" },
  ],
};
// Street styles: free vector tiles from OpenFreeMap, no API key.
export const MAP_STYLE = { satellite: SATELLITE, light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
export const MAP_CREDIT = "Imagery © Esri, Maxar, Earthstar Geographics · Map data © OpenStreetMap contributors";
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
    const map = new maplibregl.Map({ container: box.current!, style: MAP_STYLE.satellite, center: value ? [value.lng, value.lat] : BENGALURU, zoom: value ? 15 : 11, attributionControl: false });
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

  return <div><div ref={box} className="h-56 w-full overflow-hidden rounded-xl border border-stone-200" /><p className="mt-1 text-[10px] text-slate-400">{MAP_CREDIT}</p></div>;
}

/** Animal pin, rescuer base, the route between them, and (when `progress` is given) the van moving along it. */
export function RouteMap({ animal, org, orgName, progress }: { animal: { lat: number; lng: number }; org?: { lat: number; lng: number }; orgName?: string; progress?: number }) {
  const van = useRef<maplibregl.Marker | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const map = new maplibregl.Map({ container: box.current!, style: MAP_STYLE.satellite, center: [animal.lng, animal.lat], zoom: 13, attributionControl: false, interactive: true });
    new maplibregl.Marker({ element: pinEl("#dc2626", "Animal") }).setLngLat([animal.lng, animal.lat]).addTo(map);
    if (org) {
      new maplibregl.Marker({ element: pinEl("#0f766e", orgName) }).setLngLat([org.lng, org.lat]).addTo(map);
      map.fitBounds([[Math.min(animal.lng, org.lng), Math.min(animal.lat, org.lat)], [Math.max(animal.lng, org.lng), Math.max(animal.lat, org.lat)]], { padding: 50, duration: 0 });
      map.on("load", () => {
        map.addSource("route", { type: "geojson", data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[org.lng, org.lat], [animal.lng, animal.lat]] } } });
        map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": "#5eead4", "line-width": 4, "line-dasharray": [1.5, 1.5] } });
      });
      const el = document.createElement("div");
      el.textContent = "🚑";
      el.setAttribute("aria-label", "Rescue vehicle, estimated position");
      el.style.cssText = "font-size:22px;filter:drop-shadow(0 2px 4px rgba(0,0,0,.5));display:none";
      van.current = new maplibregl.Marker({ element: el }).setLngLat([org.lng, org.lat]).addTo(map);
    }
    return () => { van.current = null; map.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rebuild only when coordinates change, not on every poll's new object
  }, [animal.lat, animal.lng, org?.lat, org?.lng, orgName]);
  // move the van along the straight route; the position is an estimate from the ETA model
  useEffect(() => {
    if (!van.current || !org) return;
    const p = progress ?? 0;
    van.current.getElement().style.display = progress === undefined ? "none" : "";
    van.current.setLngLat([org.lng + (animal.lng - org.lng) * p, org.lat + (animal.lat - org.lat) * p]);
  }, [progress, org, animal.lat, animal.lng]);

  return <div><div ref={box} className="h-48 w-full overflow-hidden rounded-xl" /><p className="mt-1 text-[10px] text-slate-400">{MAP_CREDIT}</p></div>;
}

/** Hotspots as circles sized by risk, rescue teams as green dots. */
export function HotspotMap({ spots, teams }: { spots: { id: string; lat: number; lng: number; risk: number; area: string; count: number }[]; teams: { id: string; name: string; lat: number; lng: number }[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const map = new maplibregl.Map({ container: box.current!, style: MAP_STYLE.light, center: BENGALURU, zoom: 10.5, attributionControl: false });
    map.on("load", () => {
      map.addSource("spots", { type: "geojson", data: { type: "FeatureCollection", features: spots.map((s) => ({ type: "Feature", properties: { risk: s.risk, label: `${s.area} (${s.count})` }, geometry: { type: "Point", coordinates: [s.lng, s.lat] } })) } });
      map.addLayer({ id: "spots", type: "circle", source: "spots", paint: { "circle-radius": ["interpolate", ["linear"], ["get", "risk"], 1, 8, 20, 30], "circle-color": "#dc2626", "circle-opacity": 0.35, "circle-stroke-color": "#dc2626", "circle-stroke-width": 1.5 } });
      map.addSource("teams", { type: "geojson", data: { type: "FeatureCollection", features: teams.map((t) => ({ type: "Feature", properties: { name: t.name }, geometry: { type: "Point", coordinates: [t.lng, t.lat] } })) } });
      map.addLayer({ id: "teams", type: "circle", source: "teams", paint: { "circle-radius": 5, "circle-color": "#0f766e", "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
      const pts = [...spots, ...teams];
      if (pts.length > 1) map.fitBounds([[Math.min(...pts.map((p) => p.lng)), Math.min(...pts.map((p) => p.lat))], [Math.max(...pts.map((p) => p.lng)), Math.max(...pts.map((p) => p.lat))]], { padding: 40, duration: 0 });
    });
    return () => map.remove();
  }, [spots, teams]);
  return <div><div ref={box} className="h-80 w-full overflow-hidden rounded-xl" /><p className="mt-1 text-[10px] text-slate-400">Red: hotspots (bigger = higher risk). Green: rescue teams. Map data © OpenStreetMap contributors</p></div>;
}
