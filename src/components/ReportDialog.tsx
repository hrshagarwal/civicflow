"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { inArea, type CityKey, type LatLng, type NewHeap } from "@/lib/heaps";
import { metres, type City } from "@/lib/planner";
import type { Strings } from "@/lib/strings";
import HeapFields, { type Fields } from "./HeapFields";
import Icon from "./Icon";
import Modal from "./Modal";
import PhotoCheck, { type Checked } from "./PhotoCheck";

const CityMap = dynamic(() => import("./CityMap"), { ssr: false });
type Place = { p: LatLng; accuracy?: number } | { error: "gpsDenied" | "gpsFailed" | "locating" } | { outside: number };

export default function ReportDialog({ city, t, notice, onClose, onSave }: { city: City; t: Strings; notice: string; onClose: () => void; onSave: (h: NewHeap) => void }) {
  const [shown, setShown] = useState(false); // the map needs an open dialog to measure itself
  const [photo, setPhoto] = useState<Checked | null>(null);
  const [sure, setSure] = useState(false);
  const [fields, setFields] = useState<Fields>({ size: null, days: null, water: null });
  const [place, setPlace] = useState<Place | null>(null);
  const gps = useRef(0); // a tap on the map cancels a GPS request still running

  const put = (p: LatLng, accuracy?: number) => {
    gps.current++;
    setPlace(inArea(city, p) ? { p, accuracy } : { outside: metres(city.centre, p) / 1000 });
  };
  const locate = () => {
    if (!navigator.geolocation) return setPlace({ error: "gpsFailed" });
    const id = ++gps.current;
    setPlace({ error: "locating" });
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => { if (gps.current === id) put([c.latitude, c.longitude], Math.round(c.accuracy)); },
      (e) => { if (gps.current === id) setPlace({ error: e.code === e.PERMISSION_DENIED ? "gpsDenied" : "gpsFailed" }); },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const { size, days, water } = fields;
  const pin = place && "p" in place ? place.p : null;
  const ready = !!photo?.thumb;
  const missing = [!ready && t.need.photo, !sure && t.need.confirm, !size && t.need.size, days === null && t.need.days, water === null && t.need.water, !pin && t.need.place].filter(Boolean);
  const save = () => {
    if (missing.length || !pin || !size || days === null || water === null) return;
    onSave({ lat: pin[0], lng: pin[1], size, days, water, before: photo?.thumb });
  };

  const say = (c: Checked) => c.state === "busy" ? t.checking : c.state === "failed" ? t.detectFailed
    : c.boxes.length ? t.found(c.boxes.length, Math.round(c.boxes[0].conf * 100)) : t.notFound;
  const area = `${t.areas[city.key as CityKey]}, ${t.cities[city.key as CityKey]}`;
  const placeText = !place ? t.orTap : "outside" in place ? t.outside(area, place.outside)
    : "error" in place ? (place.error === "locating" ? t.locating : t[place.error]) : place.accuracy ? t.accuracy(place.accuracy) : t.placed;

  return (
    <Modal
      title={t.report} closeLabel={t.close} onClose={onClose} onOpen={() => setShown(true)}
      foot={
        <>
          {missing.length > 0 && <p id="missing" className="mb-2 text-sm">{t.missing} {missing.join(", ")}</p>}
          <button onClick={save} aria-disabled={missing.length > 0} aria-describedby={missing.length ? "missing" : undefined} className="min-h-12 w-full rounded-xl bg-brand px-4 py-2 font-bold text-white aria-disabled:cursor-not-allowed aria-disabled:bg-rule aria-disabled:text-ink">
            {t.save}
          </button>
        </>
      }
    >
      <section>
        <h3 className="mb-2 font-bold">{t.photoStep}</h3>
        <PhotoCheck t={t} say={say} onCheck={(c) => { setPhoto(c); if (!c.thumb) setSure(false); }} />
        {ready && (
          <label className="mt-3 flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-rule px-3 py-2 font-semibold has-checked:border-brand">
            <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="h-6 w-6 shrink-0 accent-brand" />{t.confirm}
          </label>
        )}
        <p className="mt-2 text-sm text-soft">{t.photoKept}</p>
      </section>

      <HeapFields t={t} value={fields} onChange={setFields} />

      <section>
        <h3 className="mb-2 font-bold">{t.placeStep}</h3>
        <button onClick={locate} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-brand px-3 py-2 font-semibold text-brand"><Icon name="pin" />{t.useGps}</button>
        <p role="status" className={`my-2 ${place && "outside" in place ? "text-note" : ""}`}>{placeText}</p>
        <div className="picking h-64 overflow-hidden rounded-xl border border-rule">
          {shown && <CityMap city={city} t={t} picking onPick={put} pin={pin} />}
        </div>
        <p className="mt-2 hidden text-sm text-soft lg:block">{t.keyboardPick}</p>
      </section>
      <p className="text-sm text-soft">{notice}</p>
    </Modal>
  );
}
