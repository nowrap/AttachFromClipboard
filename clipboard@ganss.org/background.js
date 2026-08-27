import * as clipboard from "./clipboard.mjs"

// Legacy: Inject menu into all already open compose windows, and into any new
//         compose window being opened.
// Note:   Can be removed once a proper context for the composer's attach menu
//         has been implemented (compose_attachment_area and compose_menu_attach).
let windows = await browser.windows.getAll({ windowTypes: ["messageCompose"] })
for (let window of windows) {
    await browser.AttachMenu.inject(window.id);
}
browser.windows.onCreated.addListener(async window => {
    if (window.type == "messageCompose") {
        await browser.AttachMenu.inject(window.id);
    }
});

async function reportError(error) {
    console.error("Attach from Clipboard:", error);
    try {
        await browser.notifications.create({
            type: "basic",
            iconUrl: browser.runtime.getURL("assets/icon.svg"),
            title: browser.i18n.getMessage("errorTitle"),
            message: `${browser.i18n.getMessage("errorMessage")}\n${error?.message ?? error}`
        });
    } catch (e) {
        // Notifications are a nicety, never let them mask the original error.
        console.error("Attach from Clipboard: could not show notification", e);
    }
}

async function insertFromClipboard(tab) {
    try {
        await clipboard.insertFromClipboard(tab);
    } catch (e) {
        await reportError(e);
    }
}

messenger.commands.onCommand.addListener((name, tab) => {
    if (name == "insert_from_clipboard") {
        insertFromClipboard(tab);
    }
})
messenger.AttachMenu.onClicked.addListener(tab => {
    insertFromClipboard(tab);
});
