import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SupportPlainText } from "./support-plain-text";

describe("support text rendering", () => {
  it("encodes untrusted markup instead of creating HTML elements", () => {
    const text = "<script>synthetic fixture</script><img src='fixture'>";
    const html = renderToStaticMarkup(
      <p>
        <SupportPlainText text={text} />
      </p>,
    );
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img");
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img");
  });
  it("preserves ordinary message text and whitespace", () => {
    expect(
      renderToStaticMarkup(
        <p>
          <SupportPlainText text={"Olá & obrigado\nPedido 123"} />
        </p>,
      ),
    ).toBe("<p>Olá &amp; obrigado\nPedido 123</p>");
  });
  it("renders missing content safely", () => {
    expect(
      renderToStaticMarkup(
        <p>
          <SupportPlainText text={null} />
        </p>,
      ),
    ).toBe("<p></p>");
  });
});
