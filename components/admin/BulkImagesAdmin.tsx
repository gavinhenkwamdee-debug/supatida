"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { Product } from "@/lib/db";

const MAX_SLOTS = 5;
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];

// Same resize-then-reencode step ProductForm.tsx's ImageSlot already does
// before every single-image upload — without it, an original camera/studio
// photo (often several MB) can exceed the platform's request-body size
// limit and fail with no useful error message. Keeping this identical (not
// just "similar") means a photo that uploads fine one-by-one in the normal
// product form also uploads fine here.
async function compressImage(file: File): Promise<File> {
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
      canvas.toBlob((blob) => {
        resolve(new File([blob!], file.name, { type: "image/jpeg" }));
      }, "image/jpeg", 0.85);
    };
    img.src = url;
  });
}

function normalizeCode(s: string): string {
  return s.trim().toUpperCase();
}

function stripExt(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx > 0 ? filename.slice(0, idx) : filename;
}

// A product code can itself end in digits/hyphens (e.g. "SP-1023"), so a
// trailing "-2"/"_2"/" (2)" is only ever treated as a multi-photo sequence
// number when stripping it reveals an ACTUAL matching code — otherwise the
// whole filename is tried as-is, never guessed at.
const SEQUENCE_SUFFIX = /^(.*?)[\s_-]+\(?(\d{1,2})\)?$/;

function matchFilename(
  filename: string,
  codeMap: Map<string, Product>
): { product?: Product; suffix: number } {
  const base = stripExt(filename);
  const direct = codeMap.get(normalizeCode(base));
  if (direct) return { product: direct, suffix: 0 };

  const m = base.match(SEQUENCE_SUFFIX);
  if (m) {
    const product = codeMap.get(normalizeCode(m[1]));
    if (product) return { product, suffix: parseInt(m[2], 10) };
  }
  return { suffix: 0 };
}

interface Row {
  id: string;
  file: File;
  previewUrl: string;
  product?: Product;
  slot?: number;
  reason?: string;
  selected: boolean;
  status: "idle" | "uploading" | "done" | "error";
  error?: string;
}

// Matches each dropped file to a product by its "Product Code" specification
// (stripping the extension and, when needed, a trailing sequence number like
// "-2" for a product's 2nd/3rd photo), then assigns it the product's next
// empty image slot — never overwrites a slot that already has a photo.
function buildRows(files: File[], products: Product[]): Row[] {
  const codeMap = new Map<string, Product>();
  for (const p of products) {
    const code = p.specifications?.["Product Code"];
    if (code) codeMap.set(normalizeCode(code), p);
  }

  const matched = files.map((file) => ({ file, ...matchFilename(file.name, codeMap) }));

  // Multiple files can match the same product in one batch (e.g. "-1"/"-2"
  // photos) — group and sort by sequence number so they fill slots in the
  // order the admin named them, not drop order.
  const byProduct = new Map<number, typeof matched>();
  for (const m of matched) {
    if (!m.product) continue;
    const arr = byProduct.get(m.product.id) ?? [];
    arr.push(m);
    byProduct.set(m.product.id, arr);
  }
  for (const arr of byProduct.values()) {
    arr.sort((a, b) => a.suffix - b.suffix || a.file.name.localeCompare(b.file.name));
  }

  const claimedSlots = new Map<number, Set<number>>();
  const rows: Row[] = [];

  for (const product of byProduct.keys()) {
    const group = byProduct.get(product)!;
    const p = group[0].product!;
    const existing = p.images || [];
    const claimed = claimedSlots.get(p.id) ?? new Set<number>();

    for (const m of group) {
      const id = `${m.file.name}-${rows.length}`;
      const previewUrl = URL.createObjectURL(m.file);

      if (!ALLOWED_TYPES.includes(m.file.type)) {
        rows.push({ id, file: m.file, previewUrl, product: p, selected: false, status: "idle", reason: "ไฟล์ไม่ใช่ JPEG/PNG/WebP/AVIF" });
        continue;
      }
      if (m.file.size > MAX_FILE_SIZE) {
        rows.push({ id, file: m.file, previewUrl, product: p, selected: false, status: "idle", reason: "ไฟล์เกิน 8 MB" });
        continue;
      }

      let slot: number | undefined;
      for (let i = 0; i < MAX_SLOTS; i++) {
        if (!existing[i] && !claimed.has(i)) { slot = i; break; }
      }
      if (slot === undefined) {
        rows.push({ id, file: m.file, previewUrl, product: p, selected: false, status: "idle", reason: `"${p.name}" มีรูปครบ ${MAX_SLOTS} ช่องแล้ว` });
        continue;
      }
      claimed.add(slot);
      rows.push({ id, file: m.file, previewUrl, product: p, slot, selected: true, status: "idle" });
    }
    claimedSlots.set(p.id, claimed);
  }

  // Unmatched files last, so matched rows are what the admin sees first.
  for (const m of matched) {
    if (m.product) continue;
    const id = `${m.file.name}-${rows.length}`;
    rows.push({
      id,
      file: m.file,
      previewUrl: URL.createObjectURL(m.file),
      selected: false,
      status: "idle",
      reason: "ไม่พบสินค้าที่มี Product Code ตรงกับชื่อไฟล์นี้",
    });
  }

  return rows;
}

