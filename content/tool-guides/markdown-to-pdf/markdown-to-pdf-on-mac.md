---
title: How to Convert Markdown to PDF on a Mac: 4 Ways
h1: How do I convert Markdown to PDF on a Mac?
description: Four ways on macOS: a browser converter in Safari or Chrome, an editor's export or Print to PDF, VS Code with an extension, or pandoc from Homebrew.
tool: markdown-to-pdf
updated: 2026-12-19
related: /markdown-viewer/open-md-file-mac, /markdown-to-pdf/vs-code-markdown-to-pdf, /markdown-to-pdf/markdown-to-pdf-mermaid-code, /markdown-to-pdf/markdown-table-to-pdf
---
Open a browser converter in Safari or Chrome, paste the Markdown or open the .md file, click Download PDF and choose Save as PDF; nothing needs installing. Other ways on a Mac: a Markdown editor's PDF export, Print to PDF from any app that shows the file formatted, VS Code with an extension, or pandoc in Terminal.

macOS has no Markdown renderer of its own. TextEdit and Quick Look show a `.md` file as plain text, as the guide to [opening a .md file on a Mac](/markdown-viewer/open-md-file-mac) explains, so printing from them gives a PDF full of `#` and `**` symbols. Every route below renders the Markdown first and then writes the PDF. They differ in what you have to install and in how they treat tables, code, images and diagrams:

| Way | What you install | Tables | Code blocks | Local images | Mermaid |
|---|---|---|---|---|---|
| [Browser converter](/markdown-to-pdf) | Nothing | Real tables | Highlighted | Not loaded; use `https://` URLs | Drawn as vector graphics |
| Editor export, or Print to PDF | A Markdown app | As the app renders them | As the app renders them | Loaded if the app shows them | Only if the app's preview draws them |
| VS Code + Markdown PDF | VS Code and the extension | Yes | Highlighted | Loaded | Drawn; needs internet by default |
| pandoc | pandoc and a PDF engine | Yes | Highlighted by default | Loaded, relative to the folder you run it in | Printed as code |

## How do I convert Markdown to PDF on a Mac without installing anything?

Use the [Markdown to PDF converter](/markdown-to-pdf) in Safari or Chrome. Paste the Markdown into the input panel, or click **Open .md file**, or drag the file from Finder onto the input. Check the preview, type a file name in the box next to **Download PDF**, and click the button. The conversion happens in the browser and the document is not uploaded.

What you see next depends on the browser:

- **Safari** opens the macOS print dialog. Apple's guide to [saving a document as a PDF on Mac](https://support.apple.com/guide/mac-help/save-a-document-as-a-pdf-on-mac-mchlp1531/mac) gives the step: click the PDF button, which saves a PDF by default, or open the PDF pop-up menu next to it and choose **Save as PDF**; then enter a name and choose a location.
- **Chrome** opens its own print window. Set **Destination** to **Save as PDF** and click **Save**.

The PDF has selectable text, real tables, highlighted code blocks, and Mermaid diagrams drawn as vector graphics. Three things do not come through, because a web page only sees the text you give it: images with relative paths such as `./img/chart.png` (use an absolute `https://` URL instead), raw HTML such as `<br>` (it prints as text), and math such as `$x^2$` (it prints as typed).

## Can I export a PDF from a Markdown app on the Mac?

