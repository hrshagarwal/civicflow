"use client";

import { useState } from "react";
import type { Strings } from "@/lib/strings";
import type { EditError } from "@/lib/team";
import Modal from "./Modal";

type Props = { t: Strings; first: EditError | null; onClose: () => void; onCode: (code: string) => Promise<EditError | null> };

/** Asks for the crew code. It is kept in memory only, until the page closes. */
export default function CrewDialog({ t, first, onClose, onCode }: Props) {
  const [code, setCode] = useState("");
  const [error, setError] = useState(first);
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={t.crewTitle} closeLabel={t.close} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!code.trim() || busy) return;
          setBusy(true);
          setError(await onCode(code.trim()));
          setBusy(false);
        }}
      >
        <p>{t.crewWhy}</p>
        <label htmlFor="crew" className="font-semibold">{t.crewLabel}</label>
        <input id="crew" type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} aria-describedby="crew-note" className="min-h-12 rounded-xl border border-soft px-3" />
        {error && <p role="alert" className="text-high">{t.editErrors[error]}</p>}
        <button type="submit" aria-disabled={!code.trim() || busy} className="min-h-12 rounded-xl bg-brand px-4 font-bold text-white aria-disabled:bg-rule aria-disabled:text-ink">{t.crewGo}</button>
        <p id="crew-note" className="text-sm text-soft">{t.crewNote}</p>
      </form>
    </Modal>
  );
}
