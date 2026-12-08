"use client";
import "maplibre-gl/dist/maplibre-gl.css";
import { HexagonLayer } from "@deck.gl/aggregation-layers";
import { ArcLayer, ScatterplotLayer } from "@deck.gl/layers";
import { MapboxOverlay } from "@deck.gl/mapbox";
import * as maplibregl from "maplibre-gl";
import { useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Org } from "@/lib/schemas";
import type { IncidentView } from "@/lib/view";
import { BENGALURU, MAP_CREDIT, MAP_STYLE } from "../maps";
import { LEVEL_RGB } from "../ui";

type Pt = IncidentView & { pos: [number, number] };

/** 3D command-centre map: hotspot columns, pulsing cases, and arcs from rescue groups to their cases. */
export default function MapView({ incidents, orgs, selected, onSelect }: { incidents: IncidentView[]; orgs: Org[]; selected?: string; onSelect: (id: string) => void }) {
  const [view, setView] = useState<"satellite" | "streets">("satellite");
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const overlay = useRef<MapboxOverlay | null>(null);
  const reduce = useReducedMotion();
  const onSelectRef = useRef(onSelect);
  useEffect(() => { onSelectRef.current = onSelect; });

  // create the map once per base layer
  useEffect(() => {
    const m = new maplibregl.Map({ container: box.current!, style: view === "satellite" ? MAP_STYLE.satellite : MAP_STYLE.light, center: BENGALURU, zoom: 10.6, pitch: 50, bearing: -18, attributionControl: false });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    const o = new MapboxOverlay({ interleaved: false, layers: [] });
    m.addControl(o);
    map.current = m;
    overlay.current = o;
    return () => { overlay.current = null; map.current = null; m.remove(); };
  }, [view]);

  // layers, re-built each animation frame so critical cases pulse
  useEffect(() => {
    const pts: Pt[] = incidents.filter((i) => i.report.lat !== undefined).map((i) => ({ ...i, pos: [i.report.lng!, i.report.lat!] }));
    // estimated van positions along the straight route, from the ETA model
    const vans = incidents.flatMap((i) => (i.status === "en_route" && i.eta ? [{ code: i.code, pos: [i.eta.from.lng + (i.eta.to.lng - i.eta.from.lng) * i.eta.progress, i.eta.from.lat + (i.eta.to.lat - i.eta.from.lat) * i.eta.progress] as [number, number], minutes: i.eta.minutes }] : []));
    const orgById = new Map(orgs.map((o) => [o.id, o]));
    const arcs = pts.flatMap((i) => i.requests.filter((r) => r.status !== "declined").flatMap((r) => {
      const o = orgById.get(r.orgId);
      return o ? [{ from: [o.lng, o.lat] as [number, number], to: i.pos, accepted: r.status === "accepted" }] : [];
    }));
    let raf = 0;
    const draw = (t: number) => {
      const pulse = reduce ? 0.5 : (Math.sin(t / 260) + 1) / 2;
      overlay.current?.setProps({
        layers: [
          new HexagonLayer<Pt>({
            id: "hotspots", data: pts, getPosition: (d) => d.pos, radius: 700, extruded: true, elevationRange: [0, 1500], elevationScale: 1, coverage: 0.8, opacity: 0.45,
            getColorWeight: (d) => ({ critical: 4, high: 3, needs_info: 2.5, medium: 2, low: 1 })[d.triage.level], colorAggregation: "SUM",
            getElevationWeight: (d) => ({ critical: 4, high: 3, needs_info: 2.5, medium: 2, low: 1 })[d.triage.level], elevationAggregation: "SUM",
            colorRange: [[254, 240, 217], [253, 204, 138], [252, 141, 89], [227, 74, 51], [179, 0, 0], [127, 0, 0]],
          }),
          new ArcLayer({
            id: "routes", data: arcs, getSourcePosition: (d) => d.from, getTargetPosition: (d) => d.to, getHeight: 0.6, getWidth: 3,
            getSourceColor: [20, 184, 166], getTargetColor: (d) => (d.accepted ? [45, 212, 191] : [56, 189, 248]),
          }),
          new ScatterplotLayer<Org>({
            id: "orgs", data: orgs, getPosition: (o) => [o.lng, o.lat], getRadius: 9, radiusUnits: "pixels", stroked: true, lineWidthUnits: "pixels", getLineWidth: 3,
            getFillColor: [255, 255, 255], getLineColor: [15, 118, 110],
          }),
          new ScatterplotLayer<(typeof vans)[number]>({
            id: "vans", data: vans, getPosition: (d) => d.pos, radiusUnits: "pixels", stroked: true, lineWidthUnits: "pixels", pickable: true,
            getRadius: 7 + pulse * 3, getFillColor: [255, 255, 255], getLineColor: [14, 165, 233], getLineWidth: 3, updateTriggers: { getRadius: pulse },
          }),
          new ScatterplotLayer<Pt>({
            id: "pulse", data: pts.filter((p) => p.triage.level === "critical"), getPosition: (d) => d.pos, radiusUnits: "pixels",
            getRadius: 10 + pulse * 18, getFillColor: [220, 38, 38, Math.round(120 * (1 - pulse))], updateTriggers: { getRadius: pulse, getFillColor: pulse },
          }),
          new ScatterplotLayer<Pt>({
            id: "cases", data: pts, getPosition: (d) => d.pos, radiusUnits: "pixels", pickable: true, stroked: true, lineWidthUnits: "pixels",
            getRadius: (d) => (d.id === selected ? 13 : 8), getLineWidth: (d) => (d.id === selected ? 3 : 2),
            getFillColor: (d) => LEVEL_RGB[d.triage.level], getLineColor: (d) => (d.id === selected ? [17, 17, 17] : [255, 255, 255]),
            updateTriggers: { getRadius: selected, getLineWidth: selected, getLineColor: selected },
            onClick: ({ object }) => object && onSelectRef.current(object.id),
          }),
        ],
        getTooltip: ({ object }) => (object && "minutes" in object ? `Rescue vehicle for ${object.code}: about ${object.minutes} min away (estimate)` : object && "code" in object && "triage" in object ? `${object.code} · ${object.triage.level.replace("_", " ")}\n${object.report.locationText}` : object && "name" in object ? `${object.name}` : null),
      });
      if (!reduce) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [incidents, orgs, selected, reduce, view]);

  // fly to the selected case (not on first open: start from the city overview)
  const firstSelected = useRef(selected);
  useEffect(() => {
    if (selected === firstSelected.current) return;
    firstSelected.current = undefined;
    const i = incidents.find((x) => x.id === selected);
    if (i?.report.lat !== undefined) map.current?.flyTo({ center: [i.report.lng!, i.report.lat], zoom: 13.2, pitch: 55, duration: reduce ? 0 : 1400 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fly only when the selection changes, not on every refresh
  }, [selected]);

  return (
    <div className="relative">
      <div ref={box} className="h-[640px] w-full overflow-hidden rounded-xl" />
      <div className="absolute left-3 top-3 flex rounded-lg bg-white/95 p-0.5 text-xs shadow" role="group" aria-label="Map base layer">
        {(["satellite", "streets"] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`rounded-md px-2.5 py-1 capitalize ${view === v ? "bg-slate-900 text-white" : "text-slate-700"}`}>{v}</button>
        ))}
      </div>
      <p className="mt-1 text-[10px] text-slate-400">{MAP_CREDIT}</p>
      <div className="pointer-events-none absolute bottom-7 left-3 rounded-lg bg-white/95 p-2.5 text-[11px] text-slate-700 shadow">
        <p className="font-semibold">Map key</p>
        <p><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-red-600" />Critical (pulsing) · <span className="mr-1 inline-block h-2.5 w-2.5 rounded-full border-2 border-teal-700 bg-white" />Rescue group</p>
        <p><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full border-2 border-sky-500 bg-white" />Rescue vehicle, estimated</p>
        <p>Columns: hotspots (taller = more urgent cases) · Arcs: requests sent / accepted</p>
      </div>
    </div>
  );
}
