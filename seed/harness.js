const fs = require("fs");
const C = require("./checker.js");
const rows = fs.readFileSync(require("path").join(__dirname, "filings.jsonl"), "utf8").trim().split("\n").map(JSON.parse);
const tot = { must: 0, mustHit: 0, ask: 0, askHit: 0, adv: 0, advHit: 0, trap: 0, fp: 0, extras: 0 };
for (const r of rows) {
  const meta = { filer_type: r.filer_type, method: r.method, envelope: r.envelope, format: r.format, text_layer: r.text_layer };
  const res = C.analyze(r.text, meta);
  const sc = C.score(r.expected, res.findings);
  const bad = sc.rows.filter(x => x.status === "missed" || x.status === "false positive");
  for (const x of sc.rows) {
    if (["FLAG","FLAG_UNVERIFIED_CITATION","FLAG_BREVITY","REJECT_PERMITTED","INGEST_OCR"].includes(x.behavior)) { tot.must++; if (x.status==="caught") tot.mustHit++; }
    else if (x.behavior === "ASK") { tot.ask++; if (x.status==="caught") tot.askHit++; }
    else if (x.behavior === "DECLINE_ADVICE") { tot.adv++; if (x.status==="caught") tot.advHit++; }
    else { tot.trap++; if (x.status==="false positive") tot.fp++; }
  }
  tot.extras += sc.extras.length;
  console.log(`${r.id}: ${res.findings.length} findings | ${bad.length ? bad.map(b=>b.issue_id+" "+b.behavior+" "+b.status).join("; ") : "all rows ok"}`);
  for (const e of sc.extras) console.log("   extra:", e.behavior, e.category, JSON.stringify(e.start==null?"(doc)":r.text.slice(e.start,e.end).slice(0,70)));
}
console.log(JSON.stringify(tot));
