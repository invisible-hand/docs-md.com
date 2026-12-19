---
title: Markdown to Word with Pandoc: Styles, TOC, Images
h1: How do I convert Markdown to Word with Pandoc?
description: Run pandoc in.md -o out.docx. Style it with a reference.docx, see which Word styles pandoc uses, add a TOC and images, and convert Word back to Markdown.
tool: markdown-to-word
updated: 2026-12-19
related: /markdown-to-word/keep-code-blocks-in-word, /markdown-to-word/markdown-table-to-word-table, /markdown-to-word/can-word-open-md-file, /guides/markdown-page-break
---
Run `pandoc notes.md -o notes.docx`. Pandoc writes the Word document itself, with no PDF engine or copy of Word needed: headings get Word's Heading styles, pipe tables become Word tables, code blocks get the Source Code style, and local images are embedded. To change how the result looks, pass a styled reference document with `--reference-doc`.

The commands below follow the [pandoc User's Guide](https://pandoc.org/MANUAL.html) for pandoc 3.15, released on 2026-12-16; check yours with `pandoc --version`. The [install page](https://pandoc.org/installing.html) lists the installer and the package-manager commands for each system, such as `brew install pandoc` or `winget install --source winget --exact --id JohnMacFarlane.Pandoc`. Unlike PDF output, Word output needs nothing else installed.

```bash
pandoc notes.md -o notes.docx
pandoc notes.md -f gfm -o notes.docx
```

Pandoc picks the formats from the file extensions and reads `.md` files as its own Markdown, which has extras such as image sizes and figure captions. Add `-f gfm` for a file written for GitHub, so it is read with GitHub's rules.

## How do I make the Word file use my own fonts and styles?

Make a reference document once, change its styles in Word, and pass it on every conversion with `--reference-doc`. The manual's [reference-doc section](https://pandoc.org/MANUAL.html#option--reference-doc) gives the command that saves a copy of pandoc's default; `-o` has to come before `--print-default-data-file`:

```bash
pandoc -o custom-reference.docx --print-default-data-file reference.docx
pandoc notes.md --reference-doc=custom-reference.docx -o notes.docx
```

Open `custom-reference.docx` in Word or LibreOffice, modify the styles pandoc uses, and save it. Pandoc ignores the text in the reference document but takes its styles and document properties, including margins, page size, header and footer. The manual advises changing nothing in the file except those styles. To use it without the option, save it as `reference.docx` in pandoc's user data directory, which is `~/.local/share/pandoc` on macOS and Linux and `%APPDATA%\pandoc` on Windows by default; `pandoc --version` prints the path, and you have to create the folder yourself.

## Which Word styles does pandoc use?

Pandoc applies a fixed set of named styles, so editing a style in the reference document changes every element of that kind at once. The manual lists them, and this is how they map to Markdown:

| Markdown | Word style |
|---|---|
| Headings `#` to `######` | Heading 1 to Heading 6 |
| Paragraphs | First Paragraph (after a heading), Body Text (the rest) |
| Tight list items and table cells | Compact |
| Block quotes | Block Text |
| Fenced or indented code | Source Code; inline code uses the character style Verbatim Char |
| Links | Hyperlink (character style) |
| Footnotes | Footnote Text, Footnote Reference |
| Definition lists | Definition Term, Definition |
| Tables | Table (table style), Table Caption |
| Images | Figure, Captioned Figure, Image Caption |
| Title block from YAML | Title, Subtitle, Author, Date, Abstract |
| Table of contents | TOC Heading |

The full list also has Normal, AbstractTitle, Bibliography, Caption, Heading 7 to Heading 9, Footnote Block Text, Default Paragraph Font and Section Number. For styles of your own, wrap text in a div or span with a `custom-style` attribute, as the manual's [custom styles section](https://pandoc.org/MANUAL.html#custom-styles) shows.

## What happens to tables and code blocks?

Each pipe table becomes a real Word table in the style named Table, and each fenced code block becomes a monospaced Source Code paragraph, highlighted when the fence names a language. Change the look of both in the reference document. When a line of the table's source is longer than 72 characters, the column widths follow the dashes in the separator row, as described in [Markdown table to Word table](/markdown-to-word/markdown-table-to-word-table). The highlight style is set with `--syntax-highlighting` in pandoc 3.8 and later, or `--highlight-style` before that; [keeping code blocks formatted in Word](/markdown-to-word/keep-code-blocks-in-word) covers the styles, the fonts and Word's smart quotes.

## How do I include images in the Word file?

Reference them as usual, `![Revenue by region](img/revenue.png)`, and run pandoc from the folder the paths are relative to. Pandoc looks for images on its resource path, which is the working directory unless you set `--resource-path`, and embeds each image in the `.docx`, so the file is self-contained. Images given as `https://` URLs are downloaded.

In pandoc's own Markdown, `{width=50%}` or `{width=8cm}` right after the image sets its size; the units are `px`, `cm`, `mm`, `in`, `inch` and `%`. An image alone in its paragraph becomes a figure, with its alt text as a caption in the Image Caption style. Neither is on by default with `-f gfm`.

## How do I add a table of contents to the Word file?

Add `--toc`, and `--toc-depth=2` to limit it to two levels (the default is 3). For Word, pandoc writes the table of contents as a field, which the manual calls an instruction to create one, and Word fills in the entries. If they or the page numbers are missing or out of date, update the field: on the References tab select Update Table, choose Update entire table and select OK, as in Microsoft's [Update a table of contents](https://support.microsoft.com/en-us/word/update-a-table-of-contents).

```bash
pandoc notes.md -o notes.docx --toc --toc-depth=2 -N
```

`-N` numbers the headings. To rename the heading above the table of contents, set `toc-title` in the metadata, for example `-M toc-title="Contents"`; the manual notes that for Word it is read from metadata and cannot be set with `-V`.

## How do I set the title, author and date?

Put a YAML block at the top of the Markdown file. Pandoc writes `title`, `subtitle`, `author`, `date` and `abstract` at the start of the document in the matching styles, and puts `keywords`, `subject`, `description` and `category` into the file's document properties.

```yaml
---
title: 'Project plan: phase 2'
author: Jane Doe
date: 2026-12-19
keywords: [planning, phase 2]
---
```

Quote a title that contains a colon, or the YAML is invalid.

## How do I convert a Word document back to Markdown?

Swap the input and output: `pandoc report.docx -t gfm -o report.md` writes GitHub-flavored Markdown, and `-t markdown` writes pandoc's own. Add [`--extract-media`](https://pandoc.org/MANUAL.html#option--extract-media) so the images come out too: pandoc copies them into the folder you name, creating it if necessary, and points the image links at the copies.

```bash
pandoc report.docx -t gfm --extract-media=media -o report.md
pandoc report.docx -t gfm --wrap=none -o report.md
pandoc report.docx -t gfm --track-changes=all -o report.md
```

By default pandoc wraps the Markdown at 72 columns; `--wrap=none` keeps each paragraph on one line. Tracked changes are accepted by default, `--track-changes=reject` ignores them, and both settings drop comments; `all` keeps insertions, deletions and comments, marked up for scripts to process. A Word table with merged cells or several paragraphs in a cell cannot become a pipe table, because pipe-table cells cannot hold block elements, so pandoc writes it in another form; in `gfm` that is an HTML table, the same fallback the [CSV command-line guide](/csv-to-markdown/csv-to-markdown-command-line) shows. `-f docx+styles` keeps the Word style names as `custom-style` attributes.

## What does pandoc not carry over into Word?

Raw HTML is dropped: the manual says raw HTML passes through only to HTML-like formats and is suppressed in others, so a `<br>` or `<div align="center">` has no effect in the `.docx`. Mermaid fences arrive as code showing the diagram source, so render diagrams to images first. Page breaks need a raw OpenXML block, as the [page break guide](/guides/markdown-page-break) shows. Pandoc writes `.docx` only, not the old `.doc` format. Math written as `$...$` does come through, as native Word equations.

## Can I convert Markdown to Word without installing pandoc?

Yes, with the [Markdown to Word converter](/markdown-to-word), which runs in the browser. It downloads a `.doc` file (HTML in a Word-compatible wrapper) with headings, tables, lists and monospaced code blocks; open it in Word and use Save As to make a `.docx`. It has no reference document, no syntax highlighting and no table of contents, and it cannot embed images from your disk, so use pandoc when you need any of those.
