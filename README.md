# Marko

<div align="center">

<img src="./build/icon-512.png" alt="Marko logo" width="120" height="120" />

### One calm app to read and edit Markdown, Word, Excel, PDF, images and code

[![Version](https://img.shields.io/badge/version-2.0.0-1d3f94.svg?style=for-the-badge)](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/latest)
[![Platforms](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Android%20%7C%20iOS%20%7C%20Web-1d3f94.svg?style=for-the-badge)](#download)
[![License](https://img.shields.io/badge/license-MIT-purple.svg?style=for-the-badge)](./LICENSE)

[Download](#download) · [What it opens](#what-marko-opens) · [Features](#features) · [Assistant](#writing-assistant) · [Shortcuts](#keyboard-shortcuts) · [Build it yourself](#build-it-yourself)

</div>

---

Marko started as a Markdown reader. Version 2 opens the files you actually get sent: Word documents, spreadsheets, PDFs, pictures and source code. It runs on your device, works offline, and has no account.

## Download

Get the files from the [latest release](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/latest).

| Your device | File |
| :--- | :--- |
| Windows, 64-bit (most PCs) | [`Marko-Setup-2.0.0-x64.exe`](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/download/v2.0.0/Marko-Setup-2.0.0-x64.exe) |
| Android phone or tablet | [`Marko-2.0.0.apk`](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/download/v2.0.0/Marko-2.0.0.apk) |
| Mac with Apple chip (M1 and later) | [`Marko-2.0.0-mac-apple-silicon.dmg`](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/download/v2.0.0/Marko-2.0.0-mac-apple-silicon.dmg) |
| Mac with Intel chip | [`Marko-2.0.0-mac-intel.dmg`](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/download/v2.0.0/Marko-2.0.0-mac-intel.dmg) |
| iPhone or iPad (sideload) | [`Marko-2.0.0-ios-unsigned.ipa`](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/download/v2.0.0/Marko-2.0.0-ios-unsigned.ipa) |

Each release also has `SHA256SUMS.txt` so you can check a download.

### First-time install notes

- **Windows:** the installer isn't signed with a paid certificate yet, so SmartScreen may show "Windows protected your PC". Choose **More info**, then **Run anyway**.
- **Android:** the APK is signed with Marko's release key. Because it comes from outside the Play Store, Android asks you to allow installing from your browser or file manager, and Play Protect may offer to scan it.
- **Android, upgrading from 1.x:** version 2 uses a new signing key. Uninstall the old Marko first, then install 2.0.0.
- **Mac:** the app isn't notarized by Apple. The first time, right-click Marko in Applications and choose **Open**.
- **iPhone and iPad:** the `.ipa` is unsigned. Install it with a sideloading tool such as AltStore or Sideloadly, which signs it with your own Apple ID.

## What Marko opens

| Kind | File types | Read | Edit and save |
| :--- | :--- | :---: | :---: |
| Markdown | `.md` `.markdown` `.mdx` | Yes | Yes |
| Word | `.docx` | Yes | Yes, as text and structure |
| Spreadsheets | `.xlsx` `.xlsm` `.xls` `.ods` `.csv` `.tsv` | Yes | Yes |
| PDF | `.pdf` | Yes | Pages, notes, forms, signature |
| Images | `.png` `.jpg` `.gif` `.webp` `.svg` `.bmp` `.avif` `.ico` | Yes | No |
| Text and code | `.txt` `.json` `.xml` `.yaml` `.html` `.css` `.js` `.py` and about 80 more | Yes, with syntax colors | Yes |

## Features

### Reading and writing
- Files open in a clean reading view first. Switch to **Edit** or **Side by side** when you want to change something.
- GitHub Flavored Markdown: tables, task lists, callouts (`> [!NOTE]`), footnotes.
- Math with KaTeX, diagrams with Mermaid, code coloring for 100+ languages.
- Formatting bar: H1, H2, H3, bold, italic, underline, strikethrough, highlight, lists, quotes, tables, links.
- **Find** (`Ctrl+F`) and **Find and replace** (`Ctrl+H`) in Markdown, text and Word documents.
- Contents panel that follows where you are in the document.
- Day, Night and Sepia themes, three typefaces, adjustable text size and line width.
- Focus mode, drafts that survive a crash, starred and recent files on the home screen.
- Export to PDF, a standalone web page, or Markdown.

### Word documents
- Opens `.docx` as editable text: headings, bold, italic, underline, highlight, lists, tables, links and pictures.
- Saves back to `.docx`. Marko asks before replacing your original, or saves a copy.

### Spreadsheets
- Several sheets per file, add a sheet, edit any cell, formula bar.
- Formulas recalculate as you type: `SUM`, `AVERAGE`, `IF`, `VLOOKUP` and several hundred more, including references to other sheets.
- Select a range (Shift+click) to see Sum, Average and Count.
- Insert and delete rows or columns, sort A to Z or Z to A.
- Saves in the format you opened: `.xlsx`, `.xls`, `.ods`, `.csv` or `.tsv`.

### PDF
- Smooth page view with selectable text and zoom.
- Rotate, delete, reorder pages. Add the pages of another PDF. Save chosen pages as a new PDF.
- Type text on a page, highlight an area, draw and place your signature, fill in form fields.
- Undo for every change, then **Save** or save a copy.
- **Edit as text** copies the text of a PDF into a new Markdown document.

## Writing assistant

The assistant can proofread, summarize, tighten, outline and translate the open document, and shows a line-by-line comparison before any change is applied. It uses open-weight models only, and you choose where it runs:

| Option | What it is | Needs |
| :--- | :--- | :--- |
| **Free online** | Free models through [OpenRouter](https://openrouter.ai) | Your own free key from openrouter.ai/keys. About 50 questions a day. |
| **Ollama on this computer** | Any model you've pulled, for example `qwen3:8b` | [Ollama](https://ollama.com) running locally. Private and offline. |
| **Other server** | Any OpenAI-compatible server: LM Studio, llama.cpp, OpenRouter, Groq | The server address and your own key |

Nothing is sent anywhere until you send a message. With **Free online**, the message and the part of the document it needs go to OpenRouter and the model provider, who may log free requests. With Ollama, nothing leaves your computer. No API key is built into the app.

## Good to know

Marko is honest about what it does not do yet:

- **Word:** page layout is simplified when you save. Columns, headers, footers, comments, tracked changes and text boxes are not kept. Fonts and colors are reset to a clean default.
- **Excel:** cell colors, fonts, borders, charts, pivot tables and macros are not shown and may be lost when you save an `.xlsx`. On a sheet that contains formulas, inserting, deleting and sorting rows or columns is turned off so formulas can't break. Very large sheets show the first 2,000 rows and 200 columns; the rest is kept when you save.
- **PDF:** you can add to a page, but existing text in a PDF can't be edited in place. Password-protected PDFs open for reading only. Typed text uses the standard Helvetica font, so characters outside Western European languages are replaced with `?`.

## Keyboard shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl/Cmd + O` | Open a file |
| `Ctrl/Cmd + S` | Save |
| `Ctrl/Cmd + N` | New document |
| `Ctrl/Cmd + E` | Switch between reading and editing |
| `Ctrl/Cmd + F` | Find |
| `Ctrl/Cmd + H` | Find and replace |
| `Ctrl/Cmd + U` | Underline (in the editor) |
| `Ctrl/Cmd + J` | Assistant |
| `Ctrl/Cmd + B` | Show or hide the side panel |
| `Ctrl/Cmd + P` | Print or save as PDF |
| `F11` | Focus mode |
| `F1` | Help and updates |
| `Esc` | Close a dialog, the find bar, or a PDF tool |

In a spreadsheet: arrow keys move, `F2` or double-click edits, `Enter` and `Tab` confirm, `Delete` clears, Shift+click selects a range.

## Build it yourself

You need [Node.js](https://nodejs.org/) 20 or newer.

```bash
git clone https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor.git
cd Marko---Markdown-.md-file-Viewer-and-editor
npm install
npm run dev              # web app at http://localhost:5173
npm run electron:start   # desktop app
```

| Target | Command | Needs |
| :--- | :--- | :--- |
| Windows installer (x64) | `npm run dist:win` | Windows |
| macOS disk images (Intel and Apple chip) | `npm run dist:mac` | macOS |
| Android APK | `npm run build:android` | JDK 21, Android SDK |
| iOS project | `npm run build:ios`, then open `ios/App` in Xcode | macOS, Xcode |

**Android signing.** A release build is signed only when `android/keystore.properties` exists (`storeFile`, `storePassword`, `keyAlias`, `keyPassword`) or the `MARKO_KEYSTORE_*` environment variables are set. Both the keystore and that file are git-ignored. Never commit them.

**Releases.** Pushing a tag like `v2.0.0` runs `.github/workflows/release.yml`, which builds Windows, Android, macOS and iOS and publishes the release with checksums.

### Built with

Vite, Electron, Capacitor · marked, DOMPurify, KaTeX, Mermaid, highlight.js · pdf.js and pdf-lib · mammoth, turndown and docx · SheetJS and fast-formula-parser. Every file feature is written from scratch on these open-source libraries.

### Project layout

```
electron/        Desktop shell (main process, preload bridge)
android/  ios/   Capacitor mobile projects and native file plugins
src/
  main.js              App controller
  formats.js           File type registry, Word <-> Markdown
  sheet-view.js        Spreadsheet viewer and editor
  pdf-view.js          PDF viewer and editor
  ai-service.js        Assistant providers
  assistant-ui.js      Assistant panel
  markdown-parser.js   Markdown, math, diagrams, code coloring
  design.css           Visual design and themes
```

## Contributing

Issues and pull requests are welcome. Please read the [Contributing Guide](./CONTRIBUTING.md), the [Code of Conduct](./CODE_OF_CONDUCT.md) and the [Security Policy](./SECURITY.md).

## License

[MIT](./LICENSE) © 2026 Arunjay Patel ([UXxArunjay](https://github.com/UXxArunjay))
