"use client";

import { useEffect, useState } from "react";

// Shown once per browser tab/session (not every page view) — a modal
// re-appearing on every visit within the same browsing session would be
// more annoying than promotional. A new session (new tab, or sessionStorage
// cleared) sees it again, which is fine since the presale is short-lived.
const SESSION_KEY = "supatida_presale_popup_dismissed";

function formatThaiDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "long" }).format(d);
}

export default function CustomRingsPresalePopup({
  title,
  message,
  percent,
  startsAt,
  endsAt,
}: {
  title: string;
  message: string;
  percent: number;
  startsAt: string;
  endsAt: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SESSION_KEY) === "1") return;
    } catch {}
    setOpen(true);
  }, []);

  function dismiss() {
    setOpen(false);
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {}
  }

  if (!open) return null;

  const startLabel = formatThaiDate(startsAt);
  const endLabel = formatThaiDate(endsAt);
  const dateLabel = startLabel && endLabel ? `${startLabel} – ${endLabel}` : startLabel || endLabel;

  return (
    <div
      onClick={dismiss}
      className="fixed inset-0 flex items-center justify-center p-4"
      style={{ zIndex: 70, backgroundColor: "rgba(20,20,19,0.6)" }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm p-7 text-center"
        style={{ backgroundColor: "var(--ivory)", border: "1px solid var(--border)" }}
      >
        <button
          type="button"
          onClick={dismiss}
          aria-label="ปิด"
          className="absolute top-3 right-3 text-lg leading-none px-1"
          style={{ color: "var(--muted)" }}
        >
          ✕
        </button>

        <p className="text-xs tracking-[0.3em] uppercase font-sans mb-3" style={{ color: "var(--gold)" }}>
          The Wish Note
        </p>
        <h3 className="text-2xl mb-2" style={{ color: "#C0392B" }}>{title}</h3>
        <p className="text-4xl font-sans font-light mb-3" style={{ color: "var(--charcoal)" }}>
          -{percent}%
        </p>
        {message && (
          <p className="text-sm font-sans leading-relaxed mb-4" style={{ color: "var(--charcoal)" }}>
            {message}
          </p>
        )}
        {dateLabel && (
          <p className="text-xs font-sans mb-5" style={{ color: "var(--muted)" }}>{dateLabel} เท่านั้น</p>
        )}
        <button
          type="button"
          onClick={dismiss}
          className="w-full py-3 text-xs tracking-widest uppercase font-sans transition-opacity hover:opacity-80"
          style={{ backgroundColor: "var(--charcoal)", color: "var(--gold-light)" }}
        >
          เลือกแหวนเลย
        </button>
      </div>
    </div>
  );
}
