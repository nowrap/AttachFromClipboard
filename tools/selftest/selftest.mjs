/**
 * Automated end-to-end check of the add-on inside a real Thunderbird.
 * Only present in the test build produced by tools/build-testaddon.mjs.
 */
import { insertFromClipboard } from "./clipboard.mjs";
import { canEncode, transcodeImage } from "./images.mjs";
import { DEFAULTS, TARGET_IMAGE_FORMATS, getSettings } from "./settings.mjs";

const PROBE_TYPES = [
    "image/png", "image/jpeg", "image/jpg", "image/webp", "image/avif",
    "image/gif", "image/bmp", "text/html", "text/plain", "text/unicode"
];

const STEP_TIMEOUT_MS = 30000;

const report = { startedAt: new Date().toISOString(), steps: [], results: {} };
let outputPath = "";

async function flush() {
    if (!outputPath) {
        return;
    }
    try {
        await browser.SelfTest.writeReport(outputPath, JSON.stringify(report, null, 2));
    } catch (e) {
        console.error("selftest: could not write report", e);
    }
}

function withTimeout(name, promise) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`timed out after ${STEP_TIMEOUT_MS} ms`)), STEP_TIMEOUT_MS);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Runs one step, records the outcome and persists the report immediately. */
async function step(name, fn) {
    const started = Date.now();
    report.steps.push({ name, state: "running" });
    const entry = report.steps.at(-1);
    await flush();
    try {
        const value = await withTimeout(name, Promise.resolve().then(fn));
        entry.state = "ok";
        entry.ms = Date.now() - started;
        report.results[name] = value;
        await flush();
        return value;
    } catch (e) {
        entry.state = "failed";
        entry.ms = Date.now() - started;
        entry.error = `${e.name}: ${e.message}`;
        entry.stack = e.stack;
        await flush();
        return undefined;
    }
}

function sniff(bytes) {
    const ascii = (from, to) => String.fromCharCode(...bytes.slice(from, to));
    if (bytes[0] == 0x89 && ascii(1, 4) == "PNG") return "image/png";
    if (bytes[0] == 0xff && bytes[1] == 0xd8 && bytes[2] == 0xff) return "image/jpeg";
    if (ascii(0, 4) == "RIFF" && ascii(8, 12) == "WEBP") return "image/webp";
    if (ascii(4, 8) == "ftyp" && ["avif", "avis"].includes(ascii(8, 12))) return "image/avif";
    if (ascii(0, 4) == "GIF8") return "image/gif";
    if (ascii(0, 2) == "BM") return "image/bmp";
    return "unknown/" + ascii(0, 8).replace(/[^\x20-\x7e]/g, ".");
}

async function describeAttachments(tabId) {
    const attachments = await browser.compose.listAttachments(tabId);
    const described = [];
    for (const attachment of attachments) {
        const entry = { name: attachment.name, size: attachment.size };
        try {
            const file = await browser.compose.getAttachmentFile(attachment.id);
            const bytes = new Uint8Array(await file.arrayBuffer());
            entry.size = bytes.length;
            entry.sniffedType = sniff(bytes);
            if (entry.sniffedType.startsWith("image/")) {
                const bitmap = await createImageBitmap(new Blob([bytes], { type: entry.sniffedType }));
                entry.width = bitmap.width;
                entry.height = bitmap.height;
                bitmap.close();
            }
        } catch (e) {
            entry.readBackError = `${e.name}: ${e.message}`;
        }
        described.push(entry);
    }
    return described;
}

/** Opens a compose tab, applies settings, runs fn, then closes the tab again. */
async function withSettings(settings, run) {
    await browser.storage.local.clear();
    await browser.storage.local.set(settings);
    const tab = await browser.compose.beginNew();
    try {
        return await run(tab);
    } finally {
        try {
            await browser.tabs.remove(tab.id);
        } catch (e) {
            console.error("selftest: could not close compose tab", e);
        }
    }
}

