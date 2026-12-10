"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { CustomRing, CustomRingDetail } from "@/lib/customRings";
import type { CustomRingsBannerConfig } from "@/lib/custom-rings-banner-config";
import type { BlessingCeremonyConfig } from "@/lib/blessing-ceremony-config";
import type { CustomRingsPresaleConfig } from "@/lib/custom-rings-presale-config";
import { CATEGORY_LABEL, MEANINGS_BY_CATEGORY, MEANING_PRICE, type MeaningCategory } from "@/lib/gemstoneMeanings";

const THB = (n: number) =>
  new Intl.NumberFormat("th-TH", { style: "currency", currency: "THB", maximumFractionDigits: 0 }).format(n);

async function compressBannerImage(file: File): Promise<File> {
  return new Promise((resolve) => {
    const img = new window.Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const MAX = 1800;
      let { width, height } = img;
      if (width > MAX || height > MAX) {
        if (width > height) { height = Math.round((height * MAX) / width); width = MAX; }
        else { width = Math.round((width * MAX) / height); height = MAX; }
      }
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      canvas.toBlob(
        (blob) => resolve(new File([blob!], file.name, { type: "image/jpeg" })),
        "image/jpeg",
        0.85
      );
    };
    img.src = url;
  });
}

// The banner photo behind "ออกแบบแหวนของคุณเอง" on /thewishnote — a single
// image, not a slideshow like the homepage Hero Banner, so its own small
// section here instead of a separate admin page.
function CustomRingsBannerAdmin() {
  const [imageUrl, setImageUrl] = useState("");
  const [hideOverlayText, setHideOverlayText] = useState(false);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    fetch("/api/settings/custom-rings-banner")
      .then((r) => r.json())
      .then((d: CustomRingsBannerConfig) => {
        setImageUrl(d.imageUrl || "");
        setHideOverlayText(Boolean(d.hideOverlayText));
        setLoading(false);
      });
  }, []);

  async function save(next: { imageUrl: string; hideOverlayText: boolean }) {
    setImageUrl(next.imageUrl);
    setHideOverlayText(next.hideOverlayText);
    await fetch("/api/settings/custom-rings-banner", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(next),
    });
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const compressed = await compressBannerImage(file);
      const formData = new FormData();
      formData.append("file", compressed);
      const res = await fetch("/api/upload-custom-ring", { method: "POST", body: formData });
      const data = await res.json();
      if (res.ok) await save({ imageUrl: data.url, hideOverlayText });
      else alert(data.error || "อัพโหลดไม่สำเร็จ");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  if (loading) return null;

  return (
    <div className="bg-white p-6 mb-6" style={{ border: "1px solid var(--border)" }}>
      <h2 className="text-sm tracking-wide mb-1" style={{ color: "var(--charcoal)" }}>Banner หน้ารวมแหวน</h2>
      <p className="text-xs font-sans mb-4" style={{ color: "var(--muted)" }}>
        รูปภาพด้านบนสุดของหน้า &ldquo;ออกแบบแหวนของคุณเอง&rdquo; — ถ้าไม่ใส่รูปจะใช้พื้นหลังไล่สีทองแทน แนะนำรูปแนวกว้าง (เช่น 2100×900px)
      </p>

      {imageUrl ? (
        <div className="relative mb-3 overflow-hidden" style={{ aspectRatio: "21/9", backgroundColor: "var(--img-bg)", border: "1px solid var(--border)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={imageUrl} alt="" className="w-full h-full object-cover" />
        </div>
      ) : null}

      <div className="flex gap-3 mb-3">
        <label
          className="px-4 py-2.5 text-xs tracking-widest uppercase font-sans cursor-pointer transition-opacity hover:opacity-80"
          style={{ border: "1px solid var(--charcoal)", color: "var(--charcoal)" }}
        >
          {uploading ? "กำลังอัพโหลด…" : imageUrl ? "เปลี่ยนรูป" : "+ อัพโหลดรูป Banner"}
          <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} disabled={uploading} />
        </label>
        {imageUrl && (
          <button
            type="button"
            onClick={() => save({ imageUrl: "", hideOverlayText })}
            className="px-4 py-2.5 text-xs tracking-widest uppercase font-sans"
            style={{ border: "1px solid #C0392B", color: "#C0392B" }}
          >
            ลบรูป
          </button>
        )}
      </div>

      <label className="flex items-start gap-2 text-xs font-sans cursor-pointer" style={{ color: "var(--charcoal)" }}>
        <input
          type="checkbox"
          checked={hideOverlayText}
          onChange={(e) => save({ imageUrl, hideOverlayText: e.target.checked })}
          className="mt-0.5"
        />
        <span>
          รูปนี้มีข้อความอยู่ในรูปแล้ว (ซ่อนหัวข้อ/คำโปรยที่เว็บเขียนทับให้อัตโนมัติ)
          <br />
          <span style={{ color: "var(--muted)" }}>ติ๊กถ้ารูป banner เป็นกราฟิกสำเร็จที่มีตัวหนังสือในภาพอยู่แล้ว ไม่งั้นข้อความจะทับกัน</span>
        </span>
      </label>
    </div>
  );
}

