import { buildEmailTemplate } from "../src/utils/notificationTemplates";
import { escapeHtml, escapeRegex } from "../src/utils/text";

describe("text utils", () => {
  it("escapes HTML special characters", () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;");
  });

  it("escapes regex metacharacters so the result matches literally", () => {
    const input = "(a+)+$[.*?]";
    expect(new RegExp(escapeRegex(input)).test(`prefix ${input} suffix`)).toBe(true);
    expect(new RegExp(escapeRegex(input)).test("aaaa")).toBe(false);
  });
});

describe("email template", () => {
  it("escapes user-provided content in the HTML body", () => {
    const { html, text } = buildEmailTemplate({
      title: '<img src=x onerror="alert(1)">',
      message: "a & b",
      type: "SYSTEM",
      actorName: "<b>Eve</b>"
    });

    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>Eve");
    expect(html).toContain("&lt;img");
    expect(html).toContain("a &amp; b");
    expect(text).toContain('<img src=x onerror="alert(1)">');
  });
});