async function probeClipboardRead() {
    const variants = {
        unsanitizedAll: () => navigator.clipboard.read({ unsanitized: ["text/html", "image/png", "text/plain"] }),
        unsanitizedHtml: () => navigator.clipboard.read({ unsanitized: ["text/html"] }),
        plain: () => navigator.clipboard.read()
    };
    const result = {};
    for (const [name, read] of Object.entries(variants)) {
        try {
            const items = await withTimeout(name, read());
            result[name] = { ok: true, types: items.map(i => i.types) };
        } catch (e) {
            result[name] = { ok: false, error: `${e.name}: ${e.message}` };
        }
    }
    return result;
}

async function encoderBenchmark() {
    const items = await navigator.clipboard.read();
    const item = items.find(i => i.types.some(t => t.startsWith("image/")));
    if (!item) {
        return { error: "no image on the clipboard" };
    }
    const type = item.types.find(t => t.startsWith("image/"));
    const blob = await item.getType(type);

    const results = { source: { type, size: blob.size } };
    for (const target of TARGET_IMAGE_FORMATS) {
        if (!canEncode(target)) {
            results[target] = { supported: false };
            continue;
        }
        results[target] = { supported: true, byQuality: {} };
        for (const quality of [0.6, 0.82, 0.95]) {
            try {
                results[target].byQuality[quality] =
                    (await transcodeImage(blob, { type: target, quality, maxDimension: 0 })).size;
            } catch (e) {
                results[target].byQuality[quality] = `error: ${e.message}`;
            }
        }
        try {
            results[target].scaled800 =
                (await transcodeImage(blob, { type: target, quality: 0.82, maxDimension: 800 })).size;
        } catch (e) {
            results[target].scaled800 = `error: ${e.message}`;
        }
    }
    return results;
}

