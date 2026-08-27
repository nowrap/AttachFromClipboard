"use strict";

(function (exports) {
  var SelfTest = class extends ExtensionCommon.ExtensionAPI {
    getAPI() {
      return {
        SelfTest: {
          async getOutputPath() {
            return Services.prefs.getStringPref(
              "extensions.attachfromclipboard.selftest.output", "");
          },
          async writeReport(path, json) {
            // Always emit to stdout as well, so a failing file write still
            // leaves us with the report.
            dump("<<<SELFTEST>>>" + json.replace(/\r?\n/g, " ") + "<<<END>>>\n");
            await IOUtils.writeUTF8(PathUtils.normalize(path), json);
          },
          async checkComposeMenus() {
            const IDS = [
              "menu_AttachPopup_clipboard",
              "button-attachPopup_clipboard",
              "msgComposeAttachmentListContext_clipboard",
            ];
            let result = [];
            for (const window of Services.wm.getEnumerator("msgcompose")) {
              let found = {};
              for (const id of IDS) {
                const el = window.document.getElementById(id);
                found[id] = el ? (el.getAttribute("label") || "(no label)") : null;
              }
              const menu = window.document.getElementById("menu_AttachPopup");
              found.fileMenuOrder = menu
                ? Array.from(menu.children).map(c => c.id || c.tagName)
                : null;
              result.push(found);
            }
            return result;
          },
          async clickAttachMenu(elementId) {
            const window = Services.wm.getMostRecentWindow("msgcompose");
            if (!window) {
              throw new Error("no compose window open");
            }
            const element = window.document.getElementById(elementId);
            if (!element) {
              throw new Error(`element ${elementId} not found`);
            }
            try {
              const event = window.document.createEvent("xulcommandevent");
              // type, canBubble, cancelable, view, detail, ctrl, alt, shift,
              // meta, button, sourceEvent, inputSource
              event.initCommandEvent(
                "command", true, true, window, 0, false, false, false, false, 0, null, 0);
              element.dispatchEvent(event);
              return "dispatched";
            } catch (e) {
              // Report instead of throwing, the generic ExtensionError that a
              // throw turns into hides what actually went wrong.
              return `ERROR ${e.name}: ${e.message} @ ${e.fileName}:${e.lineNumber}`;
            }
          },
          async log(message) {
            dump("<<<SELFTEST-LOG>>> " + message + "\n");
          },
          async quit() {
            Services.startup.quit(
              Services.startup.eAttemptQuit | Services.startup.eForceQuit);
          },
        },
      };
    }
  };
  exports.SelfTest = SelfTest;
})(this);
