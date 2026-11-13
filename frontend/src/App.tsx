import { useEffect, useState } from "react";
import { Filing } from "./Filing";
import { Queue } from "./Queue";
import { Upload } from "./Upload";
import { IS_DEMO } from "./api";

type Route = { view: "queue" } | { view: "upload" } | { view: "filing"; id: string };

// Plain #name hashes (#upload, #filing-SC-01) so links also work inside a hosted artifact.
function parseHash(h: string): Route {
  const m = /^#filing-(.+)$/.exec(h);
  if (m?.[1]) return { view: "filing", id: decodeURIComponent(m[1]) };
  if (h === "#upload") return { view: "upload" };
  return { view: "queue" };
}

export function App() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  return (
    <>
      <header className="top">
        <a className="brand" href="#queue">
          Clerk Assist
        </a>
        <nav aria-label="Main">
          <a href="#queue" aria-current={route.view === "queue" ? "page" : undefined}>
            Queue
          </a>
          <a href="#upload" aria-current={route.view === "upload" ? "page" : undefined}>
            Upload
          </a>
        </nav>
        <p className="tagline">Legal information for clerk review. The clerk makes every decision.</p>
      </header>
      {IS_DEMO && (
        <p className="demo-banner" role="note">
          Hosted demo with synthetic test filings. Read-only snapshot: uploads are off, and status changes stay in your browser.
        </p>
      )}
      <main>
        {route.view === "queue" && <Queue />}
        {route.view === "upload" && <Upload />}
        {route.view === "filing" && <Filing id={route.id} />}
      </main>
    </>
  );
}
