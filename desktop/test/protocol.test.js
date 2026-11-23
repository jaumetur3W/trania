const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { resolveAsset } = require("../protocol");

const root = path.resolve("/srv/renderer");

test("sirve index.html para rutas de la SPA", () => {
  assert.strictEqual(resolveAsset(root, "trania://admin/"), path.join(root, "index.html"));
  assert.strictEqual(resolveAsset(root, "trania://admin/members/123"), path.join(root, "index.html"));
});
test("sirve recursos con extensión", () => {
  assert.strictEqual(resolveAsset(root, "trania://admin/assets/index-abc.js"), path.join(root, "assets", "index-abc.js"));
});
test("nunca sale de la carpeta del build y rechaza hosts ajenos", () => {
  for (const u of ["trania://admin/../../etc/passwd.txt", "trania://admin/%2e%2e/%2e%2e/etc/passwd.txt", "trania://admin/a/..%2f..%2fx.txt"]) {
    const r = resolveAsset(root, u);
    assert.ok(r === null || r.startsWith(root + path.sep), `${u} -> ${r}`);
  }
  assert.strictEqual(resolveAsset(root, "trania://evil/index.html"), null);
  assert.strictEqual(resolveAsset(root, "https://admin/index.html"), null);
  assert.strictEqual(resolveAsset(root, "trania://admin/%00.js"), null);
});