// A free, site-wide add-on for every ring (one toggle, not per-ring like
// lib/customRings.ts groups) — a customer can ask to have their finished
// ring blessed, which collects name/surname/birth date/birth time. The
// note is admin-editable since the officiant or schedule can change.
function BlessingCeremonyAdmin() {
  const [enabled, setEnabled] = useState(false);
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/settings/blessing-ceremony")
      .then((r) => r.json())
      .then((d: BlessingCeremonyConfig) => {
        setEnabled(Boolean(d.enabled));
        setNote(d.note || "");
        setLoading(false);
      });
  }, []);

  async function save(next: { enabled: boolean; note: string }) {
    setEnabled(next.enabled);
    setNote(next.note);
    setSaving(true);
    try {
      await fetch("/api/settings/blessing-ceremony", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
    } finally {
      setSaving(false);
    }
  }

  if (loading) return null;

  return (
    <div className="bg-white p-6 mb-6" style={{ border: "1px solid var(--border)" }}>
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-sm tracking-wide" style={{ color: "var(--charcoal)" }}>พิธีเสริมสิริมงคล</h2>
        <button
          type="button"
          onClick={() => save({ enabled: !enabled, note })}
          className="relative w-14 h-7 rounded-full transition-colors duration-200 flex-shrink-0"
          style={{ backgroundColor: enabled ? "var(--charcoal)" : "#D1D5DB" }}
          aria-pressed={enabled}
        >
          <span
            className="absolute top-1 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200"
            style={{ left: enabled ? "30px" : "4px" }}
          />
        </button>
      </div>
      <p className="text-xs font-sans mb-4" style={{ color: "var(--muted)" }}>
        เปิดแล้วลูกค้าจะติ๊ก &ldquo;ต้องการทำพิธีเสริมสิริมงคล&rdquo; ในหน้าออกแบบแหวนได้ (กรอกชื่อ นามสกุล
        วันเกิด เวลาเกิด) ไม่มีค่าใช้จ่ายเพิ่ม ใช้ได้กับแหวนทุกแบบ
      </p>
      <label className="text-xs font-sans block mb-1" style={{ color: "var(--muted)" }}>
        ข้อความอธิบาย (โชว์ใต้ checkbox ในหน้าออกแบบแหวน)
      </label>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onBlur={() => save({ enabled, note })}
        rows={2}
        className="w-full px-3 py-2 text-sm font-sans outline-none resize-none"
        style={{ border: "1px solid var(--border)", color: "var(--charcoal)" }}
      />
      {saving && <p className="text-xs font-sans mt-1" style={{ color: "var(--muted)" }}>กำลังบันทึก…</p>}
    </div>
  );
}

