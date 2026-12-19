---
title: How to Open a .md File on Linux (GUI or Terminal)
h1: How do I open a .md file on Linux?
description: A .md file is plain text, so any Linux editor or less opens it. How to see it formatted: glow, Kate's preview, VS Code or a browser viewer.
tool: markdown-viewer
updated: 2026-12-19
related: /markdown-viewer/how-to-open-md-file, /markdown-viewer/preview-markdown-in-vs-code, /markdown-viewer/why-md-file-shows-symbols, /readme-generator/how-to-open-readme-md
---
Open it in your desktop's text editor, or run `less notes.md` in a terminal. A .md file is plain text, so both work, but you see the raw markdown symbols. To read it formatted, use `glow` in the terminal, Kate's Document Preview plugin, VS Code's preview (Ctrl+Shift+V) or a markdown viewer in your browser.

Markdown writes formatting with ordinary characters: `#` before a heading, `**` around bold text, `-` at the start of a list item, pipes for a table. Nothing in the file runs when you open it, so any of the routes below is safe, and none of them change the file. The examples use a file called `notes.md`; replace it with your own file name. Which route fits depends on where you already work: a terminal, a KDE or GNOME desktop, a code editor, or just a browser.

## How do I read a .md file in the terminal?

Use `less` to page through it, or `cat` to print it in one go:

```bash
less notes.md
cat notes.md
```

`less` is the better choice for anything longer than a screen: move with the arrow keys or Space, and press `q` to quit. Both show the raw markdown, so a heading is a line starting with `#` and a table is rows of pipes and dashes. For a short note or a changelog that is often enough, because markdown was designed to stay readable as plain text. For a long file with tables and code blocks, a rendered view is easier to follow.

## How do I see a .md file formatted in the terminal?

