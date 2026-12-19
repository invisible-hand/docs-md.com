---
title: Markdown to PDF with Pandoc: Engines and Options
h1: How do I convert Markdown to PDF with Pandoc?
description: Run pandoc in.md -o out.pdf with a PDF engine installed. Which engine to pick, the error without one, margins, fonts, TOC, highlighting, images.
tool: markdown-to-pdf
updated: 2026-12-19
related: /markdown-to-pdf/markdown-table-to-pdf, /markdown-to-pdf/markdown-to-pdf-mermaid-code, /guides/markdown-page-break, /guides/markdown-code-block
---
Run `pandoc notes.md -o notes.pdf`. Pandoc sees the `.pdf` extension and converts the document, but a separate PDF engine draws the pages: by default `pdflatex`, from a LaTeX distribution such as TeX Live, MacTeX or MiKTeX. Install pandoc and one engine, then add options for margins, fonts, a table of contents or code highlighting.

The commands and options below are quoted from the [pandoc User's Guide](https://pandoc.org/MANUAL.html) for pandoc 3.15, released on 2026-12-16. Run `pandoc --version` to see which version you have. Older versions lack some options, and the one that was renamed recently is marked where it appears.

## What do I need besides pandoc to make a PDF?

You need a PDF engine, a separate program that pandoc runs on an intermediate file. The manual's [Creating a PDF](https://pandoc.org/MANUAL.html#creating-a-pdf) section says pandoc uses LaTeX by default, which requires a LaTeX engine to be installed, and can go through ConTeXt, roff ms or HTML instead. The `--pdf-engine` option chooses the program, and its list of valid values in the manual also includes Typst:

| Engine | Goes through | What you install |
|---|---|---|
| `pdflatex` (default), `xelatex`, `lualatex`, `latexmk` | LaTeX | A TeX distribution: TeX Live, MacTeX or BasicTeX, MiKTeX, TinyTeX |
| `tectonic` | LaTeX | Tectonic |
| `typst` | Typst | The `typst` program |
| `weasyprint`, `prince`, `pagedjs-cli`, `wkhtmltopdf` | HTML | The program of that name |
| `context` | ConTeXt | ConTeXt |
| `groff`, `pdfroff` | roff ms | groff |

When you name only the engine, pandoc picks the matching intermediate format, so `--pdf-engine=typst` needs no `-t typst`:

```bash
pandoc notes.md -o notes.pdf
pandoc notes.md -o notes.pdf --pdf-engine=xelatex
pandoc notes.md -o notes.pdf --pdf-engine=typst
pandoc notes.md -o notes.pdf --pdf-engine=weasyprint --css print.css
```

LaTeX has the longest list of layout variables, but a TeX distribution is a large install. Typst is a single program. With an HTML engine you style the PDF with CSS passed through `--css`. The manual's security notes describe `wkhtmltopdf` as deprecated, so prefer one of the other HTML engines.

## What happens if no PDF engine is installed?

Pandoc stops, writes no PDF, and prints an error naming the missing program, with exit code 47. The text is defined in pandoc's source code ([Error.hs](https://github.com/jgm/pandoc/blob/3.15/src/Text/Pandoc/Error.hs)); with the default engine it reads:

```text
'pdflatex' not found. Please select a different --pdf-engine or install 'pdflatex'
```

Install a TeX distribution, or pass `--pdf-engine` with a program you already have. If the engine is found but fails, pandoc prints `Error producing PDF.` followed by the engine's own log, with exit code 43. To see exactly what LaTeX was given, the manual suggests writing the intermediate file instead, `pandoc notes.md -s -o notes.tex`, and running `pdflatex notes.tex` yourself.

## How do I install pandoc and a PDF engine?

Use the installer from the releases page or your package manager, then install the engine separately. The [pandoc install page](https://pandoc.org/installing.html) gives these routes:

- **Windows:** the installer, `winget install --source winget --exact --id JohnMacFarlane.Pandoc`, or `choco install pandoc`. For LaTeX it recommends MiKTeX.
- **macOS:** the installer or `brew install pandoc`. For LaTeX it recommends BasicTeX or TinyTeX rather than the full MacTeX, with the `tlmgr` tool to add packages as needed; `brew install homebrew/cask/basictex` installs BasicTeX.
- **Linux:** the distribution's package, after checking that it is not outdated, or the `.deb` or tarball from the releases page. For LaTeX it recommends TeX Live from the package manager, for example `apt-get install texlive` on Debian and Ubuntu.
- **Docker:** the `pandoc/latex` image contains pandoc and the minimal LaTeX installation needed to produce PDFs.

Typst and WeasyPrint come from their own projects, for example `brew install typst` or `winget install --id Typst.Typst`, and `brew install weasyprint`.

## How do I set the margins and paper size?

With a LaTeX engine, pass the margins to the `geometry` variable, as in `-V geometry:margin=1in`, and the paper size to `papersize`. The manual's [variables for LaTeX](https://pandoc.org/MANUAL.html#variables-for-latex) also list `fontsize` (the standard classes allow 10pt, 11pt and 12pt) and `linestretch` for line spacing.

```bash
pandoc notes.md -o notes.pdf -V geometry:margin=1in -V papersize=a4 -V fontsize=11pt
pandoc notes.md -o notes.pdf -V geometry:top=2cm -V geometry:left=2.5cm
```

Repeating `-V geometry:` adds each value to a list, so the second command sets two margins. With Typst, `margin` is a dictionary with the fields `x`, `y`, `top`, `bottom`, `left` and `right`. `-V` cannot set a dictionary, so put it in the YAML block at the top of the file:

```yaml
---
papersize: a4
margin:
  x: 2cm
  y: 2.5cm
---
```

With an HTML engine, set the page in your stylesheet with a CSS `@page` rule and pass it with `--css`.

## How do I change the font?

Use `xelatex` or `lualatex` and set `mainfont` to the name of any font installed on your system; both engines load it through the `fontspec` package. `monofont` sets the font for code and `sansfont` the sans-serif font. Replace the names in this example with fonts you have:

```bash
pandoc notes.md -o notes.pdf --pdf-engine=xelatex -V mainfont="Georgia" -V monofont="Courier New"
```

`mainfont` is for `xelatex` and `lualatex` only. With the default `pdflatex`, the font comes from a LaTeX font package chosen with `fontfamily`; the default is Latin Modern. Typst has its own `mainfont`, `codefont` and `fontsize` variables.

## How do I add a table of contents?

Add `--toc`. Pandoc builds the table of contents from the headings; with LaTeX it comes right after the title block. `--toc-depth=2` limits it to two heading levels (the default is 3), `-N` numbers the sections, and a `toc-title` field in the metadata changes its heading.

```bash
pandoc notes.md -o notes.pdf --toc --toc-depth=2 -N
```

## How do I turn syntax highlighting on, off or change its colours?

Code blocks are highlighted by default when the opening fence names the language, such as ` ```python `; the [code block guide](/guides/markdown-code-block) covers the syntax. To change the colours or switch highlighting off, use [`--syntax-highlighting`](https://pandoc.org/MANUAL.html#option--syntax-highlighting) in pandoc 3.8 or later, or `--highlight-style` in older versions.

```bash
pandoc notes.md -o notes.pdf --syntax-highlighting=tango
pandoc notes.md -o notes.pdf --syntax-highlighting=none
pandoc notes.md -o notes.pdf --highlight-style=tango
pandoc --list-highlight-styles
```

The [pandoc 3.8 release notes](https://pandoc.org/releases.html#pandoc-3.8-2025-09-06) (2025-09-06) say the new option replaces `--highlight-style`, `--no-highlight` and `--listings`, which still work but print a deprecation warning. The third command above is the spelling for pandoc before 3.8. The manual lists the styles `pygments` (the default), `kate`, `monochrome`, `breezeDark`, `espresso`, `zenburn`, `haddock` and `tango`, and a `.theme` file also works. With LaTeX, a style with a coloured background needs the `framed` package. With Typst, the default is Typst's own highlighter.

## How do I include images?

Write them as usual, `![Sales by month](img/sales.png)`. Pandoc looks for the file relative to the folder you run it from, not the folder of the Markdown file, because the default resource path is the working directory. Run pandoc from the document's folder, or add the folder with `--resource-path`; list `.` as well if you still want the current folder searched, and separate paths with `;` instead of `:` on Windows:

```bash
pandoc docs/report.md -o report.pdf --resource-path=.:docs
```

In pandoc's own Markdown, which it reads from `.md` files by default, an image alone in its paragraph becomes a figure with its alt text as the caption, and `{width=50%}` right after the image sets its width. Neither applies with `-f gfm`. Images given as `https://` URLs are downloaded. For SVG images with a LaTeX engine, the install page suggests librsvg, whose `rsvg-convert` covers formats without SVG support.

## How do I set the title, author and date?

Put a YAML metadata block at the top of the file. Pandoc reads `title`, `author` and `date` from it, shows them at the top of the document, and with LaTeX also writes them into the PDF's own metadata. Variables such as `geometry` and `mainfont` can go in the same block, because pandoc looks in the metadata for any variable not set with `-V`.

```yaml
---
title: 'Quarterly report: Q3'
author:
- Jane Doe
- John Roe
date: 2026-12-19
geometry: margin=1in
---
```

Quote a title that contains a colon, as above, or the YAML is invalid. With `-f gfm`, the block must be the first thing in the file, and there can be only one.

## What does pandoc leave out of the PDF?

Raw HTML is the most common surprise: tags such as `<br>` or `<div align="center">` have no effect in a PDF made through LaTeX or Typst, because the manual says raw HTML is passed through only to HTML-like formats and suppressed in others. Mermaid fences print as code rather than diagrams; the guide to [keeping Mermaid diagrams and code blocks in a PDF](/markdown-to-pdf/markdown-to-pdf-mermaid-code) shows how to render them to images first. Page breaks need `\newpage` with LaTeX, as the [page break guide](/guides/markdown-page-break) explains, and wide tables need the column fixes in the [Markdown table to PDF guide](/markdown-to-pdf/markdown-table-to-pdf). Math in `$...$`, on the other hand, is typeset properly by LaTeX.

## Can I make the PDF without installing pandoc?

Yes. The [Markdown to PDF converter](/markdown-to-pdf) runs in the browser: paste the Markdown or open the file, click Download PDF and choose Save as PDF. It draws Mermaid diagrams and highlights code, but it cannot load images by relative path, has no table of contents, and does not render math. Use pandoc when you need those, a fixed house style, or the conversion in a script.
