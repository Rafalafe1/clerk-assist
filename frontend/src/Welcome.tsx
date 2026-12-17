import { useEffect, useRef } from "react";

export const WELCOME_KEY = "clerk-assist.welcome.v1";

export function Welcome({ onClose, maxUploadBytes, hosted, ocr, translation, demo }: {
  onClose: () => void; maxUploadBytes: number; hosted: boolean; ocr: boolean; translation: boolean; demo: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (typeof el.showModal === "function") el.showModal();
    else el.setAttribute("open", "");
    return () => { if (el.open && typeof el.close === "function") el.close(); };
  }, []);

  return (
    <dialog ref={dialog} className="welcome-dialog" aria-labelledby="welcome-title" onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <h1 id="welcome-title" tabIndex={-1} autoFocus>Welcome to Clerk Assist</h1>
      <h2>Directions</h2>
      <p>Clerk Assist checks filings for missing information under Indiana rules and puts the ones most likely to need attention first.</p>
      <ol className="prose">
        <li>On Home, click <strong>Open next filing</strong>.</li>
        <li>Read the notes. High severity notes come first. Click <strong>Show in text</strong> to see the words behind a note.</li>
        <li>Pick a decision at the top and click <strong>Confirm</strong>. Reject only appears when Trial Rule 88(A)(1) allows it.</li>
        {demo ? <li>Uploads are off in this demo.</li> : <li>To add a filing, use <strong>Upload</strong> (PDF, Word, or text, up to {maxUploadBytes / 1024 / 1024} MB) and fill in who filed it, how, and the fee status.</li>}
      </ol>
      <p className="muted">Use <strong>Display</strong> at the top right to make text larger or switch to dark colors.</p>
      <h2>Disclaimer</h2>
      <ul className="prose">
        <li>The app never accepts, returns, or rejects a filing. You make every decision.</li>
        <li>Notes are legal information, not legal advice. They can be wrong or miss things, so read the filing yourself.</li>
        <li>{hosted || demo ? "Shared test site. " : "Test site. "}Use only synthetic filings, never real filings or personal information.{hosted ? " Uploads and decisions may disappear." : demo ? " Decisions stay in this browser." : ""}</li>
        <li>{!ocr ? "Scanned documents cannot be read here." : "Scanned documents are read with OCR and may contain errors."} {!translation ? "Translation is off, but filings in another language are flagged." : "Machine translation is for clerk review only and may contain errors."}</li>
      </ul>
      <button type="button" onClick={onClose}>Continue to Clerk Assist</button>
    </dialog>
  );
}
