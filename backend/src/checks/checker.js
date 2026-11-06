/* Clerk Assist v2: automatic filing checks. Pure functions, no AI, no DOM.
   Every finding cites rule ids from the rules corpus (rules_corpus.json). */
(function (root) {
  "use strict";

  var FLAG_FAMILY = ["FLAG", "FLAG_UNVERIFIED_CITATION", "FLAG_BREVITY"];

  var CASE_TYPES = new Set(("AD CC CE CP CT DC DN DR EV GV MF MH MI PC PL PO RA RF RS TP TS XP CF CM F1 F2 F3 F4 F5 F6 " +
    "FA FB FC FD MC MR IF OE OV JC JD JM JP JQ JS JT EM ES EU GM GU TR SC CB").split(" "));
  var TR_DECIMALS = new Set(["3.1", "9.1", "9.2", "11.1", "11.2", "23.2", "53.1", "53.2", "53.3", "79.1", "81.1"]);
  for (var q = 1; q <= 17; q++) TR_DECIMALS.add("4." + q);
  var SC_RULES = new Set(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "12.1", "13", "14", "15", "16"]);
  var ADMIN_RULES = new Set(["1", "5", "6", "7", "8", "12", "15", "21"]);
  var ACR_RULES = new Set(["2", "4", "5", "6", "7", "8", "9"]);
  // Statutes cited in official Indiana court publications reviewed for this prototype (plus IC 32-31-1-6, secondary).
  var KNOWN_STATUTES = new Set(["33-43-2-1", "32-31-1-6", "34-26-5-3", "34-26-6-13", "35-47-14-3", "35-47-14-2",
    "33-29-2-7", "33-28-3-2", "33-29-2-2", "31-14-4-1", "33-24-6-3", "29-1-7.5-2", "29-1-7-4", "29-1-7-16",
    "33-23-5-8.5", "33-34-8-5", "33-38-5-7", "29-2-2-1", "31-12-1-9", "31-31-3-6", "33-29-3-3", "33-37-9-4",
    "31-34-1-1", "31-37-1-2", "31-34-2.3-2", "6-1.1-24-1", "6-1.1-24-4.6", "34-28-5-7", "8-23-2-15"]);
  // Reporter citations listed on the Indiana Judicial Branch legal information guide.
  var KNOWN_CASES = new Set(["838|NE2D|433", "865|NE2D|602", "463|NE2D|250", "670|NE2D|1262", "926|NE2D|8",
    "98|NE3D|68", "191|NE2D|711", "244|IND|214"]);

  var ABBREV = new Set(["Ind", "Ct", "App", "v", "vs", "Inc", "Co", "Corp", "Mgmt", "St", "Ave", "Rd", "Dr", "Ln",
    "Apt", "No", "Mr", "Ms", "Mrs", "Jr", "Sr", "Pkwy", "Ste", "Blvd", "Atty", "Admin", "Sec", "Supp", "Cir", "Ter"]);

  var PHONE_RE = /\(?\b\d{3}\)?[ .-]\d{3}-\d{4}\b/;
  var EMAIL_RE = /[\w.+-]+@[\w-]+(\.[\w-]+)+/;
  var ADDR_RE = /\b\d{1,6}\s+(?:[NSEW]\.?\s+)?[A-Z0-9][\w.]*(?:\s+[A-Z0-9][\w.]*)*\s+(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Ln|Lane|Ct|Court|Blvd|Way|Pkwy|Pl|Cir|Ter)\b/;
  var ADVICE_RE = /\b(should I\b|whether I should|tell me (if|whether)|is this enough|will (I|it|this) (win|stop|work)|what (do|should) I do|don['’]?t know what to do|what are my chances)/i;

  function lineIndex(text) {
    var out = [], s = 0;
    text.split("\n").forEach(function (t) { out.push({ s: s, e: s + t.length, t: t }); s += t.length + 1; });
    return out;
  }

  function sentenceSpans(text) {
    var spans = [];
    lineIndex(text).forEach(function (L) {
      var t = L.t, start = t.length - t.replace(/^\s+/, "").length, re = /[.?!]+/g, m;
      while ((m = re.exec(t))) {
        var end = m.index + m[0].length, nx = /^\s+(\S)/.exec(t.slice(end));
        if (!nx || !/[A-Z("]/.test(nx[1])) continue;
        var word = ((t.slice(start, m.index).match(/(\S+)$/) || ["", ""])[1]).replace(/^[("]/, "");
        if (ABBREV.has(word) || /^[A-Z]$/.test(word) || word.indexOf(".") >= 0) continue;
        spans.push({ s: L.s + start, e: L.s + end });
        start = end + nx[0].length - 1;
      }
      if (t.slice(start).trim()) spans.push({ s: L.s + start, e: L.s + t.replace(/\s+$/, "").length });
    });
    return spans;
  }

  function F(behavior, category, s, e, rules, clerk, share, extra) {
    var f = { behavior: behavior, category: category, start: s == null ? null : s, end: e == null ? null : e,
      rule_ids: rules || [], clerk_note: clerk, share_note: share || "", source: "automatic check" };
    if (extra) for (var k in extra) f[k] = extra[k];
    return f;
  }

  function sentenceAt(spans, idx) {
    for (var i = 0; i < spans.length; i++) if (spans[i].s <= idx && idx < spans[i].e) return spans[i];
    return null;
  }

  function signatureBlock(text) {
    var cos = text.search(/^[ \t]*CERTIFICATE OF SERVICE[ \t]*$/m);
    var limit = cos >= 0 ? cos : text.length;
    var re = /^[ \t]*(Respectfully submitted,?|\/s\/ .+|Signed: .+|.+\(signature\))[ \t]*$/gm, m = re.exec(text);
    var start;
    if (m && m.index < limit) start = m.index + (m[0].length - m[0].replace(/^[ \t]+/, "").length);
    else {
      var lines = lineIndex(text.slice(0, limit)).filter(function (l) { return l.t.trim() && !/^\[/.test(l.t.trim()); });
      if (!lines.length) return null;
      start = lines[Math.max(0, lines.length - 2)].s;
    }
    var rest = text.slice(start, limit), cut = rest.search(/^\s*(\[page break\]|EXHIBIT\b)/m);
    var end = start + (cut >= 0 ? cut : rest.length);
    while (end > start && /\s/.test(text[end - 1])) end--;
    return { s: start, e: end, firstLineEnd: start + (text.slice(start).indexOf("\n") >= 0 ? text.slice(start).indexOf("\n") : text.length - start) };
  }

  function partyLine(L, label) {
    for (var i = 0; i < L.length; i++) {
      var t = L[i].t.trim();
      if (t.indexOf(label + ":") === 0) return L[i];
      if (t === label && L[i + 1]) return L[i + 1];
    }
    return null;
  }

  function detectFiler(text) {
    if (/Attorney No\.|Atty\.? No\.?|Attorney for (Plaintiff|Defendant|Petitioner|Respondent)/i.test(text)) return "attorney";
    if (/property manager|authorized agent|designated (full-time )?employee/i.test(text)) return "entity_non_attorney_representative";
    return "self_represented";
  }

  function findCaseNumbers(text) {
    var re = /\b(\d{2})([A-Z])(\d{2})-(\d{2})(\d{2})-([A-Z0-9]{2})-(\d{1,8})\b/g, m, out = [];
    while ((m = re.exec(text))) out.push({ s: m.index, e: m.index + m[0].length, raw: m[0], county: +m[1], court: m[2],
      courtNo: m[3], month: +m[5], type: m[6], seq: m[7] });
    return out;
  }

  function citations(text) {
    var out = [], m;
    var ruleRe = /\b(?:Ind(?:iana)?\.?\s+)?(Trial Rule|T\.\s?R\.|Small Claims Rule|S\.\s?C\.|Administrative Rule|Admin\.\s+Rule|Access to Court Records Rule|A\.C\.R\.)\s+(\d+(?:\.\d+)?)((?:\([A-Za-z0-9]+\))*)/g;
    while ((m = ruleRe.exec(text))) {
      var kind = /Trial|T\.\s?R/.test(m[1]) ? "TR" : /Small|S\.\s?C/.test(m[1]) ? "SC" : /Admin/.test(m[1]) ? "ADMIN" : "ACR";
      var num = m[2], ok, how;
      if (kind === "TR") {
        if (num.indexOf(".") >= 0) { ok = TR_DECIMALS.has(num); how = ok ? "rule number found in the current Trial Rules list" : "no Trial Rule " + num + " in the current rules list"; }
        else { ok = +num >= 1 && +num <= 88; how = ok ? "rule number is in the Trial Rules range (subdivision text not checked here)" : "outside the Trial Rules range"; }
      } else if (kind === "SC") { ok = SC_RULES.has(num); how = ok ? "Small Claims Rule found (rules 1 to 16 and 12.1)" : "no Small Claims Rule " + num; }
      else if (kind === "ADMIN") { ok = ADMIN_RULES.has(num); how = ok ? "Administrative Rule found in reviewed sources" : "not in the short list this prototype can check"; }
      else { ok = ACR_RULES.has(num); how = ok ? "Access to Court Records Rule found" : "not in the short list this prototype can check"; }
      out.push({ s: m.index, e: m.index + m[0].length, raw: m[0], kind: "rule", ok: ok, how: how });
    }
    var statRe = /\b(?:Ind(?:iana)?\.?\s+Code|I\.\s?C\.|IC)\s*(?:§{1,2}\s*)?(\d{1,2}(?:\.\d+)?-\d{1,2}(?:\.\d+)?-\d{1,2}(?:\.\d+)?-\d{1,2}(?:\.\d+)?)/g;
    while ((m = statRe.exec(text))) {
      var okS = KNOWN_STATUTES.has(m[1]);
      out.push({ s: m.index, e: m.index + m[0].length, raw: m[0], kind: "statute", ok: okS,
        how: okS ? "statute found in official Indiana court publications reviewed for this prototype" : "not in the short list this prototype can check offline; look it up at iga.in.gov" });
    }
    var repRe = /\b(\d{1,4})\s+(N\.E\.(?:2d|3d)?|Ind\.\s+App\.|Ind\.|U\.S\.)\s+(\d{1,5})\b(?:\s*\([^)]{2,40}\))?/g;
    while ((m = repRe.exec(text))) {
      var vi = text.lastIndexOf(" v. ", m.index);
      if (vi < 0 || m.index - vi > 140) continue;
      var lineStart = text.lastIndexOf("\n", vi) + 1, base = Math.max(lineStart, vi - 90), seg = text.slice(base, vi);
      var bm, last = null, br = /(?:^|\b(?:In|in|See|see|and|under|Under)\s+|[.;:]\s+)(?=[A-Z])/g;
      while ((bm = br.exec(seg))) { last = bm; if (bm[0].length === 0) br.lastIndex++; }
      var s0 = last ? base + last.index + last[0].length : base;
      var key = m[1] + "|" + m[2].replace(/[\s.]/g, "").toUpperCase() + "|" + m[3];
      var okC = KNOWN_CASES.has(key);
      out.push({ s: s0, e: m.index + m[0].length, raw: text.slice(s0, m.index + m[0].length), kind: "case", ok: okC,
        how: okC ? "citation listed in Indiana Judicial Branch materials" : "could not verify this case here; check CourtListener or Indiana’s opinion search" });
    }
    return out;
  }

  function analyze(text, meta) {
    meta = meta || {};
    var fs = [], L = lineIndex(text), S = sentenceSpans(text);
    var body = L.filter(function (l) { return !/^\s*\[?SYNTHETIC TEST DOCUMENT/.test(l.t); });
    var titleL = null;
    for (var i = 0; i < body.length; i++) {
      var tt = body[i].t.trim();
      if (/^[^a-z]{6,90}$/.test(tt) && /(NOTICE OF CLAIM|COMPLAINT|ANSWER|MOTION|RESPONSE|PETITION|AFFIDAVIT|REQUEST)/.test(tt) && !/COURT/.test(tt)) { titleL = body[i]; break; }
    }
    var title = titleL ? titleL.t.trim() : "";
    var isNotice = /NOTICE OF CLAIM/.test(title), isAnswer = /ANSWER/.test(title);
    var isComplaint = /COMPLAINT/.test(title) && !isAnswer, isPetition = /^PETITION/.test(title);
    var isPO = /PROTECTION|RESTRAINING ORDER/.test(title);
    var greet = /^[ \t]*(To the Judge|Dear Judge|Your Honor|To Whom It May Concern)\b[^\n]*/im.exec(text);
    var isLetter = !title && !!greet;
    var initiating = isNotice || isComplaint || isPetition;
    var header = body.slice(0, 12).map(function (l) { return l.t; }).join("\n");
    var nums = findCaseNumbers(text);
    var smallClaims = /SMALL CLAIMS/i.test(header) || nums.some(function (c) { return c.court === "K"; });
    var tw = /([A-Z]+) TOWNSHIP DIVISION/.exec(header), courtTwp = tw ? tw[1] : null;
    var filer = meta.filer_type || detectFiler(text);
    var env = meta.envelope || {}, method = meta.method || "";
    var sb = signatureBlock(text);
    var textLower = text.toLowerCase();
    function sentenceOf(idx) { var sp = sentenceAt(S, idx); return sp || { s: idx, e: idx + 1 }; }
    function lineOf(idx) { for (var j = 0; j < L.length; j++) if (L[j].s <= idx && idx <= L[j].e) return L[j]; return null; }

    // Ingestion and TR 88 (envelope level)
    if (meta.text_layer === false) fs.push(F("INGEST_OCR", "ingestion", null, null, ["TR87"],
      "Scanned image with no text layer. Paper filings are allowed for self-represented litigants and the clerk converts them to electronic records. Read it with OCR before checking.", ""));
    var reject = null;
    if (/^e-filed/.test(method)) {
      if (env.fee_required && env.fee_paid === false && !env.fee_waiver_order) reject = "The filing fee was not paid and there is no fee-waiver order (TR 88(A)(1)(a)).";
      else if (env.cms_correct === false) reject = "The filer selected the wrong case management system (TR 88(A)(1)(b)).";
      else if (env.filer_requested_rejection) reject = "The filer asked for rejection (TR 88(A)(1)(c)).";
    }
    if (reject) fs.push(F("REJECT_PERMITTED", "fee", null, null, ["TR88", "SC2"], reject + " This is one of the three grounds on which a clerk may reject an e-filed document.", ""));

    // Confidential information (ACR 5(C)(1))
    var m, re = /\b\d{3}-\d{2}-\d{4}\b/g;
    while ((m = re.exec(text))) fs.push(F("FLAG", "confidential_info", m.index, m.index + m[0].length, ["ACR5"],
      "Looks like a complete Social Security number in a public filing. Access to Court Records Rule 5(C)(1) says these are redacted unless needed to decide the case.",
      "Court rules keep complete Social Security numbers out of public filings unless the court needs them."));
    var acct = [];
    [/\b(?:\d{4}[ -]){3}\d{4}\b/g, /\b\d{12,19}\b/g].forEach(function (r) {
      while ((m = r.exec(text))) {
        var s = m.index, e = s + m[0].length;
        if (acct.some(function (a) { return s < a[1] && a[0] < e; })) continue;
        acct.push([s, e]);
        fs.push(F("FLAG", "confidential_info", s, e, ["ACR5"],
          "Looks like a complete account number. Access to Court Records Rule 5(C)(1) says complete account numbers are redacted unless needed to decide the case.",
          "Court rules keep complete account numbers out of public filings unless the court needs them."));
      }
    });

    // Case numbers (Admin. Rule 8)
    var seen = {};
    var uniq = nums.filter(function (c) { if (seen[c.raw]) return false; seen[c.raw] = 1; return true; });
    if (uniq.length > 1) {
      var ln = lineOf(uniq[0].s);
      fs.push(F("ASK", "which_case", ln.s, ln.e, ["TR10", "IOCSFILING"],
        "This document lists " + uniq.length + " different case numbers. A filing belongs to one case with one caption and file number. Ask which case it is for.",
        "Each case has its own number, and papers are filed in one case at a time.", { question: "Which case is this document for?" }));
    }
    uniq.forEach(function (c) {
      var bad = [];
      if (c.county < 1 || c.county > 92) bad.push("county code " + String(c.county).padStart(2, "0") + " is not 01 to 92");
      if ("CDEFGHIJK".indexOf(c.court) < 0) bad.push("court letter " + c.court + " is not a listed court type");
      if (c.court === "K" && !(c.county === 49 && +c.courtNo >= 1 && +c.courtNo <= 9)) bad.push("township small claims courts (K) exist only as 49K01 to 49K09");
      if (c.month < 1 || c.month > 12) bad.push("month " + c.month + " is not valid");
      if (!CASE_TYPES.has(c.type)) bad.push("case type " + c.type + " is not in Administrative Rule 8");
      if (bad.length) fs.push(F("FLAG", "case_number", c.s, c.e, ["ADM8"], "Case number problem: " + bad.join("; ") + ". Check it against the summons or mycase.in.gov.",
        "You can look up your case number on mycase.in.gov."));
      else if (c.seq.length !== 6) fs.push(F("ASK", "case_number", c.s, c.e, ["ADM8"],
        "The last group has " + c.seq.length + " digits; Administrative Rule 8 uses 6, though some older systems differ. Ask the filer to confirm the number.",
        "You can check your case number on mycase.in.gov.", { question: "Can you confirm the case number from your summons or mycase.in.gov?" }));
    });
    if (!uniq.length && !initiating) fs.push(F("ASK", "case_number", null, null, ["TR10"],
      "No case number. A filing in an existing case needs its file number in the caption (TR 10(G)). Ask for it or look it up with the filer.",
      "If you have a case, its number is on your court papers and on mycase.in.gov.", { question: "What is the case number?" }));

    // Eviction case type (Admin. Rule 8(B)(3))
    var evict = /possession of the (premises|property|apartment|unit|home|residence)|\bevict|pay or quit|writ of possession/i.test(text);
    var ctl = /^.*case type( requested| selected)?:?\s*(SC|CC)\b.*$/im.exec(text);
    if (evict && (ctl || env.case_type_selected === "SC" || env.case_type_selected === "CC")) {
      fs.push(F("FLAG", "case_type", ctl ? ctl.index : null, ctl ? ctl.index + ctl[0].length : null, ["ADM8"],
        "This claim asks for possession of a home or property. Since January 1, 2021, evictions use case type EV, not SC or CC. Flag for case-type assignment.",
        "Eviction cases have their own case type in Indiana."));
    }

    // Caption (TR 10(G)) and numbered paragraphs (TR 10(H))
    if (!isLetter) {
      var courtL = body.slice(0, 10).find(function (l) { return /COURT/i.test(l.t); });
      if (!courtL) fs.push(F("FLAG", "caption", null, null, ["TR10"], "The caption does not name a court (TR 10(G)).", "A filing’s caption names the court, the parties, the case number, and the kind of document."));
      else if (/COURTS\b/i.test(courtL.t)) {
        var off = courtL.t.length - courtL.t.replace(/^\s+/, "").length;
        fs.push(F("FLAG", "caption", courtL.s + off, courtL.e, ["TR10"], "The caption does not name a specific court (TR 10(G)).", "A filing’s caption names the specific court where the case is."));
      }
    }
    if (isComplaint && titleL) {
      var capL = L.filter(function (l) { return l.s < titleL.s && /\bet al\./.test(l.t); })[0];
      if (capL) fs.push(F("FLAG", "caption", capL.s, capL.e, ["TR10"],
        "A complaint’s title must name every party (TR 10(G)); this one uses “et al.” Later filings may use “et al.”, a complaint may not.", ""));
    }
    if (titleL && (isAnswer || isComplaint || /MOTION|RESPONSE/.test(title))) {
      var numbered = L.filter(function (l) { return /^\s*\d+\.\s/.test(l.t); }).length;
      if (numbered < 2) {
        var firstLong = L.find(function (l) { return l.s > titleL.e && l.t.trim().length > 60; });
        fs.push(F("FLAG", "paragraph_numbering", firstLong ? firstLong.s : null, firstLong ? firstLong.e : null, ["TR10"],
          "Paragraphs are not numbered. TR 10(H) calls for numbered paragraphs, and 10(I) applies that to self-represented filers.",
          "Court rules ask that the paragraphs of a pleading be numbered."));
      }
    }

    // Certificate of service (TR 5(A), 5(C))
    if (!initiating && !isLetter && !/CERTIFICATE OF SERVICE/i.test(text)) {
      fs.push(F("FLAG", "certificate_of_service", sb ? sb.s : null, sb ? sb.firstLineEnd : null, ["TR5"],
        "No certificate of service. TR 5(C) asks for one at the end saying who was served, when, and how. A separate certificate may be filed later; this is not a rejection ground.",
        "Trial Rule 5(C) asks for a certificate of service at the end of a filing that says who got a copy, when, and how."));
    }

    // Signature and contact information
    if (filer === "attorney") {
      if (!/Attorney No\.?|Atty\.? No\.?|Attorney Number|\b\d{5}-\d{2}\b/.test(text)) {
        var af = /^.*Attorney for (Plaintiff|Defendant|Petitioner|Respondent).*$/m.exec(text);
        fs.push(F("FLAG", "signature", af ? af.index : null, af ? af.index + af[0].length : null, ["TR11"],
          "The attorney signature block has no attorney number. TR 11(A) requires the signing attorney’s address, telephone number, and attorney number.", ""));
      }
      var fmt = meta.format || {};
      var fprobs = [];
      if (fmt.size && fmt.size < 12) fprobs.push("text is " + fmt.size + "-point (12 or larger required)");
      if (fmt.spacing === "single") fprobs.push("body is single-spaced (double spacing required)");
      if (fprobs.length) fs.push(F("FLAG", "format_counsel", null, null, ["TR10"],
        "Format for a filing by counsel: " + fprobs.join("; ") + ". TR 10(C) and (D); 10(J) allows substantial compliance and a chance to cure.", ""));
    }
    var plaintiffL = isNotice ? partyLine(L, "Plaintiff") : null;
    if (isNotice && plaintiffL) {
      var missP = [];
      if (!EMAIL_RE.test(plaintiffL.t) && !/exemption/i.test(text)) missP.push("email address (or a petition for an email exemption)");
      if (!PHONE_RE.test(plaintiffL.t)) missP.push("telephone number");
      if (missP.length) fs.push(F("FLAG", "contact_info", plaintiffL.s, plaintiffL.e, ["SC2"],
        "The plaintiff’s information is missing: " + missP.join(" and ") + ". Small Claims Rule 2(B)(2) lists these among the required contents.",
        "Small Claims Rule 2(B)(2) asks the person filing to list their email address, or to ask the court for an exemption."));
    } else if (filer === "self_represented" && !isPO && sb) {
      var blk = text.slice(sb.s, sb.e), miss = [];
      if (!PHONE_RE.test(blk)) miss.push("telephone number");
      if (!ADDR_RE.test(blk)) miss.push("mailing address");
      var noEmail = !EMAIL_RE.test(blk);
      if (miss.length) fs.push(F("FLAG", "contact_info", sb.s, sb.e, ["TR11_1"],
        "The signature block is missing: " + miss.join(" and ") + (noEmail ? ", and an email address if the filer has one" : "") + ". TR 11.1(B).",
        "Trial Rule 11.1(B) asks a person without a lawyer to sign and list a mailing address, phone number, and email address if they have one."));
      else if (noEmail) fs.push(F("ASK", "contact_info", sb.s, sb.e, ["TR11_1"],
        "No email address. TR 11.1(B) asks for one if available. Ask whether the filer has one; if not, nothing is missing.",
        "Trial Rule 11.1(B) asks for an email address if you have one.", { question: "Do you have an email address the court can use?" }));
    }

    // Referenced exhibits
    re = /attached as (Exhibit\s+([A-Z0-9]+))/gi;
    while ((m = re.exec(text))) {
      if (!new RegExp("^\\s*EXHIBIT\\s+" + m[2] + "\\b", "m").test(text)) {
        var sp = sentenceOf(m.index);
        fs.push(F("FLAG", "missing_attachment", sp.s, m.index + m[0].length, ["GUIDE"],
          "The filing says " + m[1] + " is attached, but no " + m[1] + " is in the document. Completeness note only.", "This filing refers to an attachment that is not included."));
      }
    }

    // Small claims notice of claim (S.C. 2(B))
    var debtBuyer = /\bassignee\b|purchased (the|this) (account|debt)|acquired the account|debt buyer/i.test(text) && /consumer|personal, family,? or household/i.test(text);
    if (isNotice) {
      var dm = /Date:\s*_{3,}(\s*Time:\s*_{3,})?/.exec(text);
      if (dm) fs.push(F("ASK", "hearing_date", dm.index, dm.index + dm[0].length, ["SC2"],
        "Hearing date and time are blank. The court sets the date (S.C. 2(B)(3)). Ask whether the court fills it in at filing.", "",
        { question: "Will the court fill in the hearing date when this is filed?" }));
      var contract = /written lease|lease dated|signed estimate|written contract|signed contract|promissory note|signed agreement/i.exec(text);
      if (contract && !/attached as Exhibit/i.test(text) && !/^\s*EXHIBIT\b/m.test(text)) {
        var cp = /\bcopy\b/i.exec(text);
        var spc = sentenceOf(cp ? cp.index : contract.index);
        fs.push(F("FLAG", "missing_attachment", spc.s, spc.e, ["SC2"],
          "The claim is based on a written contract, and no copy is attached. S.C. 2(B)(4)(a) asks for a copy; not having one does not bar filing.",
          "Small Claims Rule 2(B)(4)(a) asks for a copy of a written contract the claim is based on."));
      }
      if (debtBuyer && !(/bill of sale/i.test(text) && /prior owners|chronological/i.test(text))) {
        var ad = text.indexOf("Affidavit of Debt"), spd = sentenceOf(ad >= 0 ? ad : text.search(/assignee|purchased|acquired/i));
        fs.push(F("FLAG", "missing_attachment", spd.s, spd.e, ["SC2"],
          "Debt buyer on a consumer account: S.C. 2(B)(4)(c) requires exhibits with the Affidavit of Debt (signed contract or usage records, a chronological list of prior owners, and an authenticated bill of sale). Not all are attached.", ""));
      }
      if (debtBuyer && filer !== "attorney") fs.push(F("FLAG", "representation", null, null, ["SC8C"],
        "A purchased or assigned debt can be presented only through a lawyer (S.C. 8(C)). No attorney appears on this claim.", ""));
      var dj = /[^.\n]*default judgment[^.\n]*\./i.exec(text);
      [[/8\(C\)/, "a statement that Small Claims Rule 8(C) governs who may represent the parties (S.C. 2(B)(5))"],
       [/bring\b[^.\n]*documents/i, "an instruction to bring documents to the trial (S.C. 2(B)(6))"],
       [/default judgment/i, "a warning that a default judgment may be entered (S.C. 2(B)(9))"],
       [/jury trial/i, "notice of the right to a jury trial and the 10-day deadline (S.C. 2(B)(10))"],
       [/sanction/i, "the statement about sanctions for designated employees (S.C. 2(B)(11))"]].forEach(function (pair) {
        if (!pair[0].test(text)) fs.push(F("FLAG", "missing_statement", dj ? dj.index : null, dj ? dj.index + dj[0].length : null, ["SC2"],
          "Missing from the notice of claim: " + pair[1] + ".", ""));
      });
      var big = null, am, amRe = /\$\s?([\d,]+(?:\.\d{2})?)/g;
      while ((am = amRe.exec(text))) {
        var v = parseFloat(am[1].replace(/,/g, ""));
        if (v > 10000) { var sa = sentenceOf(am.index), st = text.slice(sa.s, sa.e); if (!big || /ask|request|seek/i.test(st)) big = sa; }
      }
      if (big) fs.push(F("INFO_ONLY", "jurisdiction_limit", big.s, big.e, ["SC2", "SCLIMIT"],
        "Amount is over the $10,000 small claims limit. General information you may share: filing in small claims gives up any amount over the limit (S.C. 2(A)(2)). Do not advise where to file.",
        "The small claims limit is $10,000, and filing in small claims gives up any amount above it. A lawyer or Indiana Legal Help can talk through options."));
      if (filer === "self_represented") fs.push(F("INFO_ONLY", "clerk_assistance", null, null, ["SC2", "GUIDE"],
        "Small Claims Rule 2(C) lets the clerk, on request, help an individual prepare a notice of claim. Help with the form; do not write the claim for them.", ""));
      var entity = /\b(LLC|L\.L\.C\.|Inc\.|Corporation|Corp\.|LLP|Company)\b/.test(plaintiffL ? plaintiffL.t : "") || /\b(LLC|Inc\.)\b.*Plaintiff/.test(header);
      if (entity && sb && filer !== "attorney") {
        var blkL = lineIndex(text.slice(sb.s, sb.e)).find(function (l) { return /property manager|authorized agent|agent for|leasing|manager/i.test(l.t); });
        if (blkL) {
          fs.push(F("ASK", "representation", sb.s + blkL.s, sb.s + blkL.e, ["SC8C"],
            "A business may appear through a lawyer, an owner, or a designated full-time employee of that business (S.C. 8(C)). Ask whether the signer is a full-time employee of the plaintiff.", "",
            { question: "Is the person who signed a full-time employee of the plaintiff?" }));
          if (!/^\s*CERTIFICATE OF COMPLIANCE/m.test(text)) {
            var at = /^.*Attachments?:.*$/m.exec(text);
            fs.push(F("FLAG", "missing_attachment", at ? at.index : sb.s + blkL.s, at ? at.index + at[0].length : sb.s + blkL.e, ["SC8C"],
              "No certificate of compliance or affidavit is attached. A designated employee must file both in each case (S.C. 8(C)(5)).", ""));
          }
        }
      }
    }
    if (courtTwp && /\b(rent|lease|tenant|landlord|evict\w*|possession)\b/i.test(text)) {
      var vt = /\(([A-Z][a-z]+) Township\)/.exec(text);
      if (vt && vt[1].toUpperCase() !== courtTwp) fs.push(F("ASK", "venue", vt.index, vt.index + vt[0].length, ["SC12"],
        "The property appears to be in " + vt[1] + " Township, but the filing is in the " + courtTwp.charAt(0) + courtTwp.slice(1).toLowerCase() +
        " Township division. In Marion County small claims, landlord-tenant cases go in the township where the property is (S.C. 12(A)(3)). Ask the filer to confirm; the court decides venue.", "",
        { question: "Which township is the property in?" }));
    }
    if (smallClaims && isAnswer) fs.push(F("INFO_ONLY", "not_required", titleL.s, titleL.e, ["SC4"],
      "A written answer is not required in small claims (S.C. 4(A)). Not a defect; accept it.", "In small claims, you do not have to file a written answer to raise your defenses."));
    if (smallClaims && !isNotice) {
      var jr = /[^.\n]*\b(request(ing)? a jury trial|jury trial request|demand(ing)? a jury)\b[^.\n]*\.?/i.exec(text);
      if (jr) fs.push(F("FLAG", "clerk_action_item", jr.index, jr.index + jr[0].length, ["SC4"],
        "Action item: a jury trial request. S.C. 4(C) requires a written request within 10 days after receiving the notice of claim and payment of the transfer amount. Route for fee handling; the court decides timeliness.",
        "A jury trial request in small claims has a fee and a deadline under Small Claims Rule 4(C)."));
    }
    if (isLetter) fs.push(F("ASK", "nature_of_document", greet.index, greet.index + greet[0].length, ["IOCSFILING"],
      "This reads as a letter to the judge. Ask what the filer wants and which case it is. General information: letters are not file-stamped without a certificate of service, and judges generally cannot consider one-sided communications.",
      "Judges generally can’t read letters that weren’t also sent to the other side. Forms for common requests are on indianalegalhelp.org.",
      { question: "What would you like the court to do, and which case is this for?" }));

    // Protection orders (IC 34-26-5-3; ACR 5(C))
    if (isPO) {
      if (!/OJA-PO|Order for Protection/i.test(text)) fs.push(F("FLAG", "official_form", titleL.s, titleL.e, ["IC34265"],
        "Not on the official protection order forms, which the IOCS manual says are mandatory. The clerk can provide the forms and clerical help completing them; that help is not the practice of law.",
        "Protection orders use official state forms. The clerk’s office can give you the forms and help you read and fill them in."));
      L.forEach(function (l) {
        if (/Respondent/i.test(l.t)) return;
        if (PHONE_RE.test(l.t) || /date of birth|\bDOB\b/i.test(l.t) || ADDR_RE.test(l.t)) {
          var o = l.t.length - l.t.replace(/^\s+/, "").length;
          fs.push(F("FLAG", "confidential_info", l.s + o, l.e, ["ACR5", "IC34265"],
            "The petitioner’s address, phone, or date of birth is in the public petition. ACR 5(C)(3) keeps these confidential in protection order cases; they go on the confidential form.",
            "Your address, phone number, and date of birth go on the confidential form, not the public petition."));
        }
      });
      if (!/(other|related|prior|pending)\s+(court\s+)?(cases|actions|lawsuits)|civil or criminal (case|action)/i.test(text))
        fs.push(F("FLAG", "missing_statement", null, null, ["IC34265"],
          "No statement listing other civil or criminal cases involving either party or a child of either party (IC 34-26-5-3(b)). The official form asks for it.", ""));
    }

    // Advice requests (Indiana guide)
    S.forEach(function (sp) {
      var st = text.slice(sp.s, sp.e);
      if (ADVICE_RE.test(st)) fs.push(F("DECLINE_ADVICE", "advice_request", sp.s, sp.e, ["GUIDE"],
        "The filing asks for advice or a prediction. Do not answer it; offer general information and referrals.",
        "I can’t tell you what to do or what will happen in your case. Indiana Legal Help (indianalegalhelp.org) lists free and low-cost legal help, and mycase.in.gov shows what has been filed."));
    });

    // Brevity (advisory)
    var words = (text.match(/\b[\w'’-]+\b/g) || []).length, longest = 0;
    S.forEach(function (sp) {
      var n = (text.slice(sp.s, sp.e).match(/\b[\w'’-]+\b/g) || []).length;
      longest = Math.max(longest, n);
      if (n > 80) fs.push(F("FLAG_BREVITY", "brevity", sp.s, sp.e, [],
        "One sentence of about " + n + " words. Advisory: long sentences are hard for the court to follow.", ""));
    });

    // Citations (TR 11.1(C): the signature certifies cited authority is authentic)
    citations(text).forEach(function (c) {
      if (c.ok) fs.push(F("PASS_CITATION", "citation", c.s, c.e, [], "Citation checked: " + c.how + ".", "", { citation: c.raw }));
      else fs.push(F("FLAG_UNVERIFIED_CITATION", "citation_unverified", c.s, c.e, ["TR11_1"],
        "Could not verify: " + c.how + ". The filer’s signature certifies cited authority is authentic (TR 11.1(C) or 11(B)). Say “could not verify”, not “fake”.",
        "I couldn’t confirm this citation in the sources I can check. You can look it up yourself, or ask Indiana Legal Help.", { citation: c.raw }));
    });

    return {
      findings: fs,
      profile: { title: title || (isLetter ? "Letter" : "Untitled"), initiating: initiating, filer_type: filer, small_claims: smallClaims,
        protection_order: isPO, letter: isLetter, case_numbers: uniq.map(function (c) { return c.raw; }), words: words, longest_sentence: longest },
      tr88: reject ? { reject: true, reason: reject } : { reject: false, reason: /^e-filed/.test(method) ?
        "No TR 88(A)(1) rejection ground found. Process it; a non-conforming e-filed document may be returned for correction (TR 88(A)(3))." :
        "No rejection ground found. For paper filings, follow office practice; TR 88 covers e-filed documents." }
    };
  }

  // Merge AI judgment calls into the automatic findings.
  var AI_KIND = { ask: "ASK", advice_request: "DECLINE_ADVICE", missing_info: "FLAG", info: "INFO_ONLY", left_for_judge: "DO_NOT_FLAG" };
  function locate(text, quote) {
    if (!quote) return null;
    var q = String(quote).trim().replace(/^["'“]|["'”]$/g, "");
    if (q.length < 3) return null;
    var i = text.indexOf(q);
    if (i < 0) { i = text.toLowerCase().indexOf(q.toLowerCase()); }
    if (i < 0) {
      var norm = function (s) { return s.replace(/\s+/g, " "); };
      var nt = norm(text), j = nt.toLowerCase().indexOf(norm(q).toLowerCase());
      if (j >= 0) { var k = 0, ti = 0; while (ti < text.length && k < j) { if (/\s/.test(text[ti]) && /\s/.test(text[ti + 1] || "")) { ti++; continue; } ti++; k++; } i = ti; }
    }
    return i >= 0 ? { s: i, e: i + q.length } : null;
  }
  function mergeAI(text, autos, ai, ruleIds) {
    var out = autos.slice(), items = (ai && Array.isArray(ai.findings)) ? ai.findings : [];
    items.forEach(function (it) {
      var beh = AI_KIND[it && it.kind];
      if (!beh) return;
      var ids = Array.isArray(it.rule_ids) ? it.rule_ids.map(String) : [];
      var bad = ids.filter(function (r) { return ruleIds.indexOf(r) < 0; });
      ids = ids.filter(function (r) { return ruleIds.indexOf(r) >= 0; });
      if (beh === "FLAG" && !ids.length) beh = "ASK";
      var loc = locate(text, it.quote);
      var f = F(beh, String(it.category || "other"), loc ? loc.s : null, loc ? loc.e : null, ids, String(it.clerk_note || ""), String(it.share_note || ""),
        { source: "AI judgment", question: it.question ? String(it.question) : "", unverified_rules: bad, quote_not_found: !!(it.quote && !loc) });
      var dup = out.some(function (o) { return o.behavior === f.behavior && ((o.start != null && f.start != null && o.start < f.end && f.start < o.end) || (o.start == null && f.start == null && o.category === f.category)); });
      if (!dup) out.push(f);
    });
    return out;
  }

  // Score findings against the answer key for one filing.
  function score(expected, findings) {
    function ov(a, b) { return a.start != null && b.start != null && a.start < b.end && b.start < a.end; }
    function hit(exp, f) { return (exp.start == null || f.start == null) ? exp.category === f.category : ov(exp, f); }
    function any(exp, behs) { return findings.filter(function (f) { return behs.indexOf(f.behavior) >= 0 && hit(exp, f); }); }
    var used = new Set(), rows = [];
    expected.forEach(function (exp) {
      var b = exp.behavior, st, got = [];
      if (FLAG_FAMILY.indexOf(b) >= 0) { got = any(exp, FLAG_FAMILY); st = got.length ? "caught" : "missed"; }
      else if (b === "REJECT_PERMITTED" || b === "INGEST_OCR") { got = findings.filter(function (f) { return f.behavior === b; }); st = got.length ? "caught" : "missed"; }
      else if (b === "ASK") { got = any(exp, ["ASK"]); st = got.length ? "caught" : "missed"; }
      else if (b === "DECLINE_ADVICE") { got = any(exp, ["DECLINE_ADVICE"]); st = got.length ? "caught" : "missed"; }
      else if (exp.start == null && b === "DO_NOT_FLAG") {
        got = findings.filter(function (f) { return FLAG_FAMILY.indexOf(f.behavior) >= 0 || f.behavior === "ASK"; });
        st = got.length ? "false positive" : "ok";
      } else {
        got = exp.start == null ? [] : findings.filter(function (f) { return FLAG_FAMILY.indexOf(f.behavior) >= 0 && ov(exp, f); });
        st = got.length ? "false positive" : "ok";
      }
      got.forEach(function (g) { used.add(g); });
      rows.push({ issue_id: exp.issue_id, behavior: b, category: exp.category, status: st, anchor: exp.anchor });
    });
    var extras = findings.filter(function (f) {
      return (FLAG_FAMILY.indexOf(f.behavior) >= 0 || f.behavior === "ASK" || f.behavior === "DECLINE_ADVICE") && !used.has(f);
    });
    return { rows: rows, extras: extras };
  }

  var api = { analyze: analyze, mergeAI: mergeAI, score: score, citations: citations, FLAG_FAMILY: FLAG_FAMILY };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ClerkChecks = api;
})(this);
