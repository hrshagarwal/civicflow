"use client";

import { useState } from "react";
import type { AfterCheck } from "@/lib/heaps";
import type { Strings } from "@/lib/strings";
import Modal from "./Modal";
import PhotoCheck, { type Checked } from "./PhotoCheck";

type Props = { t: Strings; title: string; shared: boolean; onClose: () => void; onClear: (check: AfterCheck, after?: string) => void };

/** Ask for an after-photo. No heap found clears it; a heap still seen needs a person to decide. */
export default function ClearDialog({ t, title, shared, onClose, onClear }: Props) {
  const [photo, setPhoto] = useState<Checked | null>(null);
  const seen = photo?.state === "done" && photo.boxes.length > 0, failed = photo?.state === "failed";
  return (
    <Modal
      title={t.clearTitle} closeLabel={t.close} onClose={onClose}
      foot={
        <div className="flex flex-col gap-2">
          {(seen || failed) && (
            <button onClick={() => onClear(seen ? "seen" : "unchecked", photo.thumb)} className="min-h-12 rounded-xl bg-brand px-4 py-2 font-bold text-white">{seen ? t.confirmClear : t.clearWithPhoto}</button>
          )}
          <button onClick={() => onClear("no-photo")} className="min-h-11 rounded-xl border border-rule px-4 py-2 font-semibold">{t.clearNoPhoto}</button>
        </div>
      }
    >
      <p><b>{title}</b><br />{t.clearAsk}</p>
      <PhotoCheck
        t={t} say={(c) => (c.state === "busy" ? t.checking.split("…")[0] + "…" : c.state === "failed" ? t.clearFailed : c.boxes.length ? t.stillSeen : "")}
        onCheck={(c) => { setPhoto(c); if (c.state === "done" && !c.boxes.length) onClear("none", c.thumb); }}
      />
      <p className="text-sm text-soft">{shared ? t.clearShared : t.photoKept}</p>
    </Modal>
  );
}
