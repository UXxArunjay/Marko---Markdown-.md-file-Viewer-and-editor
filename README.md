# Marko: Free Markdown Viewer & Editor for Windows, macOS, Android and iOS (also opens Word, Excel, PDF)

<div align="center">

<img src="./build/icon-512.png" alt="Marko - free open-source Markdown viewer and editor logo" width="120" height="120" />

### The free, open-source, offline Markdown reader and editor that also opens Word (.docx), Excel (.xlsx), PDF, images and code

[![Release](https://img.shields.io/github/v/release/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor?style=for-the-badge&color=1d3f94)](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/total?style=for-the-badge&color=1d3f94)](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases)
[![Stars](https://img.shields.io/github/stars/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor?style=for-the-badge&color=1d3f94)](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/stargazers)
[![License: MIT](https://img.shields.io/badge/license-MIT-purple.svg?style=for-the-badge)](./LICENSE)
[![Platforms](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Android%20%7C%20iOS%20%7C%20Web-1d3f94.svg?style=for-the-badge)](#download-marko)

[Download](#download-marko) · [Why Marko](#why-marko) · [File types](#what-marko-opens) · [Features](#features) · [Read aloud](#read-aloud-offline-text-to-speech) · [AI assistant](#ai-writing-assistant) · [Shortcuts](#keyboard-shortcuts) · [FAQ](#faq) · [Build](#build-it-yourself)

</div>

---

**Marko** is a free, open-source **Markdown viewer and editor** (`.md` file reader) for **Windows, macOS, Android, iPhone/iPad and the web**. It works fully **offline**, needs **no account**, and opens the files people actually send you: **Word documents (.docx), Excel spreadsheets (.xlsx, .csv), PDFs, images, and source code**. It has a clean reading view, a live split-screen editor, Day / Night / Sepia themes, math, diagrams, spreadsheet formulas, PDF tools, an optional AI writing assistant, and **offline read-aloud (text-to-speech) with downloadable neural voices**.

If you searched for a *markdown reader*, *markdown editor for Windows*, *open .md file on Android*, *free Typora alternative*, *offline markdown app*, *docx and xlsx viewer*, or *PDF editor with Markdown*, Marko is built for that.

## Why Marko

| You want | Marko gives you |
| :--- | :--- |
| A simple `.md` file viewer | Opens Markdown in a calm reading view first, edit only when you want |
| One app instead of five | Markdown, Word, Excel, PDF, images and code in one window |
| Privacy | Everything runs on your device. No account, no tracking, no cloud |
| Works everywhere | Windows, macOS, Android, iOS and a web version from one codebase |
| Free forever | MIT licence, no ads, no paywall, no sign-up |
| Accessibility | Zoom with `Ctrl +` / `Ctrl -` and pinch, read-aloud, three themes, adjustable fonts |

## Download Marko

Get the files from the [**latest release**](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/latest).

| Your device | File |
| :--- | :--- |
| Windows 10 / 11, 64-bit | [`Marko-Setup-2.1.1-x64.exe`](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/download/v2.1.1/Marko-Setup-2.1.1-x64.exe) |
| Android phone or tablet | [`Marko-2.1.1.apk`](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/download/v2.1.1/Marko-2.1.1.apk) |
| Mac with Apple chip (M1 and later) | [`Marko-2.1.1-mac-apple-silicon.dmg`](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/download/v2.1.1/Marko-2.1.1-mac-apple-silicon.dmg) |
| Mac with Intel chip | [`Marko-2.1.1-mac-intel.dmg`](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/download/v2.1.1/Marko-2.1.1-mac-intel.dmg) |
| iPhone or iPad (sideload) | [`Marko-2.1.1-ios-unsigned.ipa`](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/releases/download/v2.1.1/Marko-2.1.1-ios-unsigned.ipa) |

Every release includes `SHA256SUMS.txt` so you can verify your download.

### First-time install notes

- **Windows:** the installer isn't signed with a paid certificate yet, so SmartScreen may show "Windows protected your PC". Choose **More info**, then **Run anyway**. Updating over an older Marko closes the running app for you and keeps your settings and data.
- **Android:** the APK is signed with Marko's release key. Because it comes from outside the Play Store, Android asks you to allow installs from your browser or file manager. If you are upgrading from 1.x, uninstall the old Marko first.
- **Mac:** the app isn't notarized by Apple. The first time, right-click Marko in Applications and choose **Open**.
- **iPhone and iPad:** the `.ipa` is unsigned. Install it with AltStore or Sideloadly, which sign it with your own Apple ID.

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

### Markdown reading and writing
- Clean reading view first; switch to **Edit** or **Side by side** (live preview) when you want to change something.
- GitHub Flavored Markdown: tables, task lists, callouts (`> [!NOTE]`), footnotes.
- Math with **KaTeX**, diagrams with **Mermaid**, syntax highlighting for 100+ languages.
- Formatting bar: H1, H2, H3, bold, italic, underline, strikethrough, highlight, lists, quotes, tables, links.
- **Find** (`Ctrl+F`) and **Find and replace** (`Ctrl+H`).
- Contents panel that follows where you are in the document.
- **Day, Night and Sepia** themes, three typefaces, adjustable text size and line width.
- **Zoom** with `Ctrl +`, `Ctrl -`, `Ctrl 0`, `Ctrl + mouse wheel`, and two-finger **pinch** on touchpads and touchscreens.
- Focus mode, drafts that survive a crash, starred and recent files.
- Export to PDF, a standalone web page, or Markdown.

### Word (.docx) viewer and editor
- Opens `.docx` as editable text: headings, bold, italic, underline, highlight, lists, tables, links and pictures.
- Saves back to `.docx`; Marko asks before replacing your original, or saves a copy.

### Excel and CSV spreadsheet viewer and editor
- Multiple sheets, formula bar, edit any cell.
- Formulas recalculate as you type: `SUM`, `AVERAGE`, `IF`, `VLOOKUP` and several hundred more, including references to other sheets.
- Select a range to see Sum, Average and Count. Insert and delete rows or columns, sort A to Z.
- Saves in the format you opened: `.xlsx`, `.xls`, `.ods`, `.csv` or `.tsv`.

### PDF viewer and editor
- Smooth page view with selectable text and zoom.
- Rotate, delete and reorder pages, merge another PDF, save chosen pages as a new PDF.
- Type text, highlight, draw and place your signature, fill in form fields, with undo.
- **Edit as text** turns a PDF into a Markdown document.

### Read aloud (offline text-to-speech)
- Click the speaker button to hear any document or the text you selected, with Play, Pause, Stop and speed control.
- Works on your device: uses your system voices instantly, and you can **download open-source neural voices** inside Marko and use them **fully offline** afterwards: natural **HD voices (Kokoro, English and Hindi)** and many more languages through Piper.
- **Text to audio converter:** turn any document into an **MP3 or WAV** file with **Save as audio**.
- Nothing is sent to any server when reading aloud.

### AI writing assistant
The assistant can proofread, summarize, tighten, outline and translate the open document, and shows a line-by-line comparison before any change is applied. You choose where it runs:

| Option | What it is | Needs |
| :--- | :--- | :--- |
| **Free online** | Free models through [OpenRouter](https://openrouter.ai) | Your own free key from [openrouter.ai/keys](https://openrouter.ai/keys) |
| **Ollama on this computer** | Any model you've pulled, for example `qwen3:8b` | [Ollama](https://ollama.com) running locally. Private and offline |
| **Other server** | Any OpenAI-compatible server: LM Studio, llama.cpp, OpenRouter, Groq | Server address and your own key |

In **Assistant settings**, **Find models** lists the available models with a link to each model's page and to where you can get an API key. Nothing is sent anywhere until you send a message, and no API key is built into the app.

## Good to know

- **Word:** page layout is simplified when you save. Columns, headers, footers, comments, tracked changes and text boxes are not kept.
- **Excel:** cell colors, fonts, borders, charts, pivot tables and macros are not shown and may be lost when saving an `.xlsx`. Very large sheets show the first 2,000 rows and 200 columns.
- **PDF:** existing text can't be edited in place. Password-protected PDFs open read-only.
- **Read aloud voices:** system voices depend on your device. Languages missing from the downloadable neural voices can use the voices installed in your system settings.

## Keyboard shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl/Cmd + O` | Open a file |
| `Ctrl/Cmd + S` | Save |
| `Ctrl/Cmd + N` | New document |
| `Ctrl/Cmd + E` | Switch between reading and editing |
| `Ctrl/Cmd + F` / `H` | Find / Find and replace |
| `Ctrl/Cmd + +` / `-` / `0` | Zoom in / out / reset |
| `Ctrl/Cmd + J` | Assistant |
| `Ctrl/Cmd + B` | Show or hide the side panel |
| `Ctrl/Cmd + P` | Print or save as PDF |
| `F11` | Focus mode |
| `F1` | Help and updates |
| `Esc` | Close a dialog, the find bar, or a PDF tool |

## FAQ

**What is Marko?**
A free, open-source Markdown viewer and editor that also opens Word, Excel, PDF, images and code, on Windows, macOS, Android and iOS.

**How do I open a `.md` file on Windows or Android?**
Install Marko, then double-click the `.md` file (Windows) or choose Marko when Android asks which app should open it.

**Is Marko really free? Does it collect data?**
Yes, it is free under the MIT licence. There are no ads, no accounts and no analytics. Files stay on your device.

**Does Marko work offline?**
Yes. Reading, editing, spreadsheets, PDF tools and read-aloud (after you download a voice) all work without internet. Only the optional online AI assistant needs a connection.

**Is Marko a Typora, Obsidian or MarkText alternative?**
It is a lightweight alternative for reading and editing single Markdown files on any device, with the extra ability to open Office and PDF files. It is not a notes-vault or knowledge-graph app.

**Can Marko edit Word documents and Excel spreadsheets?**
Yes, basic editing: text and structure in `.docx`, cell values and formulas in spreadsheets. See [Good to know](#good-to-know) for limits.

**Can Marko read Markdown aloud?**
Yes. Use the speaker button. Voices run locally; you can download neural voices once and use them offline.

**Is there a Linux version?**
Not yet in the releases, but you can [build it yourself](#build-it-yourself) from source or use the web version.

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
| macOS disk images | `npm run dist:mac` | macOS |
| Android APK | `npm run build:android` | JDK 21, Android SDK |
| iOS project | `npm run build:ios`, then open `ios/App` in Xcode | macOS, Xcode |

**Android signing.** A release build is signed only when `android/keystore.properties` exists or the `MARKO_KEYSTORE_*` environment variables are set. Both the keystore and that file are git-ignored. Never commit them.

**Releases.** Pushing a tag like `v2.1.1` runs `.github/workflows/release.yml`, which builds Windows, Android, macOS and iOS and publishes the release with checksums.

### Built with

Vite, Electron, Capacitor · marked, DOMPurify, KaTeX, Mermaid, highlight.js · pdf.js and pdf-lib · mammoth, turndown and docx · SheetJS and fast-formula-parser · Kokoro-82M (Apache-2.0) and Piper TTS (MIT) via ONNX Runtime Web.

### Project layout

```
electron/        Desktop shell (main process, preload bridge)
android/  ios/   Capacitor mobile projects and native file plugins
src/
  main.js              App controller
  formats.js           File type registry, Word <-> Markdown
  sheet-view.js        Spreadsheet viewer and editor
  pdf-view.js          PDF viewer and editor
  read-aloud.js        Read aloud panel and voice manager
  zoom-manager.js      Keyboard, wheel and pinch zoom
  ai-service.js        Assistant providers
  markdown-parser.js   Markdown, math, diagrams, code coloring
  design.css           Visual design and themes
```

## Contributing

Issues, ideas and pull requests are welcome. If Marko helps you, please **star the repository** so more people can find it. Read the [Contributing Guide](./CONTRIBUTING.md), the [Code of Conduct](./CODE_OF_CONDUCT.md) and the [Security Policy](./SECURITY.md).

## Join the team

Anyone can contribute: fork the repo, make your change on a branch and open a pull request. Good first tasks are labelled `good first issue`.

Want to become a regular member of the Marko team (collaborator access)? Email **business.arunjay@gmail.com** with your GitHub username and a link to your work or a short note on what you would like to build. You can also start a conversation in [GitHub Discussions](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/discussions).
## License

[MIT](./LICENSE) © 2026 Arunjay Patel ([UXxArunjay](https://github.com/UXxArunjay))

<sub>Keywords: markdown viewer, markdown editor, markdown reader, md file viewer, md file editor, open .md file, offline markdown app, free typora alternative, docx viewer, xlsx viewer, csv editor, pdf editor, text to speech, read aloud markdown, electron, capacitor, windows, macos, android, ios, open source.</sub>
