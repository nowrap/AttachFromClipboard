# Attach from clipboard in Thunderbird

Allows you to create file attachments directly from the system clipboard, making
it easy to attach screenshots without a detour into a graphics program. Works for
HTML and plain text messages.

This is a fork of [mganss/AttachFromClipboard](https://github.com/mganss/AttachFromClipboard)
with two additions:

* compatibility with current Thunderbird releases (tested against 153.1.1)
* a configurable attachment format, size limit and file name scheme

The following media types are supported:

* Images (png, jpg, webp, gif) — the target format is configurable
* HTML (e.g. by copying from a browser)
* Text
* URLs

The extension can be accessed through the following paths:

* File → Attach → From clipboard
* Attach toolbar button menu → From clipboard
* Context menu of attachments panel → Attach from clipboard
* <kbd>Ctrl+Shift+I</kbd> (configurable in the add-on manager)

## Options

Tools → Add-ons → Extensions → Attach from Clipboard → Options.

| Option | Meaning |
| --- | --- |
| Attach images as | Target format. `Keep clipboard format` attaches the bytes the clipboard hands over (PNG for screenshots). Formats this Thunderbird has no encoder for are not offered. |
| Quality | Encoder quality for JPEG/WebP/AVIF, 10–100 %. Default 82 %. |
| Scale down to at most | Longest edge in pixels, `0` keeps the original size. |
| File name prefix | The part before the number, default `clipboard`. Set it to `document`, `screenshot` or anything else you like. |
| Numbering | `Numbered` gives `clipboard-1.jpg`, `clipboard-2.jpg`, … `Date and time` gives `clipboard-20260827-143045.jpg`. |

Attaching repeatedly never reuses a file name. With numbering the lowest free
number is picked, counted against the attachments already in the message, so a
second paste becomes `-2` rather than overwriting `-1`. The number is per
extension, so a screenshot and a text snippet can both be `-1`.

### What the formats buy you

Measured with a 1920×1080 screenshot, PNG from the clipboard = 152 KB:

| Format | q60 | q82 | q95 | q82 scaled to 800 px |
| --- | --- | --- | --- | --- |
| PNG | 152 KB | 152 KB | 152 KB | 72 KB |
| JPEG | 84 KB | 112 KB | 276 KB | 31 KB |
| WebP | 38 KB | 50 KB | 82 KB | 14 KB |
| AVIF | no encoder in Thunderbird 153 | | | |

WebP is the sweet spot: roughly a third of the PNG size and, unlike JPEG, it
keeps transparency. AVIF is offered automatically as soon as Thunderbird ships
an AV1 image encoder — Gecko can currently only decode AVIF, not encode it.

## Installation

Build the add-on and install the resulting `clipboard.xpi`:

```sh
npm install
npm run dist
```

In Thunderbird: Tools → Add-ons → Extensions → gear icon → *Install Add-on From
File…*. Because this fork is not signed by addons.thunderbird.net, the profile
needs `xpinstall.signatures.required` set to `false` in Settings → General →
Config Editor.

## Attach a screenshot (Windows)

1. Press <kbd>PrtSc</kbd> (full desktop, <kbd>Alt+PrtSc</kbd> for active window only)
2. Press <kbd>Ctrl+Shift+I</kbd> in the compose window in Thunderbird

## Development

```sh
npm test           # unit tests for file naming and settings handling
npm run dist       # build clipboard.xpi
npm run selftest   # end-to-end run inside a real Thunderbird (Windows)
```

`npm run selftest` builds a throw-away copy of the add-on with an extra
`SelfTest` experiment API, creates a scratch Thunderbird profile with a dummy
local account, puts a generated screenshot on the clipboard, and drives the
whole add-on — encoder probing, every configurable format, all three menu
entries, the options page — writing the result to `.testrun/report.json`.

## License

MIT<br>
Icon composed from icons by [icomoon](https://icomoon.io/) licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/)
