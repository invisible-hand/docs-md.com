---
title: Open a .md File in Obsidian: Single File or Vault
h1: How do I open a .md file in Obsidian?
description: Obsidian 1.14 and later open a single .md file from outside a vault on desktop; otherwise open its folder as a vault. Views, wikilinks and callouts.
tool: markdown-viewer
updated: 2026-12-19
related: /markdown-viewer/md-file-reader-vs-editor, /markdown-toc-generator/obsidian-table-of-contents, /guides/markdown-alerts, /markdown-viewer/open-md-file-mac
---
On desktop, Obsidian 1.14 and later can open a single file: press Ctrl+P (Cmd+P on a Mac), run Open file from outside the vault, and pick the .md file, or choose Obsidian in your system's Open with menu. In older versions, open the file's folder as a vault, or copy the file into a vault you already have.

Obsidian is built around the vault, a folder of markdown files that it indexes so notes can link to each other. Before version 1.14, released in October 2026, the only way to read one file was to bring it into a vault. Now a single file can be opened where it is. Both routes leave the file as plain markdown on your disk, so other tools can still read it.

## How do I open a single .md file without making a vault?

Use the command added in Obsidian 1.14. Open the command palette with **Ctrl+P** (**Cmd+P** on macOS), type `outside`, choose **Open file from outside the vault...** and pick the file. You can also right-click the file in File Explorer or Finder, choose **Open with** and pick **Obsidian**, and set Obsidian as the default app for `.md` files if you want a double-click to open them there. According to [Obsidian Help](https://obsidian.md/help/manage-notes), the file opens in your current window and stays in its original location, and image embeds and links to other local files resolve relative to the file's folder. On macOS, Obsidian also provides Quick Look previews of markdown files in Finder, even when the app is closed.

This needs the 1.14 app and the latest installer. **Settings**, **General** shows both version numbers. The installer does not update itself: download Obsidian again from obsidian.md/download and reinstall it. Obsidian Help describes the feature for desktop only.

## How do I open a folder of markdown files as a vault?

Turn the folder into a vault. Click the vault profile at the bottom of the left sidebar, choose **Manage Vaults...**, then click **Open** next to **Open folder as vault** and select the folder. On first launch, Obsidian offers the same choice before any vault exists. The [Manage vaults page](https://obsidian.md/help/manage-vaults) covers renaming and removing vaults; removing one only takes it off the vault list.

Opening a folder as a vault adds a hidden `.obsidian` folder at its root, holding that vault's settings, hotkeys, themes and plugins. Obsidian recommends against opening a folder inside an existing vault as a second vault, because links may not update correctly.

## How do I add a .md file to a vault I already have?

Drag the file into Obsidian's File explorer pane, or move or copy it into the vault folder with File Explorer or Finder. Obsidian refreshes the vault when other programs change its files. Copying leaves the original untouched, but remember that your edits then go to the copy. For a folder or a `.zip` of markdown files, the official Importer plugin can also bring them in and tidy their formatting.

## What are Reading view, Live Preview and Source mode?

They are the three ways Obsidian shows a note. **Reading view** shows the rendered note with no markdown syntax. **Editing view** has two modes: **Live Preview**, the default, formats the text inline and shows the syntax only where your cursor is, and **Source mode** shows every character exactly as written. Press **Ctrl+E** (**Cmd+E** on macOS) to switch between reading and editing, and hold Ctrl or Cmd while clicking the view switcher at the top right of the note to see both side by side. The [views and editing mode page](https://obsidian.md/help/edit-and-read) lists where to change the defaults: new tabs open in editing mode unless you change **Settings**, **Editor**, **Default view for new tabs**. To reach Source mode, click the mode icon in the status bar, or give the command **Toggle Live Preview/Source mode** a hotkey.

## Why does a file look different in Obsidian than on GitHub?

Obsidian supports CommonMark, GitHub Flavored Markdown and LaTeX math, then adds its own syntax on top. A file written in Obsidian often uses those extras: `[[wikilinks]]` between notes, `![[embeds]]`, `==highlights==` and `%%comments%%`. Other apps, GitHub included, show them as plain text. The [Obsidian markdown cheat sheet](/obsidian-markdown) has a full table of what does not carry over.

Callouts work partly in both. Obsidian reads any blockquote that starts with `[!type]` as a callout, and the type is case-insensitive, so GitHub's five alerts, `> [!NOTE]` to `> [!CAUTION]`, render as callouts in Obsidian. The reverse is not true: GitHub documents only those five types, so Obsidian's other types, such as `[!todo]` or `[!example]`, do not become alerts there, and GitHub's docs describe no custom titles or fold markers. The [alerts guide](/guides/markdown-alerts) compares both.

Obsidian also skips markdown inside HTML elements. A README that puts `**bold**` or a list inside a `<div>` shows those parts as raw syntax in Obsidian.

## How do I edit files other tools also use without breaking them?

Make Obsidian write standard markdown. In **Settings**, **Files and links**, turn off **Use [[Wikilinks]]** so new links are written as `[text](file.md)`, and set **New link format** to **Relative path to file**. GitHub also resolves relative links from the current file, so those links keep working in a repository. Spaces in link paths must be written as `%20`. Avoid `==highlight==` and `%%comments%%` in shared files: `<mark>` is the more portable highlight, and `<!-- -->` comments work in more places, as the [comments guide](/guides/markdown-comment) shows.

Three settings change files you did not edit. **Automatically update internal links** rewrites links in other notes when you rename a file. Adding a property writes a YAML block at the top of the note. **Default location for new attachments** decides where pasted images are saved; choose **Same folder as current file** or a subfolder if the documents live in a repository. If the vault is a Git repository, Obsidian's help suggests ignoring `.obsidian/workspace.json`, which changes every time you open a file.

## Can Obsidian open .markdown or .txt files?

Not as notes. Obsidian's list of accepted file formats names `.md` as its markdown format, and the **Show all file types** setting only makes other files visible in the File explorer and linkable, without Obsidian opening them. Rename the file to `.md` if you want to read or edit it in Obsidian. The content does not change, because `.markdown` is the same format with a longer extension.

## What if I only need to read the file once?

Use a viewer instead. The [markdown viewer](/markdown-viewer) opens a `.md` file in the browser with nothing to install, reads it locally without uploading it, and renders it with GitHub's rules. That makes it a quick check of how a note from Obsidian will look on GitHub: wikilinks and highlights show up as the plain text GitHub would show. If you work in VS Code, its [built-in preview](/markdown-viewer/preview-markdown-in-vs-code) does the same in the editor. The [reader versus editor guide](/markdown-viewer/md-file-reader-vs-editor) explains when an app like Obsidian is worth installing.

## Which option should I pick?

For a file someone sent you, the browser viewer or Obsidian's open-outside-the-vault command, if you have 1.14. For a folder of notes or documentation you will keep coming back to, open it as a vault so links between notes, backlinks and vault-wide search work. If you need a table of contents inside a note, see [how to make one in Obsidian](/markdown-toc-generator/obsidian-table-of-contents).
