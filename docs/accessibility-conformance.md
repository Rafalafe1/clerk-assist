# Accessibility conformance

Target: **WCAG 2.1 Level AA**. Last reviewed December 4, 2026. This is an internal summary in the spirit of a VPAT 2.5 report, not a formal third-party audit.

## Why this standard
| Source | What it requires | Date | Checked |
| --- | --- | --- | --- |
| DOJ ADA Title II rule, 28 CFR part 35 subpart H (§35.200). [ada.gov summary](https://www.ada.gov/resources/2024-03-08-web-rule/), [2024 final rule](https://www.govinfo.gov/content/pkg/FR-2024-04-24/html/2024-07758.htm) | State and local government web content and apps meet WCAG 2.1 AA. No exception for internal or employee-only tools. | Compliance by April 26, 2027 (population 50,000 or more) or April 26, 2028 (smaller entities), as moved by the [interim final rule of April 20, 2026](https://www.govinfo.gov/content/pkg/FR-2026-04-20/html/2026-07663.htm). | Official pages |
| Indiana Code 4-13.1-3 and the [IN.gov accessibility policy](https://www.in.gov/core/accessibility/) | IOT accessibility standards apply to the executive, legislative, judicial, and administrative branches of state and local government. IN.gov says state IT used by the public or state employees meets WCAG 2.1. | Current | IN.gov page is official. Statute text was read from a secondary source; the IOT standard document and its Indiana Administrative Code rule were not found. |
| Revised Section 508 Standards ([access-board.gov](https://www.access-board.gov/ict/)) | Federal agencies; WCAG 2.0 AA. Applies here only through Indiana law. Meeting WCAG 2.1 AA covers it. | 2018 | Official pages |

## How it is tested
- `npm test` (frontend): axe-core on every view in jsdom (all WCAG 2.0, 2.1, 2.2 A and AA rules except color contrast), plus keyboard and screen reader behavior tests in `frontend/test/keyboard.test.tsx`.
- `npm run test:e2e -w frontend` (Playwright with installed Chrome, dev server running): axe-core with color contrast in light and dark mode on every view, 320 px reflow, the largest text size, and a keyboard-only walk with a visible focus check at every stop.
- Not done yet: testing by daily screen reader users (JAWS, NVDA, VoiceOver), and a formal audit.

## Status by criterion
"Supports" means automated and manual checks pass. Criteria not listed (audio, video, captions, time limits, and similar) do not apply: the app has no media, no time limits, and no moving content.

| WCAG 2.1 | Status | Notes |
| --- | --- | --- |
| 1.1.1 Non-text content | Supports | Decorative dots are hidden from screen readers; icons have text labels. Uploaded originals are filer content (see known limits). |
| 1.3.1 Info and relationships | Supports | Real headings, lists, tables with column headers, labeled form fields, ARIA tabs. |
| 1.3.2 Meaningful sequence, 1.3.3 Sensory characteristics | Supports | |
| 1.3.4 Orientation, 1.3.5 Identify input purpose | Supports | Name field uses `autocomplete="name"`. |
| 1.4.1 Use of color | Supports | Highlights use a line style per kind plus a numbered marker read as "Note n". Bands and statuses always have text. |
| 1.4.3 Contrast (minimum), 1.4.11 Non-text contrast | Supports | axe in light and dark mode. Disabled buttons use a dashed border and do not rely on fading. |
| 1.4.4 Resize text, 1.4.10 Reflow, 1.4.12 Text spacing | Supports | Text size control (up to 133%), rem units, no sideways scroll at 320 px. |
| 1.4.13 Content on hover or focus | Supports | Tooltips open on hover and focus, stay while hovered, close with Escape, and are linked with `aria-describedby`. |
| 2.1.1 Keyboard, 2.1.2 No keyboard trap | Supports | Tabs use arrow keys, Home, and End. Filing text box is scrollable by keyboard. |
| 2.4.1 Bypass blocks | Supports | Skip to main content link. |
| 2.4.2 Page titled | Supports | "View or filing title \| Clerk Assist". |
| 2.4.3 Focus order | Supports | Focus moves to the page heading after navigation, and to the marker after Show in text. |
| 2.4.6 Headings and labels, 2.4.7 Focus visible | Supports | 3 px focus outline on every control. |
| 2.5.3 Label in name | Supports | |
| 3.1.1 Language of page, 3.1.2 Language of parts | Supports | `lang="en"` on the page; the original-language pane gets its own `lang`. |
| 3.2.1 On focus, 3.2.2 On input | Supports | Queue filters update the list without moving focus. |
| 3.3.1 Error identification, 3.3.2 Labels or instructions | Supports | Errors use `role="alert"`; upload fields have visible hints tied by `aria-describedby`. |
| 4.1.2 Name, role, value; 4.1.3 Status messages | Supports | Loading and progress use `role="status"`. |

WCAG 2.2 extras also handled: 2.4.11 Focus not obscured (scroll padding under the sticky decision bar) and 2.5.8 Target size (24 px minimum).

## Known limits
- Uploaded original documents are shown as received and may not be accessible. The extracted text is the accessible version.
- OCR text may contain errors.
- The accessibility contact is a placeholder ([open question 11](open-questions.md)).
- Not yet tested with daily screen reader users.
