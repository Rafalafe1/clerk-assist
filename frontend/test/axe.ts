// Runs axe-core against WCAG 2.0, 2.1 and 2.2 A and AA rules.
// Color contrast needs real layout, so it is checked in the browser (e2e), not in jsdom.
import axe from "axe-core";

export async function violations(root: Element = document.body): Promise<string[]> {
  const r = await axe.run(root, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] },
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return r.violations.map((v) => `${v.id} (${v.impact}): ${v.help} x${v.nodes.length} e.g. ${v.nodes[0]?.target.join(" ")}`);
}
