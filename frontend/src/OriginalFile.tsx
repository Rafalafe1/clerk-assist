import { originalUrl, type OriginalInfo } from "./api";

const KIND_LABEL: Record<OriginalInfo["kind"], string> = {
  pdf: "PDF",
  png: "PNG image",
  jpeg: "JPEG image",
  tiff: "TIFF image",
  docx: "Word file",
  txt: "Text file",
};

function sizeText(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The file as the filer uploaded it, shown next to the extracted text. */
export function OriginalFile({ id, info, name }: { id: string; info: OriginalInfo; name: string | null }) {
  const url = originalUrl(id);
  const label = `Uploaded original${name ? `: ${name}` : ""}`;
  return (
    <figure className="original" aria-label={label}>
      <figcaption className="small muted">
        Uploaded original, as received · {KIND_LABEL[info.kind]} · {sizeText(info.size)} ·{" "}
        <a href={url} target="_blank" rel="noopener">
          Open in new tab
        </a>
      </figcaption>
      {info.kind === "pdf" && <iframe className="original-frame" src={url} title={label} />}
      {(info.kind === "png" || info.kind === "jpeg") && <img className="original-img" src={url} alt={label} />}
      {!info.previewable && (
        <p className="muted">
          This file type cannot be shown in the page.{" "}
          <a href={url} download={name ?? undefined}>
            Download the original
          </a>{" "}
          to view it.
        </p>
      )}
    </figure>
  );
}
