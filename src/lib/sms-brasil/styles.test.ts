import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");
describe("SMS scoped visual safeguards", () => {
  it("keeps the brighter error text confined to the SMS dark theme", () => {
    const theme = css.match(/\.sms-theme \{([^}]+)\}/)?.[1];
    expect(theme).toContain("--destructive: oklch(0.70 0.19 25)");
    expect(css.match(/--destructive: oklch\(0\.70 0\.19 25\)/g)).toHaveLength(1);
  });
  it("allows long service names and purchase actions to wrap without forcing wide dialogs", () => {
    expect(css).toMatch(
      /\.sms-purchase-modal dd\s*\{[^}]*min-width: 0;[^}]*overflow-wrap: anywhere;/,
    );
    expect(css).toMatch(/\.sms-purchase-modal \.sms-purchase-actions\s*\{ flex-wrap: wrap;/);
  });
  it("respects reduced motion on SMS loading and entry effects", () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*\.sms-theme main, \.sms-admin, \.sms-wait \{ animation: none;/,
    );
  });
});
