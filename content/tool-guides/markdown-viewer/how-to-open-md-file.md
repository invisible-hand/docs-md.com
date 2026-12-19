---
title: How to Open a .md File on Any Device
h1: How do I open a .md file?
description: A .md file is plain text, so any text editor opens it. How to see it formatted on Windows, Mac, Linux, iPhone, Android, in VS Code or a browser.
tool: markdown-viewer
updated: 2026-12-19
related: /markdown-viewer/open-md-file-windows, /markdown-viewer/open-md-file-mac, /markdown-viewer/open-md-file-linux, /markdown-viewer/open-md-file-iphone-android
---
Open it in any text editor, such as Notepad, TextEdit or VS Code. A .md file is plain text, so it opens anywhere, but you see the raw markdown symbols. To see it formatted, with real headings, lists and tables, open it in a markdown viewer or in an editor that has a preview.

Which program does that depends on the device. The table gives the short answer for each one, and the linked guide has the steps.

| Device | Raw text | Formatted view | Steps |
|---|---|---|---|
| Windows | Notepad | Recent Windows 11 Notepad, VS Code's preview, or a browser viewer | [Windows guide](/markdown-viewer/open-md-file-windows) |
| Mac | TextEdit | A browser viewer, a Quick Look extension, or VS Code's preview | [Mac guide](/markdown-viewer/open-md-file-mac) |
| Linux | GNOME Text Editor, Kate, `less` | `glow` in a terminal, Kate's Document Preview, VS Code, or a browser viewer | [Linux guide](/markdown-viewer/open-md-file-linux) |
| iPhone, iPad | The Files app preview | A browser viewer in Safari, or a markdown app | [Phone guide](/markdown-viewer/open-md-file-iphone-android) |
| Android | Any text app | A browser viewer in Chrome, or a markdown app | [Phone guide](/markdown-viewer/open-md-file-iphone-android) |
| Browser, no install | Plain text when opened directly | The [markdown viewer](/markdown-viewer) | [Chrome guide](/markdown-viewer/view-markdown-in-chrome) |
| VS Code | Opens as source | Ctrl+Shift+V (Cmd+Shift+V on a Mac) | [VS Code guide](/markdown-viewer/preview-markdown-in-vs-code) |

## What is a .md file?