Yes, if the app renders Markdown, and there are two ways to do it. Some editors have a PDF export of their own: in Typora, for example, the [export documentation](https://support.typora.io/Export/) lists File > Export > PDF, with paper size, margins and theme set under Export > PDF in its preferences. Any other app that shows the file formatted can use the macOS print dialog instead: File > Print, then the PDF pop-up menu, then Save as PDF, the same steps as in Safari above.

Print and export capture what the app renders, so check its preview first. A table that the app shows as a grid prints as a grid; a Mermaid fence that the app shows as code prints as code. Local images print if the app shows them in its preview. If the preview shows raw `#` characters, the app is not rendering Markdown, and the PDF will not either.

## How do I export Markdown to PDF from VS Code on a Mac?

VS Code previews Markdown (Cmd+Shift+V) but has no PDF export, so install an extension such as Markdown PDF and run its `markdown-pdf: Export (pdf)` command from the Command Palette (Cmd+Shift+P). It renders through a Chromium browser and keeps local images. The guide to [exporting Markdown to PDF from VS Code](/markdown-to-pdf/vs-code-markdown-to-pdf) covers its settings, page breaks and the other two routes in VS Code.

## How do I convert Markdown to PDF with pandoc on a Mac?

Install pandoc with Homebrew, install a PDF engine, then run one command in Terminal. Pandoc converts the Markdown, but it does not draw the pages itself: according to the [pandoc manual](https://pandoc.org/MANUAL.html#creating-a-pdf), it uses LaTeX by default and needs a LaTeX engine installed, or another engine chosen with `--pdf-engine`. These options were checked against the manual for pandoc 3.15.

```bash
brew install pandoc
pandoc notes.md -o notes.pdf
```

Pick one engine and install it:

- **LaTeX (the default).** The [pandoc install page](https://pandoc.org/installing.html#macos) recommends BasicTeX or TinyTeX over the much larger full MacTeX, and gives `brew install homebrew/cask/basictex` for BasicTeX. BasicTeX includes pdfTeX, XeTeX and LuaTeX, so the `pdflatex`, `xelatex` and `lualatex` engines are all available. When a LaTeX package is missing, add it with `tlmgr`; for errors about fonts not found, the install page gives `tlmgr install collection-fontsrecommended`. If pandoc still says `pdflatex` is not found right after installing, open a new Terminal window and try again.
- **Typst.** Install it with `brew install typst` and run `pandoc notes.md -o notes.pdf --pdf-engine=typst`. Typst uses its own code highlighting.
- **WeasyPrint.** Install it with `brew install weasyprint` and run `pandoc notes.md -o notes.pdf --pdf-engine=weasyprint`. Pandoc goes through HTML here, so you style the PDF with a stylesheet passed as `--css style.css`.

With `xelatex` or `lualatex` you can use any font installed on the Mac, by the name Font Book shows: `pandoc notes.md -o notes.pdf --pdf-engine=xelatex -V mainfont="Helvetica Neue" -V geometry:margin=1in`. Add `--toc` for a table of contents.

## What happens to tables, code blocks, images and Mermaid diagrams in each way?

Tables survive every route that renders Markdown, but wide ones can run past the right margin; the [Markdown table to PDF guide](/markdown-to-pdf/markdown-table-to-pdf) has the fixes, including pandoc's rule that the dashes in the separator row set the column widths. Code blocks are highlighted in the browser converter, in VS Code's extension and in pandoc, as long as the opening fence names the language, such as ` ```python `.

Images are where the routes differ most. The browser converter cannot read files from your disk. Editors and the VS Code extension load images by relative path from the `.md` file's folder. Pandoc looks for images relative to the folder you run it from, so `cd` into the document's folder first, or pass `--resource-path`. If the document has SVG images and you use LaTeX, the install page also suggests `brew install librsvg`, whose `rsvg-convert` covers formats without SVG support.

Mermaid diagrams are drawn by the browser converter and by VS Code's extension. Pandoc prints a `mermaid` fence as a code block, so render the diagrams to images first; the guide to [keeping Mermaid diagrams and code blocks in a PDF](/markdown-to-pdf/markdown-to-pdf-mermaid-code) shows how with the Mermaid CLI.

## Why does my PDF show raw Markdown symbols instead of formatting?

Because it was printed from an app that shows Markdown as plain text, such as TextEdit, Quick Look or Safari opening the `.md` file directly. Those apps print exactly what they display, which is the source with its `#` and `**` characters. Open the file in something that renders Markdown, such as the browser converter or a Markdown editor, and make the PDF from there. The guide to [why a .md file shows symbols](/markdown-viewer/why-md-file-shows-symbols) explains the cause in more detail.

## Can I make the PDF look different, such as a larger font or other margins?

Yes, but the controls depend on the route. In the browser converter, the print dialog sets paper size, orientation and scale, and turning off headers and footers removes the lines the browser adds at the top and bottom of each page. Typora sets paper size and margins in its export preferences. The VS Code extension takes its own CSS files. Pandoc gives the most control: margins with `-V geometry:margin=1in`, paper with `-V papersize=a4` and font size with `-V fontsize=12pt` for the LaTeX engines, as listed in the manual's [variables for LaTeX](https://pandoc.org/MANUAL.html#variables-for-latex).

## Which way should I use on a Mac?

For a one-off PDF of a file someone sent you, use the browser converter: it needs nothing installed and shows you the result before you save it. If you already write in a Markdown editor, use its export. Use VS Code's extension if the document lives in a project with local images. Use pandoc when you convert often, need a table of contents, custom fonts or exact margins, or want the conversion in a script. If the reader only needs to look at the document, a link to a rendered page may do the job of a PDF.