// <input type="datetime-local"> wants/returns local wall-clock time with no
// timezone — Date's getters/setters already work in the browser's local
// timezone, so round-tripping through them is all that's needed. Same
// helper as Campaign1111Admin.tsx's endsAt field.
function toDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// A short, date-bounded discount on every custom ring — separate from the
// 11.11 campaign (that one covers the regular product catalog) and from the
// blessing ceremony (that's free, this has a price). "Live" is computed
// from enabled + the two dates (isPresaleLive in
// lib/custom-rings-presale-config.ts), not a simple on/off, so it starts
// and ends on its own with no action needed at either edge — same pattern
// as the 11.11 campaign's auto-expiring endsAt.
function CustomRingsPresaleAdmin() {
  const [config, setConfig] = useState<CustomRingsPresaleConfig | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/settings/custom-rings-presale")
      .then((r) => r.json())
      .then((d: CustomRingsPresaleConfig) => setConfig(d));
  }, []);

  async function save(next: CustomRingsPresaleConfig) {
    setConfig(next);
    setSaving(true);
    try {
      await fetch("/api/settings/custom-rings-presale", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
    } finally {
      setSaving(false);
    }
  }

  if (!config) return null;

  return (
    <div className="bg-white p-6 mb-6" style={{ border: "1px solid var(--border)" }}>
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-sm tracking-wide" style={{ color: "var(--charcoal)" }}>พรีเซล Custom Ring</h2>
        <button
          type="button"
          onClick={() => save({ ...config, enabled: !config.enabled })}
          className="relative w-14 h-7 rounded-full transition-colors duration-200 flex-shrink-0"
          style={{ backgroundColor: config.enabled ? "#C0392B" : "#D1D5DB" }}
          aria-pressed={config.enabled}
        >
          <span
            className="absolute top-1 w-5 h-5 bg-white rounded-full shadow transition-transform duration-200"
            style={{ left: config.enabled ? "30px" : "4px" }}
          />
        </button>
      </div>
      <p className="text-xs font-sans mb-4" style={{ color: "var(--muted)" }}>
        ลดราคาแหวนคัสตอมทุกแบบตามช่วงวันที่กำหนด (คิดจากราคารวมที่ลูกค้าปรับแต่งแล้ว) — เริ่มและจบเองอัตโนมัติตามวันที่ ไม่ต้องมาปิดเอง
      </p>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className="text-xs font-sans block mb-1" style={{ color: "var(--muted)" }}>ลด (%)</label>
          <input
            type="number"
            min={0}
            max={100}
            step={1}
            value={config.percent}
            onChange={(e) => setConfig({ ...config, percent: Number(e.target.value) })}
            onBlur={() => save(config)}
            className="w-full px-3 py-2 text-sm font-sans outline-none"
            style={{ border: "1px solid var(--border)", color: "var(--charcoal)" }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 mb-3">
        <div>
          <label className="text-xs font-sans block mb-1" style={{ color: "var(--muted)" }}>เริ่มวันที่</label>
          <input
            type="datetime-local"
            value={toDatetimeLocal(config.startsAt)}
            onChange={(e) => {
              if (!e.target.value) { save({ ...config, startsAt: "" }); return; }
              const d = new Date(e.target.value);
              if (!Number.isNaN(d.getTime())) save({ ...config, startsAt: d.toISOString() });
            }}
            className="w-full px-3 py-2 text-sm font-sans outline-none"
            style={{ border: "1px solid var(--border)", color: "var(--charcoal)" }}
          />
        </div>
        <div>
          <label className="text-xs font-sans block mb-1" style={{ color: "var(--muted)" }}>ถึงวันที่</label>
          <input
            type="datetime-local"
            value={toDatetimeLocal(config.endsAt)}
            onChange={(e) => {
              if (!e.target.value) { save({ ...config, endsAt: "" }); return; }
              const d = new Date(e.target.value);
              if (!Number.isNaN(d.getTime())) save({ ...config, endsAt: d.toISOString() });
            }}
            className="w-full px-3 py-2 text-sm font-sans outline-none"
            style={{ border: "1px solid var(--border)", color: "var(--charcoal)" }}
          />
        </div>
      </div>

      <label className="text-xs font-sans block mb-1" style={{ color: "var(--muted)" }}>หัวข้อ Popup</label>
      <input
        value={config.bannerTitle}
        onChange={(e) => setConfig({ ...config, bannerTitle: e.target.value })}
        onBlur={() => save(config)}
        className="w-full px-3 py-2 text-sm font-sans outline-none mb-3"
        style={{ border: "1px solid var(--border)", color: "var(--charcoal)" }}
      />
      <label className="text-xs font-sans block mb-1" style={{ color: "var(--muted)" }}>ข้อความ Popup</label>
      <textarea
        value={config.bannerMessage}
        onChange={(e) => setConfig({ ...config, bannerMessage: e.target.value })}
        onBlur={() => save(config)}
        rows={2}
        className="w-full px-3 py-2 text-sm font-sans outline-none resize-none"
        style={{ border: "1px solid var(--border)", color: "var(--charcoal)" }}
      />
      {saving && <p className="text-xs font-sans mt-1" style={{ color: "var(--muted)" }}>กำลังบันทึก…</p>}
    </div>
  );
}

const MEANING_CATEGORIES: MeaningCategory[] = ["wish", "strength", "balance"];

// The shared gem-price list (MEANING_PRICE in lib/gemstoneMeanings.ts) isn't
// set per ring like an ordinary choice — it's one number per gemstone,
// applied to the matching meaning-choice position across every ring at
// once. Shown here read-only (edit the table in code, not this form) with
// a button that pushes it out everywhere via
// POST /api/admin/custom-rings/apply-gem-prices.
function GemPriceTableAdmin() {
  const [applying, setApplying] = useState(false);
  const [result, setResult] = useState<{ ringsUpdated: number; choicesUpdated: number; ringsChecked: number } | null>(null);
  const [error, setError] = useState("");

  async function apply() {
    if (!confirm("ปรับราคาพลอยตามตารางนี้ให้ทุกแหวนเลยไหม? จะทับค่าที่ตั้งไว้เดิมของตัวเลือกพลอย 6 อันแรกในแต่ละหมวด (WISH/STRENGTH/BALANCE) ทุกแบบแหวน")) return;
    setApplying(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("/api/admin/custom-rings/apply-gem-prices", { method: "POST" });
      if (!res.ok) throw new Error("ปรับราคาไม่สำเร็จ");
      setResult(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "ปรับราคาไม่สำเร็จ");
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="bg-white p-6 mb-6" style={{ border: "1px solid var(--border)" }}>
      <h2 className="text-sm tracking-wide mb-1" style={{ color: "var(--charcoal)" }}>ราคาพลอยตามความหมาย</h2>
      <p className="text-xs font-sans mb-4" style={{ color: "var(--muted)" }}>
        ราคาต่อพลอย 1 ชนิด ใช้ร่วมกันทุกแบบแหวน (ไม่ใช่ตั้งแยกรายแหวน) — กดปุ่มด้านล่างเพื่อปรับราคาที่ตั้งไว้ในทุกแหวนให้ตรงกับตารางนี้
      </p>
      <div className="space-y-4 mb-4">
        {MEANING_CATEGORIES.map((cat) => (
          <div key={cat}>
            <p className="text-xs tracking-widest uppercase font-sans mb-1.5" style={{ color: "var(--gold)" }}>{CATEGORY_LABEL[cat]}</p>
            <div className="space-y-1">
              {MEANINGS_BY_CATEGORY[cat].map((m) => (
                <div key={m.key} className="flex items-center justify-between py-1 text-xs font-sans" style={{ borderBottom: "1px solid var(--border)" }}>
                  <span style={{ color: "var(--charcoal)" }}>{m.gemstone} <span style={{ color: "var(--muted)" }}>· {m.labelTh}</span></span>
                  <span style={{ color: "var(--charcoal)" }}>{THB(MEANING_PRICE[m.key] ?? 0)}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={apply}
        disabled={applying}
        className="px-5 py-2.5 text-xs tracking-widest uppercase font-sans transition-opacity hover:opacity-80 disabled:opacity-50"
        style={{ backgroundColor: "var(--charcoal)", color: "var(--gold-light)" }}
      >
        {applying ? "กำลังปรับราคา…" : "ปรับราคาให้ทุกแหวนตามตารางนี้"}
      </button>
      {error && <p className="text-xs font-sans mt-2" style={{ color: "#C0392B" }}>{error}</p>}
      {result && (
        <p className="text-xs font-sans mt-2" style={{ color: "#2E7D32" }}>
          ✓ ปรับราคาแล้ว {result.choicesUpdated} ตัวเลือก ใน {result.ringsUpdated} แบบแหวน (เช็กทั้งหมด {result.ringsChecked} แบบ)
        </p>
      )}
    </div>
  );
}

export default function CustomRingsAdmin() {
  const router = useRouter();
  const [rings, setRings] = useState<CustomRing[]>([]);
  const [loading, setLoading] = useState(true);
  const [duplicatingId, setDuplicatingId] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/admin/custom-rings").then((r) => r.json()).then((d) => { setRings(d); setLoading(false); });
  }, []);

  async function handleDelete(ring: CustomRing) {
    if (!confirm(`ลบ "${ring.name}"? ไม่สามารถกู้คืนได้`)) return;
    const res = await fetch(`/api/admin/custom-rings/${ring.id}`, { method: "DELETE" });
    if (res.ok) setRings((prev) => prev.filter((r) => r.id !== ring.id));
    else alert("ลบไม่สำเร็จ");
  }

  // Copies the whole ring — groups, choices, images, hand-tuned overlay/swatch
  // positions included. Unlike product photos, /api/upload-custom-ring never
  // deletes the file a slot previously pointed at when it's replaced, so two
  // rings sharing an image URL after duplicating is safe.
  async function handleDuplicate(ring: CustomRing) {
    setDuplicatingId(ring.id);
    try {
      const detailRes = await fetch(`/api/admin/custom-rings/${ring.id}`);
      if (!detailRes.ok) throw new Error();
      const detail: CustomRingDetail = await detailRes.json();

      const createRes = await fetch("/api/admin/custom-rings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: `${detail.name} (copy)`, basePrice: detail.basePrice }),
      });
      if (!createRes.ok) throw new Error();
      const created = await createRes.json();

      const putRes = await fetch(`/api/admin/custom-rings/${created.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${detail.name} (copy)`,
          description: detail.description,
          basePrice: detail.basePrice,
          baseImage: detail.baseImage,
          enabled: detail.enabled,
          groups: detail.groups,
        }),
      });
      if (!putRes.ok) throw new Error();

      router.push(`/admin/custom-rings/${created.id}/edit`);
    } catch {
      alert("Duplicate ไม่สำเร็จ");
      setDuplicatingId(null);
    }
  }

  if (loading) return <div className="p-8 text-sm font-sans" style={{ color: "var(--muted)" }}>Loading…</div>;

  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl tracking-wider" style={{ color: "var(--charcoal)" }}>Custom Rings</h1>
          <p className="text-xs font-sans mt-1" style={{ color: "var(--muted)" }}>
            แหวนที่ลูกค้าสามารถออกแบบเองได้ — หน้าแยกต่างหาก ไม่ปนกับสินค้าทั่วไป
          </p>
        </div>
        <div className="flex gap-2">
          <a href="/admin" className="text-xs tracking-widest uppercase underline font-sans self-center" style={{ color: "var(--muted)" }}>
            ← Back
          </a>
          <Link href="/admin/custom-rings/new"
            className="px-5 py-2.5 text-xs tracking-widest uppercase transition-opacity hover:opacity-80 font-sans"
            style={{ backgroundColor: "var(--charcoal)", color: "var(--gold-light)" }}>
            + Add Ring
          </Link>
        </div>
      </div>

      <CustomRingsBannerAdmin />
      <CustomRingsPresaleAdmin />
      <BlessingCeremonyAdmin />
      <GemPriceTableAdmin />

      {rings.length === 0 ? (
        <div className="bg-white p-12 text-center" style={{ border: "1px solid var(--border)" }}>
          <p className="text-sm font-sans" style={{ color: "var(--muted)" }}>ยังไม่มีแหวนที่ปรับแต่งได้ — เพิ่มอันแรกได้เลย</p>
        </div>
      ) : (
        <div className="space-y-3">
          {rings.map((ring) => (
            <div key={ring.id} className="bg-white p-4 flex items-center gap-4" style={{ border: "1px solid var(--border)" }}>
              <div className="relative flex-shrink-0 overflow-hidden" style={{ width: 64, height: 64, backgroundColor: "var(--img-bg)" }}>
                {ring.baseImage && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={ring.baseImage} alt="" className="w-full h-full object-contain" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm tracking-wide" style={{ color: "var(--charcoal)" }}>{ring.name}</p>
                <p className="text-xs font-sans mt-0.5" style={{ color: "var(--muted)" }}>
                  {THB(ring.basePrice)} · {ring.enabled ? "เปิดใช้งาน" : "ปิดอยู่"}
                </p>
              </div>
              <div className="flex gap-3 flex-shrink-0">
                <Link href={`/thewishnote/${ring.id}`} target="_blank" className="text-xs tracking-wider uppercase underline" style={{ color: "var(--muted)" }}>View ↗</Link>
                <Link href={`/admin/custom-rings/${ring.id}/edit`} className="text-xs tracking-wider uppercase underline" style={{ color: "var(--gold-dark)" }}>Edit</Link>
                <button onClick={() => handleDuplicate(ring)} disabled={duplicatingId === ring.id} className="text-xs tracking-wider uppercase underline disabled:opacity-50" style={{ color: "var(--muted)" }}>
                  {duplicatingId === ring.id ? "Duplicating…" : "Duplicate"}
                </button>
                <button onClick={() => handleDelete(ring)} className="text-xs tracking-wider uppercase underline" style={{ color: "#C0392B" }}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
