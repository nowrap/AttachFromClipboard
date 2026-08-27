/**
 * Builds a throw-away copy of the add-on that additionally contains the
 * SelfTest experiment API, and a Thunderbird profile it can be tested in.
 *
 *   node tools/build-testaddon.mjs <workdir>
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const addonSource = path.join(repo, "clipboard@ganss.org");

const workdir = path.resolve(process.argv[2] ?? path.join(repo, ".testrun"));
const harness = process.argv[3]
    ? path.resolve(process.argv[3])
    : path.join(workdir, "harness");
const addonTarget = path.join(workdir, "addon");
const profile = path.join(workdir, "profile");
const reportPath = path.join(workdir, "report.json");

fs.rmSync(addonTarget, { recursive: true, force: true });
fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(workdir, { recursive: true });

fs.cpSync(addonSource, addonTarget, { recursive: true });
fs.cpSync(path.join(harness, "SelfTest"), path.join(addonTarget, "api", "SelfTest"), { recursive: true });
fs.cpSync(path.join(harness, "selftest.mjs"), path.join(addonTarget, "selftest.mjs"));

// Declare the extra experiment API and drop the version bound, so the profile
// never app-disables the add-on for compatibility reasons.
const manifestPath = path.join(addonTarget, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
manifest.experiment_apis.SelfTest = {
    schema: "api/SelfTest/schema.json",
    parent: { scopes: ["addon_parent"], paths: [["SelfTest"]], script: "api/SelfTest/implementation.js" }
};
for (const key of ["applications", "browser_specific_settings"]) {
    delete manifest[key]?.gecko?.strict_max_version;
}
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

// Kick off the self test once the background script has finished its setup.
const backgroundPath = path.join(addonTarget, "background.js");
fs.appendFileSync(
    backgroundPath,
    '\nconst { runSelfTest } = await import("./selftest.mjs");\nawait runSelfTest();\n'
);

const prefs = `
// -- account so that compose windows can be opened -------------------------
user_pref("mail.accountmanager.accounts", "account1");
user_pref("mail.accountmanager.defaultaccount", "account1");
user_pref("mail.accountmanager.localfoldersserver", "server1");
user_pref("mail.account.lastKey", 1);
user_pref("mail.account.account1.server", "server1");
user_pref("mail.account.account1.identities", "id1");
user_pref("mail.identity.id1.fullName", "Selftest");
user_pref("mail.identity.id1.useremail", "selftest@example.invalid");
user_pref("mail.identity.id1.smtpServer", "smtp1");
user_pref("mail.identity.id1.valid", true);
user_pref("mail.server.server1.type", "none");
user_pref("mail.server.server1.hostname", "Local Folders");
user_pref("mail.server.server1.name", "Local Folders");
user_pref("mail.server.server1.userName", "nobody");
user_pref("mail.server.server1.directory-rel", "[ProfD]Mail/Local Folders");
user_pref("mail.smtpservers", "smtp1");
user_pref("mail.smtp.defaultserver", "smtp1");
user_pref("mail.smtpserver.smtp1.hostname", "localhost");
user_pref("mail.smtpserver.smtp1.username", "nobody");

// -- unsigned experiment add-ons -------------------------------------------
user_pref("xpinstall.signatures.required", false);
user_pref("extensions.experiments.enabled", true);
user_pref("extensions.experiments.suppressed", false);
user_pref("extensions.autoDisableScopes", 0);
user_pref("extensions.enabledScopes", 15);
user_pref("extensions.update.enabled", false);
user_pref("extensions.langpacks.signatures.required", false);

// -- keep the run unattended ------------------------------------------------
user_pref("extensions.attachfromclipboard.selftest.output", ${JSON.stringify(reportPath)});
user_pref("mail.compose.autosave", false);
user_pref("mail.compose.autosaveinterval", 0);
user_pref("mail.provider.suppress_dialog_on_startup", true);
user_pref("mail.rights.version", 1);
user_pref("mail.shell.checkDefaultClient", false);
user_pref("mailnews.start_page.enabled", false);
user_pref("mail.spotlight.firstRunDone", true);
user_pref("app.update.auto", false);
user_pref("app.update.enabled", false);
user_pref("datareporting.policy.dataSubmissionPolicyBypassNotification", true);
user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);
user_pref("browser.dom.window.dump.enabled", true);
user_pref("javascript.options.showInConsole", true);
user_pref("devtools.errorconsole.enabled", true);
user_pref("browser.shell.checkDefaultBrowser", false);
user_pref("network.dns.offline-localhost", true);
`;

fs.mkdirSync(path.join(profile, "extensions"), { recursive: true });
fs.writeFileSync(path.join(profile, "prefs.js"), prefs.trimStart());
fs.cpSync(addonTarget, path.join(profile, "extensions", "clipboard@ganss.org"), { recursive: true });

fs.rmSync(reportPath, { force: true });

console.log(JSON.stringify({ workdir, profile, addonTarget, reportPath }, null, 2));
