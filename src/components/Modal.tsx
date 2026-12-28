"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Icon from "./Icon";

type Props = { title: string; closeLabel: string; onClose: () => void; canClose?: () => boolean; onOpen?: () => void; children: ReactNode; foot?: ReactNode };

/** Native dialog: focus stays inside and Esc closes it. Full screen on phones. */
export default function Modal({ title, closeLabel, onClose, canClose = () => true, onOpen, children, foot }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const opened = useRef(onOpen);
  useEffect(() => {
    if (!box.current?.open) box.current?.showModal();
    opened.current?.();
  }, []);
  return (
    <dialog
      ref={box} aria-labelledby="modal-title" onClose={onClose}
      onCancel={(e) => { if (e.target === box.current && !canClose()) e.preventDefault(); }}
      className="m-0 h-dvh max-h-none w-full max-w-none overscroll-contain bg-card text-ink backdrop:bg-black/60 sm:m-auto sm:h-fit sm:max-h-[92dvh] sm:max-w-xl sm:rounded-2xl sm:border sm:border-rule"
    >
      <div className="sticky top-0 z-[1100] flex items-center justify-between gap-2 border-b border-rule bg-card py-2 pl-4 pr-2">
        <h2 id="modal-title" className="text-xl font-extrabold">{title}</h2>
        <button onClick={() => { if (canClose()) box.current?.close(); }} aria-label={closeLabel} className="grid h-11 w-11 place-items-center rounded-xl hover:bg-paper"><Icon name="close" /></button>
      </div>
      <div className="flex flex-col gap-6 p-4">{children}</div>
      {foot && <div className="sticky bottom-0 z-[1100] border-t border-rule bg-card p-4">{foot}</div>}
    </dialog>
  );
}
