# Marko guide

Marko opens, reads and edits your documents on Windows, macOS, Android, iPhone and iPad, and in the browser. It works offline.

## What Marko opens

| File | Read | Edit | Save back |
| --- | --- | --- | --- |
| Markdown (`.md`, `.markdown`) | Yes | Yes | Yes |
| Text and code (`.txt`, `.json`, `.py`, `.js`, `.html`, `.csv` as text and many more) | Yes, with colours for code | Yes | Yes |
| Word (`.docx`) | Yes | Yes, as formatted text | Yes, as `.docx` |
| Excel and spreadsheets (`.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv`) | Yes, every sheet | Yes, cell by cell | Yes, in the same format |
| PDF | Yes, with selectable text | Copy the text into a new document with **Edit as text** | No |
| Images (`.png`, `.jpg`, `.gif`, `.webp`, `.svg`) | Yes | No | No |

Older `.doc` files are not supported; save them as `.docx` first.

### Word files

Marko turns a Word file into editable text with headings, lists, tables, links and images. When you save, it writes a new `.docx`. Text and structure are kept; page layout, headers and footers, comments, tracked changes and custom fonts are simplified. The first time you save, Marko asks whether to replace the original or save a copy.

### Spreadsheets

Click a cell to select it and see its value in the bar at the top. Double-click (or type in the bar) to change it, then press **Enter** to move down or **Tab** to move right. Start with `=` to enter a formula, for example `=SUM(B2:B10)`. Formulas are saved and recalculated by Excel when the file is opened there. Use **Add row**, **Add column** and **Add sheet** to grow the workbook. Cell colours, charts and pictures inside spreadsheets may not survive saving.

## Opening files

- Click **Open** (or press `Ctrl+O`), or drag a file onto the window.
- On Windows, right-click a file and choose **Open with, Marko**. To make Marko the default, go to **Help, About, Choose default app**.
- On Android, open a file from your file manager and pick Marko.
- Recent and starred files are on the home screen and in the side panel.

## Reading and editing

- **Read** shows the document as a page. **Edit** shows the plain text. **Side by side** shows both.
- `Ctrl+E` switches between reading and editing.
- The formatting bar above the editor adds headings, lists, tables, links and more.
- Unsaved changes show a small dot next to the file name. Marko asks before closing or opening another file, and keeps a recovery copy if the app closes unexpectedly.

## Finding things

- `Ctrl+F` finds text in the document. Press **Enter** for the next match.
- **Contents** in the side panel lists every heading. Click one to jump to it.

## Saving and sharing

- `Ctrl+S` saves to the same file. If the file came from somewhere Marko can't write to, it asks where to save.
- The share menu (arrow icon) prints or saves as PDF, saves a web page (`.html`) or a Markdown copy, and copies text.
- On Android, saving opens the system "Save to" screen so you can choose a folder.

## Assistant

Press `Ctrl+J` (or tap **Assistant** on a phone) to ask questions about the open document or ask for changes. Suggested edits come with **Review changes**, which shows exactly what would change before you accept it.

The assistant uses open models only. Choose where it runs in its settings:

- **Free online**: free models through OpenRouter. Create a free key at openrouter.ai/keys (no card) and paste it in Assistant settings. About 50 questions a day. Free model providers may log what you send.
- **Ollama on this computer**: private and offline. Install [Ollama](https://ollama.com), run `ollama pull qwen3:8b`, then pick this option.
- **Other server**: any OpenAI-compatible server such as LM Studio, llama.cpp, OpenRouter or Groq, with your own key.

Your document is sent to the service you choose. Use Ollama to keep everything on your machine.

## Appearance

- **Day**, **Night** and **Sepia** are in the appearance menu (half-filled circle icon).
- **Text size and font** changes the reading font (Book, Clean or Typewriter), text size and line width.
- **Focus mode** (`F11`) hides everything except the page. Press `Esc` to leave.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Ctrl+O` | Open a file |
| `Ctrl+S` | Save |
| `Ctrl+N` | New document |
| `Ctrl+E` | Read or edit |
| `Ctrl+F` | Find |
| `Ctrl+B` | Side panel |
| `Ctrl+J` | Assistant |
| `Ctrl+P` | Print or save as PDF |
| `F11` | Focus mode |
| `F1` | Help and updates |

On a Mac, use `Cmd` instead of `Ctrl`.

## Getting help

Report problems or ask for features on [GitHub](https://github.com/UXxArunjay/Marko---Markdown-.md-file-Viewer-and-editor/issues).
