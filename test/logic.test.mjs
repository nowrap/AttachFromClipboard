import assert from "node:assert/strict";
import { test } from "node:test";

import { buildUniqueName, formatTimestamp, getExtension } from "../clipboard@ganss.org/filenames.mjs";
import { clampMaxDimension, clampQuality, sanitizePrefix } from "../clipboard@ganss.org/settings.mjs";

const DATE = new Date(2026, 7, 27, 14, 30, 45);

test("formatTimestamp is sortable and zero padded", () => {
    assert.equal(formatTimestamp(DATE), "20260827-143045");
    assert.equal(formatTimestamp(new Date(2026, 0, 2, 3, 4, 5)), "20260102-030405");
});

test("getExtension maps media types, unknown types become .txt", () => {
    assert.equal(getExtension("image/jpeg"), "jpg");
    assert.equal(getExtension("image/jpg"), "jpg");
    assert.equal(getExtension("image/avif"), "avif");
    assert.equal(getExtension("image/webp"), "webp");
    assert.equal(getExtension("text/html"), "html");
    assert.equal(getExtension("text/plain"), "txt");
    assert.equal(getExtension("application/octet-stream"), "txt");
});

test("the counter scheme numbers repeated attaches consecutively", () => {
    const taken = new Set();
    const opts = { prefix: "clipboard", scheme: "counter", extension: "jpg", takenNames: taken };
    assert.equal(buildUniqueName(opts), "clipboard-1.jpg");
    assert.equal(buildUniqueName(opts), "clipboard-2.jpg");
    assert.equal(buildUniqueName(opts), "clipboard-3.jpg");
});

test("the counter scheme skips numbers already used in the message", () => {
    const taken = new Set(["clipboard-1.png", "clipboard-2.png"]);
    const opts = { prefix: "clipboard", scheme: "counter", extension: "png", takenNames: taken };
    assert.equal(buildUniqueName(opts), "clipboard-3.png");
    assert.equal(buildUniqueName(opts), "clipboard-4.png");
});

test("the prefix is used verbatim", () => {
    const taken = new Set();
    const opts = { prefix: "document", scheme: "counter", extension: "png", takenNames: taken };
    assert.equal(buildUniqueName(opts), "document-1.png");
    assert.equal(buildUniqueName(opts), "document-2.png");
});

test("counters are kept per extension, not globally", () => {
    const taken = new Set();
    const base = { prefix: "clipboard", scheme: "counter", takenNames: taken };
    assert.equal(buildUniqueName({ ...base, extension: "jpg" }), "clipboard-1.jpg");
    assert.equal(buildUniqueName({ ...base, extension: "txt" }), "clipboard-1.txt");
    assert.equal(buildUniqueName({ ...base, extension: "jpg" }), "clipboard-2.jpg");
});

test("timestamp names are unique for repeated attaches in the same second", () => {
    const taken = new Set();
    const opts = { prefix: "clipboard", scheme: "timestamp", extension: "jpg", takenNames: taken, date: DATE };
    assert.equal(buildUniqueName(opts), "clipboard-20260827-143045.jpg");
    assert.equal(buildUniqueName(opts), "clipboard-20260827-143045-2.jpg");
    assert.equal(buildUniqueName(opts), "clipboard-20260827-143045-3.jpg");
});

test("collision detection is case insensitive", () => {
    const taken = new Set(["clipboard-1.png"]);
    assert.equal(
        buildUniqueName({ prefix: "Clipboard", scheme: "counter", extension: "png", takenNames: taken }),
        "Clipboard-2.png"
    );
});

test("an unknown scheme falls back to numbering", () => {
    const taken = new Set();
    assert.equal(
        buildUniqueName({ prefix: "clipboard", scheme: "nonsense", extension: "png", takenNames: taken }),
        "clipboard-1.png"
    );
});

test("clampQuality keeps values inside the encoder range", () => {
    assert.equal(clampQuality(0.5), 0.5);
    assert.equal(clampQuality(0), 0.1);
    assert.equal(clampQuality(5), 1);
    assert.equal(clampQuality("nonsense"), 0.82);
    assert.equal(clampQuality(undefined), 0.82);
});

test("clampMaxDimension treats 0 and garbage as unlimited", () => {
    assert.equal(clampMaxDimension(0), 0);
    assert.equal(clampMaxDimension(-4), 0);
    assert.equal(clampMaxDimension("abc"), 0);
    assert.equal(clampMaxDimension("1600"), 1600);
    assert.equal(clampMaxDimension(5), 16);
    assert.equal(clampMaxDimension(999999), 20000);
});

test("sanitizePrefix strips path separators and falls back to the default", () => {
    assert.equal(sanitizePrefix("shot"), "shot");
    assert.equal(sanitizePrefix("../../etc/passwd"), "etcpasswd");
    assert.equal(sanitizePrefix('a:b*c?d"e<f>g|h'), "abcdefgh");
    assert.equal(sanitizePrefix("   "), "clipboard");
    assert.equal(sanitizePrefix("..."), "clipboard");
    assert.equal(sanitizePrefix(undefined), "clipboard");
});

test("sanitizePrefix also strips Windows path separators", () => {
    assert.equal(sanitizePrefix(String.raw`C:\temp\shot`), "Ctempshot");
});