Install [Glow](https://github.com/charmbracelet/glow), a command-line markdown renderer from Charm, and run `glow notes.md`. It prints the file with styled headings, lists, tables and highlighted code. Add `-p` to show the output in your pager, or run `glow` with no arguments to browse local markdown files in a text interface. Glow's README lists these installs for Linux:

```bash
sudo pacman -S glow         # Arch Linux
sudo xbps-install -S glow   # Void Linux
sudo snap install glow      # Ubuntu (Snap)
brew install glow           # Homebrew on Linux
glow notes.md
```

On Debian, Ubuntu, Fedora and RHEL, the README's other route is to add Charm's own apt or yum repository and then run `sudo apt install glow` or `sudo yum install glow`. Copy the repository lines from the README itself. The project's releases page also has ready binaries and Debian, RPM and Alpine packages.

## Which Linux text editor can show markdown formatted?

Kate can, with a plugin that comes with it; GNOME Text Editor cannot. GNOME Text Editor opens a `.md` file with syntax highlighting, so headings and emphasis stand out, but it has no rendered preview. Kate, the KDE editor, includes a **Document Preview** plugin that shows the current document in its final format in a sidebar. To turn it on:

1. Open **Settings**, then **Configure Kate**, go to the **Plugins** page and tick **Document Preview**.
2. Choose **View**, **Tool Views**, **Show Preview**.

The plugin hands the rendering to a KDE component called a KPart. For markdown, the [Kate handbook](https://docs.kde.org/stable_kf6/en/kate/kate/kate-application-plugin-preview.html) names KMarkdownWebViewPart or OkularPart, and KDE's Markdown Viewer KPart (`markdownpart`) renders markdown for KDE apps as well. If the preview panel stays empty for a `.md` file, check that one of these is installed from your distribution's packages. Any other editor, from gedit to nano or vim, opens the file as plain text.

## How do I preview a .md file in VS Code on Linux?

Open the file in Visual Studio Code and press **Ctrl+Shift+V** to switch to the rendered preview, or **Ctrl+K** followed by **V** to open the preview beside the source, where it updates as you type. Both shortcuts are in the [VS Code markdown documentation](https://code.visualstudio.com/docs/languages/markdown). From a terminal, `code notes.md` opens the file directly; the Linux installs normally add the `code` command to your path. Microsoft publishes official `.deb`, `.rpm` and Snap packages. The [VS Code preview guide](/markdown-viewer/preview-markdown-in-vs-code) covers preview locking, scroll sync and images that do not appear.

## What does xdg-open do with a .md file?

It opens the file in the application your desktop prefers for its file type. The [xdg-open documentation](https://portland.freedesktop.org/doc/xdg-open.html) puts it plainly: "the file will be opened in the preferred application for files of that type." Its companion `xdg-mime` shows what that type and application are:

```bash
xdg-open notes.md
xdg-mime query filetype notes.md
xdg-mime query default text/markdown
```

The second command prints the type your system detects for the file, normally `text/markdown`. The third prints the `.desktop` file of the application that handles that type. If it names an app you do not want, change the default as described next.

## How do I make .md files open in a different app on Linux?

In GNOME Files, right-click a `.md` file, choose **Open With…**, select the app, turn on **Always use for this file type** and click **Open**. From then on, double-clicking any markdown file opens that app. Older GNOME releases kept the same setting under **Properties**, **Open With**, **Set as default**, which is what [GNOME's help page](https://help.gnome.org/users/gnome-help/stable/files-open.html.en) still describes. On other desktops, look for the same choice in the file manager's Open With dialog, or set it from a terminal:

```bash
xdg-mime default org.kde.kate.desktop text/markdown
xdg-mime default org.gnome.TextEditor.desktop text/markdown
```

The first argument is the app's desktop file ID, which is the file name of its `.desktop` file, usually in `/usr/share/applications`. The app must already be installed. Run `xdg-mime query default text/markdown` afterwards to confirm the change.

## How do I convert a .md file to HTML or PDF on Linux?

Use pandoc. It is in the Debian, Ubuntu, Fedora, Arch and several other distribution repositories, so `sudo apt install pandoc` or `sudo dnf install pandoc` installs it. To make a standalone HTML page and open it in your browser:

```bash
pandoc -s notes.md -o notes.html && xdg-open notes.html
pandoc notes.md -o notes.pdf
```

`-s` produces a complete HTML document rather than a fragment; add `-f gfm` if the file was written for GitHub. The PDF line works only with a LaTeX engine installed, because pandoc creates PDFs through LaTeX by default. The [pandoc install page](https://pandoc.org/installing.html) recommends TeX Live from your package manager (`apt-get install texlive` on Debian and Ubuntu). If you do not want LaTeX for one document, the [markdown to PDF converter](/markdown-to-pdf) does the conversion in your browser.

## How do I open a .md file on Linux without installing anything?

Use the [markdown viewer](/markdown-viewer) in Firefox, Chrome or any other browser. Drag the file from your file manager onto the viewer panel, or click **Open .md file** and pick it. The browser reads the file locally and does not upload it, and the viewer renders GitHub Flavored Markdown: headings, tables, task lists, footnotes, highlighted code and Mermaid diagrams. Click **Hide source** for a full-width reading view and use the outline to jump between headings. **Print / PDF** gives you a PDF through the browser's print dialog, with no pandoc or LaTeX. This is also the simplest route on a shared or managed machine where you cannot install packages.

## What is the MIME type of a .md file?

It is `text/markdown`. [RFC 7763](https://www.rfc-editor.org/rfc/rfc7763.html) registers that media type, lists `.md` and `.markdown` as its file extensions, and makes the `charset` parameter required, as in `text/markdown; charset=UTF-8`. The freedesktop.org shared MIME database that Linux file managers use maps `.md`, `.mkd` and `.markdown` to `text/markdown`, treats it as a kind of plain text, and accepts the older name `text/x-markdown` as an alias.

## Which option should I pick?

In a terminal, `less` for a quick look and `glow` for a readable one. On KDE, Kate with Document Preview. If you write markdown regularly, VS Code with the side-by-side preview. For a one-off file someone sent you, the browser viewer, because there is nothing to set up. For the same question on other systems, see [how to open a .md file on any device](/markdown-viewer/how-to-open-md-file), and if the file is a project README, [how to open a README.md file](/readme-generator/how-to-open-readme-md) covers that case.
