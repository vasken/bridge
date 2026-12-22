import assert from "node:assert/strict";
import test from "node:test";

test("only our own invitations open a table in the app", async () => {
  process.env.NEXT_PUBLIC_APP = "1";
  process.env.NEXT_PUBLIC_SITE_URL = "https://bridge.test";
  const { invitedTo, tableHref, serverUrl, socketUrl } = await import("./platform");
  assert.equal(invitedTo("https://bridge.test/t/abcDEF1234"), "abcDEF1234");
  assert.equal(invitedTo("https://bridge.test/t/abcDEF1234/?x=1"), "abcDEF1234");
  for (const other of ["https://evil.test/t/abcDEF1234", "https://bridge.test/t/short", "https://bridge.test/play", "nonsense"])
    assert.equal(invitedTo(other), null);
  assert.equal(tableHref("abcDEF1234", { seat: "E" }), "/t/?id=abcDEF1234&seat=E");
  assert.equal(serverUrl("/api/guest"), "https://bridge.test/api/guest");
  assert.equal(socketUrl("/x"), "wss://bridge.test/x");
});
