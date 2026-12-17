// Accessibility statement (W3C statement guidance; IN.gov accessibility policy as a model).
import { usePageTitle } from "./a11y";

export const LAST_REVIEWED = "December 4, 2026";

export function Accessibility() {
  usePageTitle("Accessibility");
  return (
    <section className="prose">
      <h1>Accessibility</h1>
      <p>
        Clerk Assist is built so that clerk staff who use a keyboard, a screen reader, screen magnification, high contrast, or larger text can do every task.
      </p>

      <h2>Standard</h2>
      <p>
        Our target is the Web Content Accessibility Guidelines (WCAG) 2.1, Level AA. That is the standard in the U.S. Department of Justice rule for state and local
        government websites and apps (28 CFR part 35, subpart H), and the standard named in the IN.gov accessibility policy under Indiana Code 4-13.1-3.
      </p>

      <h2>What we do</h2>
      <ul>
        <li>Every page works with a keyboard alone. A skip link goes straight to the main content, and focus moves to the page heading when you change pages.</li>
        <li>Highlights in the filing text are never shown by color alone. Each one has a numbered marker that a screen reader reads as "Note" and its number.</li>
        <li>Text size can be changed with the Text size buttons at the top of every page, and the layout works at 200% zoom and on narrow screens.</li>
        <li>Help tips open with the keyboard or mouse and close with the Escape key.</li>
        <li>Light and dark color schemes both meet WCAG AA contrast.</li>
        <li>Machine-translated text and AI suggestions are labeled wherever they appear.</li>
        <li>Each release is checked with automated accessibility tests (axe-core) and keyboard tests.</li>
      </ul>

      <h2>Known limits</h2>
      <ul>
        <li>Uploaded original documents (PDFs and images) come from filers. Clerk Assist shows them as received and cannot make them accessible. The extracted text on the Filing text tab is the accessible version.</li>
        <li>Text read from scanned documents (OCR) may contain errors.</li>
        <li>Testing with JAWS, NVDA, and VoiceOver by people who use them every day has not been done yet.</li>
      </ul>

      <h2>Report a problem or ask for another format</h2>
      <p>
        If something in Clerk Assist is hard to use with your assistive technology, tell your supervisor or your court's Clerk Assist administrator. Say which page and
        what you were trying to do. You can also ask for the same information in another format.
      </p>
      {/* TODO(open-questions #11): official accessibility contact for courts using Clerk Assist. */}

      <p className="muted small">Last reviewed {LAST_REVIEWED}.</p>
    </section>
  );
}
