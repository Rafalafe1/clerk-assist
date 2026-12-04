// Uploaded original files: which kinds are kept and how each is served. Pure.
// The bytes live in the store and follow the same retention purge as the filing text.
import type { FileKind } from "./ingest/extract.js";

export interface OriginalInfo {
  kind: FileKind;
  size: number;
  /** True when the browser can show it in the page (PDF or image). Others are offered as a download. */
  previewable: boolean;
}

/** Pasted or plain text uploads are not kept: the filing text already is the original. */
export const KEPT_KINDS: readonly FileKind[] = ["pdf", "png", "jpeg", "tiff", "docx"];

export const PREVIEWABLE_KINDS: readonly FileKind[] = ["pdf", "png", "jpeg"];

export const ORIGINAL_MIME: Record<FileKind, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpeg: "image/jpeg",
  tiff: "image/tiff",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain; charset=utf-8",
};

export function keepOriginal(kind: FileKind | null): kind is FileKind {
  return kind != null && KEPT_KINDS.includes(kind);
}

export function originalInfo(kind: FileKind, size: number): OriginalInfo {
  return { kind, size, previewable: PREVIEWABLE_KINDS.includes(kind) };
}

/**
 * Headers for serving an original. The file came from a filer, so it runs with no scripts, no network, and
 * can be framed only by this app. Previewable kinds open inline; the rest download.
 */
export function originalHeaders(kind: FileKind, size: number, name: string): Record<string, string> {
  const inline = PREVIEWABLE_KINDS.includes(kind);
  // PDF viewers refuse to run in a sandboxed document, so PDFs get a locked-down policy without the sandbox flag.
  const csp = kind === "pdf" ? "default-src 'none'; frame-ancestors 'self'" : "default-src 'none'; img-src 'self'; frame-ancestors 'self'; sandbox";
  return {
    "Content-Type": ORIGINAL_MIME[kind],
    "Content-Length": String(size),
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${name.replace(/["\\\r\n]/g, "_")}"`,
    "Content-Security-Policy": csp,
    "X-Frame-Options": "SAMEORIGIN",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
  };
}