const labelStyle = { color: "var(--muted)" };

export default function BulkImagesAdmin({ products }: { products: Product[] }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [uploading, setUploading] = useState(false);
  // Tracks only the CURRENT batch's object URLs, separately from `rows` state
  // — rows gets replaced on every checkbox toggle/status update (new array,
  // same preview URLs), so an effect keyed on `rows` would revoke URLs still
  // in use by the very re-render it just produced. This only changes when a
  // genuinely new batch of files is dropped.
  const objectUrlsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      for (const url of objectUrlsRef.current) URL.revokeObjectURL(url);
    };
  }, []);

  function handleFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    for (const url of objectUrlsRef.current) URL.revokeObjectURL(url);
    const newRows = buildRows(files, products);
    objectUrlsRef.current = newRows.map((r) => r.previewUrl);
    setRows(newRows);
  }

  function toggleRow(id: string) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, selected: !r.selected } : r)));
  }

  const selectedCount = rows.filter((r) => r.selected).length;

  async function handleUploadAll() {
    setUploading(true);
    for (const row of rows) {
      if (!row.selected || row.status !== "idle" || !row.product || row.slot === undefined) continue;
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "uploading" } : r)));
      try {
        const compressed = await compressImage(row.file);
        const formData = new FormData();
        formData.append("file", compressed);
        formData.append("productId", String(row.product.id));
        formData.append("slot", String(row.slot));
        const res = await fetch("/api/upload", { method: "POST", body: formData });
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          throw new Error(data?.error || `Upload failed (${res.status})`);
        }
        setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: "done" } : r)));
      } catch (e) {
        setRows((prev) =>
          prev.map((r) => (r.id === row.id ? { ...r, status: "error", error: e instanceof Error ? e.message : "Upload failed" } : r))
        );
      }
    }
    setUploading(false);
  }

  const doneCount = rows.filter((r) => r.status === "done").length;
  const errorCount = rows.filter((r) => r.status === "error").length;

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <Link href="/admin" className="text-xs tracking-widest uppercase font-sans" style={labelStyle}>
          ← Dashboard
        </Link>
        <span style={{ color: "var(--border)" }}>/</span>
        <span className="text-xs tracking-widest uppercase font-sans" style={{ color: "var(--charcoal)" }}>
          Bulk Images
        </span>
      </div>

      <h2 className="text-xl tracking-wider mb-2" style={{ color: "var(--charcoal)" }}>
        อัปโหลดรูปตามรหัสสินค้า
      </h2>
      <p className="text-sm font-sans mb-6" style={labelStyle}>
        ตั้งชื่อไฟล์รูปให้ตรงกับ <strong>Product Code</strong> ของสินค้า (เช่น <code>SP1023.jpg</code>) — ถ้าสินค้าหนึ่งมีหลายรูป
        ใส่เลขลำดับต่อท้ายได้ เช่น <code>SP1023-1.jpg</code>, <code>SP1023-2.jpg</code> ระบบจะจับคู่ให้อัตโนมัติ
      </p>

      <div
        className="bg-white p-10 text-center mb-6"
        style={{ border: "2px dashed var(--border)" }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          if (e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
        }}
      >
        <div className="text-4xl mb-4">🖼️</div>
        <p className="text-sm font-sans mb-1" style={{ color: "var(--charcoal)" }}>
          ลากไฟล์รูปหลายไฟล์มาวางที่นี่ หรือ
        </p>
        <button
          onClick={() => fileRef.current?.click()}
          className="mt-3 px-8 py-3 text-xs tracking-widest uppercase font-sans transition-opacity"
          style={{ backgroundColor: "var(--charcoal)", color: "var(--gold-light)" }}
        >
          เลือกไฟล์รูป
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => { if (e.target.files) handleFiles(e.target.files); e.target.value = ""; }}
        />
      </div>

      {rows.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <span className="text-xs font-sans" style={labelStyle}>
              จับคู่ได้ {rows.filter((r) => r.product && r.slot !== undefined).length} / {rows.length} ไฟล์ · เลือกอัปโหลด {selectedCount} ไฟล์
            </span>
            <button
              onClick={handleUploadAll}
              disabled={uploading || selectedCount === 0}
              className="px-6 py-2.5 text-xs tracking-widest uppercase font-sans transition-opacity disabled:opacity-50"
              style={{ backgroundColor: "var(--charcoal)", color: "var(--gold-light)" }}
            >
              {uploading ? "กำลังอัปโหลด…" : `อัปโหลด ${selectedCount} รายการ`}
            </button>
          </div>

          {(doneCount > 0 || errorCount > 0) && !uploading && (
            <p className="text-xs font-sans mb-4" style={{ color: errorCount > 0 ? "#C0392B" : "var(--gold-dark)" }}>
              อัปโหลดสำเร็จ {doneCount} รายการ{errorCount > 0 ? ` · ล้มเหลว ${errorCount} รายการ` : ""}
            </p>
          )}

          <div className="bg-white overflow-x-auto" style={{ border: "1px solid var(--border)" }}>
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)", backgroundColor: "#FAF8F4" }}>
                  <th className="w-10 px-4 py-3"></th>
                  <th className="w-16 px-2 py-3"></th>
                  {["ไฟล์", "สินค้าที่จับคู่", "ช่องรูป", "สถานะ"].map((h) => (
                    <th key={h} className="text-left px-4 py-3 text-xs tracking-widest uppercase font-sans" style={labelStyle}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} style={{ borderBottom: "1px solid var(--border)", opacity: row.product && row.slot !== undefined ? 1 : 0.5 }}>
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        disabled={!row.product || row.slot === undefined || row.status !== "idle"}
                        onChange={() => toggleRow(row.id)}
                        className="w-4 h-4 cursor-pointer"
                        style={{ accentColor: "var(--gold)" }}
                      />
                    </td>
                    <td className="px-2 py-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={row.previewUrl} alt="" className="w-12 h-12 object-cover" style={{ border: "1px solid var(--border)" }} />
                    </td>
                    <td className="px-4 py-3 text-xs font-sans" style={labelStyle}>{row.file.name}</td>
                    <td className="px-4 py-3 text-xs font-sans" style={{ color: "var(--charcoal)" }}>
                      {row.product ? `#${row.product.id} · ${row.product.name}` : <span style={{ color: "#C0392B" }}>{row.reason}</span>}
                    </td>
                    <td className="px-4 py-3 text-xs font-sans" style={labelStyle}>
                      {row.slot !== undefined ? `Slot ${row.slot + 1}` : row.product ? <span style={{ color: "#C0392B" }}>{row.reason}</span> : "-"}
                    </td>
                    <td className="px-4 py-3 text-xs font-sans" style={labelStyle}>
                      {row.status === "idle" && "-"}
                      {row.status === "uploading" && "กำลังอัปโหลด…"}
                      {row.status === "done" && <span style={{ color: "var(--gold-dark)" }}>สำเร็จ</span>}
                      {row.status === "error" && <span style={{ color: "#C0392B" }}>{row.error}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
