"use client";

import L from "leaflet";
import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, Rectangle, TileLayer, Tooltip, ZoomControl, useMap, useMapEvents } from "react-leaflet";
import type { LatLng } from "@/lib/heaps";
import type { City, Scored } from "@/lib/planner";
import type { Strings } from "@/lib/strings";

type Props = {
  city: City;
  t: Strings;
  heaps?: Scored[]; // in priority order
  planned?: Map<string, number>; // heap id -> stop number
  line?: LatLng[];
  depot?: LatLng;
  selected?: string | null;
  onSelect?: (id: string) => void;
  picking?: boolean;
  onPick?: (p: LatLng) => void;
  onDepot?: (p: LatLng) => void;
  pin?: LatLng | null;
};

// Icons are cached so Leaflet keeps the same element, and keyboard focus stays on it.
const icons = new Map<string, L.DivIcon>();
function icon(kind: string, text: string, label = "") {
  const key = `${kind}|${text}|${label}`;
  if (!icons.has(key))
    icons.set(key, L.divIcon({ className: "", iconSize: [44, 44], html: `<div class="pin ${kind && `pin-${kind}`}"><b aria-hidden="true">${text}</b><span class="sr-only">${label}</span></div>` }));
  return icons.get(key)!;
}
const HOME = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"><path d="M4 11l8-7 8 7v9H4z"/></svg>';

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Follow({ to }: { to?: LatLng | null }) {
  const map = useMap();
  const [lat, lng] = to ?? [null, null];
  useEffect(() => {
    if (lat !== null && lng !== null) map.panTo([lat, lng], { animate: !calm() });
  }, [map, lat, lng]);
  return null;
}

function ResetView({ bounds, label }: { bounds: L.LatLngBounds; label: string }) {
  const map = useMap();
  return <button className="map-reset" onClick={() => map.fitBounds(bounds, { padding: [18, 18], animate: !calm() })}>{label}</button>;
}

function Pick({ onPick }: { onPick: (p: LatLng) => void }) {
  const map = useMapEvents({
    click: (e) => onPick([e.latlng.lat, e.latlng.lng]),
    keypress: (e) => {
      if (e.originalEvent.key !== "Enter" || e.originalEvent.target !== map.getContainer()) return;
      const c = map.getCenter();
      onPick([c.lat, c.lng]);
    },
  });
  return null;
}

export default function CityMap({ city, t, heaps = [], planned, line, depot, selected, onSelect, picking, onPick, onDepot, pin }: Props) {
  const bounds = useMemo(() => L.latLng(city.centre).toBounds(city.radius_m * 2), [city]);
  // everything except the loaded area, so the eye stays on the streets we can plan for
  const outside = useMemo((): [number, number][][] => {
    const s = bounds.getSouth(), n = bounds.getNorth(), w = bounds.getWest(), e = bounds.getEast();
    return [[[s - 1, w - 1], [n + 1, w - 1], [n + 1, e + 1], [s - 1, e + 1]], [[s, w], [n, w], [n, e], [s, e]]];
  }, [bounds]);
  const still = useMemo(calm, []);
  const chosen = heaps.find((h) => h.id === selected);

  return (
    <MapContainer key={city.key} bounds={bounds} boundsOptions={{ padding: [0, 0] }} zoomSnap={0.5} zoomControl={false} zoomAnimation={!still} fadeAnimation={!still} markerZoomAnimation={!still} className="h-full w-full">
      <TileLayer
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      />
      <ZoomControl key={t.zoomIn} position="bottomleft" zoomInTitle={t.zoomIn} zoomOutTitle={t.zoomOut} />
      <ResetView bounds={bounds} label={t.cities.kanpur === "Kanpur" ? "↗ Reset view" : "↗ नक्शा रीसेट"} />
      <Follow to={pin ?? (chosen && [chosen.lat, chosen.lng])} />
      {picking && onPick && <Pick onPick={onPick} />}
      <Polygon positions={outside} pathOptions={{ stroke: false, fillColor: "#f5f0e9", fillOpacity: 0.62, interactive: false }} />
      <Rectangle bounds={bounds} pathOptions={{ color: "#526271", weight: 1.5, opacity: 0.5, dashArray: "4 8", fill: false, interactive: false }} />
      <Polyline positions={city.waterways} pathOptions={{ color: "#2789b1", opacity: 0.65, weight: 3, dashArray: "8 6", interactive: false }} />
      {line && line.length > 1 && (
        <>
          <Polyline positions={line} pathOptions={{ color: "#0d1c2a", opacity: 0.15, weight: 13, interactive: false }} />
          <Polyline positions={line} pathOptions={{ color: "#ffffff", weight: 9, interactive: false }} />
          <Polyline positions={line} pathOptions={{ color: "#0b7544", weight: 5, lineCap: "round", lineJoin: "round", interactive: false }} />
        </>
      )}
      {chosen && <CircleMarker center={[chosen.lat, chosen.lng]} radius={21} pathOptions={{ color: "#fa6420", weight: 4, fill: false, interactive: false }} />}
      {heaps.map((h, i) => {
        const stop = planned?.get(h.id);
        const label = `${t.heap(i + 1)}, ${t.score} ${h.score}/100, ${stop ? t.stopNo(stop) : t.notInPlan}`;
        return (
          <Marker
            key={h.id}
            position={[h.lat, h.lng]}
            icon={icon(stop ? "planned" : "", `${i + 1}`, label)}
            zIndexOffset={(h.id === selected ? 5000 : 0) + (heaps.length - i) * 10}
            eventHandlers={{ click: () => (picking && onPick ? onPick([h.lat, h.lng]) : onSelect?.(h.id)) }}
          ><Tooltip direction="top" offset={[0, -16]}>{label}{h.near && <><br />{h.near}</>}</Tooltip></Marker>
        );
      })}
      {depot && (
        <Marker
          position={depot}
          icon={icon("depot", HOME, t.legendDepot)}
          title={t.legendDepot}
          draggable={!!onDepot}
          zIndexOffset={-500}
          eventHandlers={{
            dragend: (e) => {
              const m = e.target as L.Marker, p = m.getLatLng();
              m.setLatLng(depot); // the parent decides: a place outside the area is refused
              onDepot?.([p.lat, p.lng]);
            },
          }}
        />
      )}
      {pin && <Marker position={pin} icon={icon("new", "!", t.placed)} />}
    </MapContainer>
  );
}
