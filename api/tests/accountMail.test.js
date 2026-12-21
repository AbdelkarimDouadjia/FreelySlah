import test from "node:test";
import assert from "node:assert/strict";
import { renderAccountMail } from "../services/accountMail.js";

for (const [locale, expected] of [["fr", "Vérifiez"], ["ar", "تأكيد"], [false, "Verify"]]) {
  test(`account messages render in ${locale || "fallback English"} without sending mail`, () => {
    const req = { acceptsLanguages: (...options) => options.includes(locale) && locale };
    const subjects = new Set();
    for (const kind of ["verify", "reset", "change", "changed", "requested"]) {
      const link = ["verify", "reset", "change"].includes(kind);
      const value = link ? "https://example.test/confirm?a=1&b=2" : "test&other@example.test";
      const { subject, html, text } = renderAccountMail(req, "user@example.test", kind, value, link ? 12 : undefined);
      if (kind === "verify") assert.ok(subject.startsWith(expected));
      subjects.add(subject);
      assert.ok(html.includes(`lang="${locale || "en"}" dir="${locale === "ar" ? "rtl" : "ltr"}"`));
      assert.ok(text.includes(value));
      assert.ok(html.includes(value.replace("&", "&amp;")));
      assert.equal(html.includes("<a href="), link);
      assert.equal(text.includes("12"), link);
      assert.doesNotMatch(text, /undefined|\{\{hours\}\}/);
    }
    assert.equal(subjects.size, 5);
  });
}
