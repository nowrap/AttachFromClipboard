/**
 * End-to-end run of the add-on inside a real Thunderbird (Windows only).
 *
 *   node tools/run-selftest.mjs [--keep] [--thunderbird <path>]
 *
 * Builds a throw-away copy of the add-on including the SelfTest experiment API,
 * creates a scratch profile with a dummy local account, puts a generated
 * screenshot on the clipboard and lets the add-on drive itself. The result ends
 * up in .testrun/report.json.
 */
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "..");
const workdir = path.join(repo, ".testrun");
const harness = path.join(here, "selftest");
const reportPath = path.join(workdir, "report.json");

const args = process.argv.slice(2);
const keep = args.includes("--keep");
const thunderbird = args.includes("--thunderbird")
    ? args[args.indexOf("--thunderbird") + 1]
    : findThunderbird();

const TIMEOUT_MS = 300000;

function findThunderbird() {
    const candidates = [
        path.join(process.env["ProgramFiles"] ?? "", "Mozilla Thunderbird", "thunderbird.exe"),
        path.join(process.env["ProgramFiles(x86)"] ?? "", "Mozilla Thunderbird", "thunderbird.exe"),
        path.join(process.env["LOCALAPPDATA"] ?? "", "Mozilla Thunderbird", "thunderbird.exe")
    ];
    const found = candidates.find(candidate => candidate && fs.existsSync(candidate));
    if (!found) {
        throw new Error("Thunderbird not found, pass --thunderbird <path>");
    }
    return found;
}

function run(label, file, argv) {
    process.stdout.write(`${label}... `);
    execFileSync(file, argv, { stdio: ["ignore", "pipe", "inherit"] });
    console.log("done");
}

run("building test add-on", process.execPath, [
    path.join(here, "build-testaddon.mjs"), workdir, harness
]);

run("putting a screenshot on the clipboard", path.join(
    process.env["SystemRoot"] ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"
), [
    "-STA", "-NoProfile", "-ExecutionPolicy", "Bypass",
    "-File", path.join(here, "make-clipboard-image.ps1")
]);

console.log(`running ${path.basename(thunderbird)} against ${path.join(workdir, "profile")}`);
const child = spawn(thunderbird, ["-no-remote", "-profile", path.join(workdir, "profile")], {
    stdio: ["ignore", fs.openSync(path.join(workdir, "stdout.log"), "w"),
        fs.openSync(path.join(workdir, "stderr.log"), "w")]
});

const killTimer = setTimeout(() => {
    console.error(`Thunderbird did not finish within ${TIMEOUT_MS / 1000} s, killing it`);
    child.kill("SIGKILL");
}, TIMEOUT_MS);

child.on("exit", () => {
    clearTimeout(killTimer);
    report();
});

function report() {
    if (!fs.existsSync(reportPath)) {
        console.error("No report was written. See", path.join(workdir, "stderr.log"));
        process.exitCode = 1;
        return;
    }

    const result = JSON.parse(fs.readFileSync(reportPath, "utf8"));
    console.log();
    for (const step of result.steps) {
        const state = step.state == "ok" ? "PASS" : "FAIL";
        console.log(`${state}  ${String(step.ms ?? "").padStart(5)} ms  ${step.name}` +
            (step.error ? `\n        ${step.error}` : ""));
    }
    console.log(`\nreport: ${reportPath}`);

    if (!keep) {
        fs.rmSync(path.join(workdir, "profile"), { recursive: true, force: true });
    }
    process.exitCode = result.ok ? 0 : 1;
}