It is a markdown document: plain text in which ordinary characters mark the formatting. `#` at the start of a line makes a heading, `**` around words makes them bold, `-` starts a list item, and vertical bars draw a table. The format was designed to read well even unformatted, which is why a text editor is a usable fallback. Its media type is `text/markdown`, registered in [RFC 7763](https://www.rfc-editor.org/rfc/rfc7763.html), which lists `.md` and `.markdown` as its file extensions. You come across `.md` files as README and changelog files in software projects, as documentation, as notes from apps that store notes as markdown, and as documents exported from AI chat tools.

## How do I open a .md file without installing anything?

Use a browser-based viewer. It works the same on Windows, macOS, Linux, ChromeOS, iPhone and Android:

1. Open the [markdown viewer](/markdown-viewer) in any browser.
2. Drag the `.md` file onto the viewer panel, or click **Open .md file** and pick it. On a phone, the button opens the system file picker.
3. Click **Hide source** for a full-width reading view, and use the outline to jump between headings.

The browser reads the file locally and does not upload it. The viewer renders GitHub Flavored Markdown, so headings, tables, task lists, footnotes, highlighted code and Mermaid diagrams all appear as they would on GitHub. You can also paste markdown text into the editor, or paste a GitHub file link and click **Load from URL**. Opening a `.md` file directly in Chrome or another browser, without a viewer page or an extension, shows plain text, because browsers do not render markdown on their own.

## How do I make one program open all .md files?

Set that program as the default app for the `.md` file type. Each system has its own place for it:

- **Windows:** open **Settings**, then **Apps**, then **Default apps**, type `.md` in the search box, select the result and choose an app, as [Microsoft describes](https://support.microsoft.com/en-us/windows/change-default-programs-in-windows-e5d82cad-17d1-c53b-3505-f10a32e1894d). The [Windows guide](/markdown-viewer/open-md-file-windows) also covers the right-click route through **Open with**.
- **Mac:** select a `.md` file in Finder, choose **File**, then **Get Info**, open the **Open with** section, pick the app from the pop-up menu and click **Change All**, following [Apple's instructions](https://support.apple.com/guide/mac-help/choose-an-app-to-open-a-file-on-mac-mh35597/mac).
- **Linux:** in GNOME Files, right-click a `.md` file, choose **Open With…**, select the app, turn on **Always use for this file type** and click **Open**. Older GNOME releases use **Properties**, **Open With**, **Set as default**. On any desktop, `xdg-mime default` sets it from a terminal; the [Linux guide](/markdown-viewer/open-md-file-linux) has the command.

Choose an app that renders markdown if you mainly read these files, or a text editor if you mainly change them. A browser makes a poor default for local `.md` files, because without an extension it shows plain text.

## Why does my .md file show # and * symbols?

Because you are looking at the source, not the rendered document. A text editor shows exactly what is in the file, and the `#` and `*` are formatting instructions that only a markdown renderer turns into headings and bold text. Open the file in a viewer or an editor's preview to see the formatting. If some symbols still show in a viewer, the markdown is usually slightly off, for example `#Title` with no space after the `#`. [Why a .md file shows # and * symbols](/markdown-viewer/why-md-file-shows-symbols) explains what each mark means and the common causes.

## How do I open a README.md file?

The same way as any other `.md` file: a README is an ordinary markdown file with a conventional name. If it belongs to a GitHub repository, the repository's front page already shows it formatted, and the [GitHub README viewer](/github-readme-viewer) reads it from the repository with its relative links and images working. For a README you downloaded on its own, any option in the table above works. [How to open a README.md file](/readme-generator/how-to-open-readme-md) covers the README case in more detail, including files named `README.rst` or `README` with no extension.

## Is it safe to open a .md file?

Yes. A `.md` file is text, and opening it in a text editor or a viewer does not run anything. The care needed is with what the document contains. A rendered file can have links that point anywhere, exactly like a web page, so check the address before you follow a link from an unknown sender. A README may tell you to paste install commands into a terminal; those are only as trustworthy as the project they come from.

## What is the difference between .md and .markdown files?

There is none in the content: both extensions are the same format, and RFC 7763 lists both for `text/markdown`. `.mdx` is different: it is markdown with embedded JSX components, used by some documentation sites, and a markdown viewer renders the markdown parts and shows the components as text or skips them. A `.txt` file that contains markdown opens in the viewer the same way as a `.md` file.

## Can I edit a .md file?

Yes, in any text editor, because markdown is plain text. Save it as plain text with the `.md` extension; in TextEdit on a Mac, choose **Format**, **Make Plain Text** first so the file is not turned into rich text. To check the result as you write, use an editor with a preview, such as VS Code with **Ctrl+K V** (**Cmd+K V** on a Mac) for a side-by-side view. [Markdown reader vs editor](/markdown-viewer/md-file-reader-vs-editor) explains when a reader is enough and when an editor is worth installing.

## Why does double-clicking a .md file open the wrong program?

Your system opens a file with whatever app is registered for its extension. On a fresh machine there may be none, so the system asks you to choose. A developer tool you installed may have registered itself for `.md`. Set the app you want as the default, as described above, and every `.md` file opens in it from then on.

## Which option should I pick?

For a file someone sent you, the browser viewer: nothing to install, the most complete rendering, and the file stays on your device. If you write markdown regularly, VS Code with its side-by-side preview, or a dedicated markdown editor. If you live in a terminal, `glow`. If you need to send the formatted document to someone else, see [how to share a rendered markdown file](/markdown-viewer/render-markdown-to-pdf-or-link) as a PDF or a link.