export async function runSelfTest() {
    outputPath = await browser.SelfTest.getOutputPath();

    await step("encoders", () =>
        Object.fromEntries(PROBE_TYPES.filter(t => t.startsWith("image/")).map(t => [t, canEncode(t)])));

    await step("clipboardItemSupports", () =>
        Object.fromEntries(PROBE_TYPES.map(t => {
            try {
                return [t, ClipboardItem.supports(t)];
            } catch (e) {
                return [t, `error: ${e.message}`];
            }
        })));

    await step("clipboardRead", probeClipboardRead);
    await step("benchmark", encoderBenchmark);

    await step("scenario:defaultsThrice", () => withSettings({}, async tab => {
        await insertFromClipboard(tab);
        await insertFromClipboard(tab);
        await insertFromClipboard(tab);
        return { settings: DEFAULTS, attachments: await describeAttachments(tab.id) };
    }));

    for (const format of TARGET_IMAGE_FORMATS) {
        await step(`scenario:${format}`, () => withSettings(
            { imageFormat: format, imageQuality: 0.82 },
            async tab => {
                await insertFromClipboard(tab);
                return await describeAttachments(tab.id);
            }
        ));
    }

    await step("scenario:jpegScaledCounter", () => withSettings(
        {
            imageFormat: "image/jpeg", imageQuality: 0.7, maxDimension: 800,
            filenamePrefix: "screenshot"
        },
        async tab => {
            await insertFromClipboard(tab);
            await insertFromClipboard(tab);
            return await describeAttachments(tab.id);
        }
    ));

    await step("scenario:timestampScheme", () => withSettings(
        { filenameScheme: "timestamp", filenamePrefix: "stamped" },
        async tab => {
            await insertFromClipboard(tab);
            await insertFromClipboard(tab);
            return await describeAttachments(tab.id);
        }
    ));

    await step("legacyMigration", async () => {
        await browser.storage.local.clear();
        await browser.storage.local.set({ preferred_image_format: "image/webp" });
        const migrated = await getSettings();
        await browser.storage.local.clear();
        return migrated;
    });

    // The injected menu entries only exist while a compose window is open.
    await step("composeMenus", async () => {
        const tab = await browser.compose.beginNew();
        try {
            return await browser.SelfTest.checkComposeMenus();
        } finally {
            await browser.tabs.remove(tab.id);
        }
    });

    // Drive the whole chain the way a user does: XUL menu entry -> experiment
    // event -> background listener -> attachment.
    for (const menuId of [
        "menu_AttachPopup_clipboard",
        "button-attachPopup_clipboard",
        "msgComposeAttachmentListContext_clipboard"
    ]) {
        await step(`menuClick:${menuId}`, () => withSettings(
            { imageFormat: "image/jpeg", filenamePrefix: "viamenu" },
            async tab => {
                const dispatch = await browser.SelfTest.clickAttachMenu(menuId);
                if (String(dispatch).startsWith("ERROR")) {
                    throw new Error(dispatch);
                }
                // The event travels through the parent process, give it a moment.
                for (let i = 0; i < 40; i++) {
                    const attachments = await browser.compose.listAttachments(tab.id);
                    if (attachments.length > 0) {
                        return await describeAttachments(tab.id);
                    }
                    await new Promise(resolve => setTimeout(resolve, 100));
                }
                throw new Error("no attachment appeared within 4 s");
            }
        ));
    }

    // The options page is an extension page, so it can be driven from an iframe
    // inside the background page.
    await step("optionsPage", async () => {
        await browser.storage.local.clear();
        const frame = document.createElement("iframe");
        frame.src = browser.runtime.getURL("options/options.html");
        document.body.appendChild(frame);
        try {
            await new Promise((resolve, reject) => {
                frame.onload = resolve;
                frame.onerror = () => reject(new Error("options page failed to load"));
            });
            // Give the module script its turn.
            await new Promise(resolve => setTimeout(resolve, 500));

            const doc = frame.contentDocument;
            const select = doc.getElementById("imageFormat");
            const result = {
                formatOptions: Array.from(select.options).map(o => ({ value: o.value, label: o.textContent })),
                unsupportedHint: doc.getElementById("unsupportedHint").hidden
                    ? null
                    : doc.getElementById("unsupportedHint").textContent,
                qualityRowHiddenForDefault: doc.getElementById("qualityRow").hidden,
                previewForDefault: doc.getElementById("filenamePreview").textContent,
                untranslated: Array.from(doc.querySelectorAll("[data-l10n-content]"))
                    .filter(e => !e.textContent.trim())
                    .map(e => e.getAttribute("data-l10n-content"))
            };

            // Pick JPEG and check that the quality row appears and is persisted.
            select.value = "image/jpeg";
            select.dispatchEvent(new frame.contentWindow.Event("change"));
            await new Promise(resolve => setTimeout(resolve, 300));
            result.qualityRowHiddenForJpeg = doc.getElementById("qualityRow").hidden;
            result.previewForJpeg = doc.getElementById("filenamePreview").textContent;

            const prefix = doc.getElementById("filenamePrefix");
            prefix.value = "my:shot";
            prefix.dispatchEvent(new frame.contentWindow.Event("change"));
            const dimension = doc.getElementById("maxDimension");
            dimension.value = "1200";
            dimension.dispatchEvent(new frame.contentWindow.Event("change"));
            await new Promise(resolve => setTimeout(resolve, 300));

            const scheme = doc.getElementById("filenameScheme");
            result.schemeOptions = Array.from(scheme.options).map(o => ({ value: o.value, label: o.textContent }));
            result.schemeDefault = scheme.value;
            scheme.value = "timestamp";
            scheme.dispatchEvent(new frame.contentWindow.Event("change"));
            await new Promise(resolve => setTimeout(resolve, 300));
            result.previewForTimestamp = doc.getElementById("filenamePreview").textContent;

            result.sanitizedPrefixInUi = prefix.value;
            result.stored = await browser.storage.local.get(null);
            result.effectiveSettings = await getSettings();
            return result;
        } finally {
            frame.remove();
            await browser.storage.local.clear();
        }
    });

    await step("commandRegistration", () => browser.commands.getAll());

    await step("notifications", async () => {
        const id = await browser.notifications.create({
            type: "basic",
            iconUrl: browser.runtime.getURL("assets/icon.svg"),
            title: "selftest",
            message: "selftest"
        });
        await browser.notifications.clear(id);
        return { created: id };
    });

    report.finishedAt = new Date().toISOString();
    report.ok = report.steps.every(s => s.state == "ok");
    await flush();
    await browser.SelfTest.quit();
}
