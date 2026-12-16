import { useEffect } from "react";

export function About() {
  useEffect(() => {
    const previous = document.title;
    document.title = "About | Clerk Assist";
    return () => { document.title = previous; };
  }, []);
  return (
    <section className="prose">
      <h1>About Clerk Assist</h1>
      <p>
        Clerk Assist is a prototype for Indiana trial court clerk staff. It helps clerks review filings by identifying information that may be missing and organizing the queue by the need for attention.
      </p>

      <h2>How it helps</h2>
      <p>
        The app shows notes alongside the filing and cites the rules behind its findings. The queue explains why a filing may need attention, so clerks can review the reasons for its position.
      </p>

      <h2>Clerks make the decisions</h2>
      <p>
        Clerk Assist provides legal information, not legal advice. Its notes can be incomplete or incorrect. A clerk reviews the filing and makes every decision; the app does not automatically accept, return, or reject filings.
      </p>

      <h2>Testing and limitations</h2>
      <p>
        This prototype is for testing with synthetic filings only. Do not use real filings or personal information. Features such as scanned document reading and translation depend on the site configuration. Machine translation, when available, is for clerk review only and may contain errors.
      </p>
    </section>
  );
}
