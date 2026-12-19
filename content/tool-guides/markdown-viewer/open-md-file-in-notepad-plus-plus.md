---
title: How to View Markdown in Notepad++ (With Preview)
h1: How do I view markdown in Notepad++?
description: Notepad++ opens a .md file as highlighted plain text. For a formatted preview, install the Markdown Panel plugin from Plugins Admin. Steps and fixes.
tool: markdown-viewer
updated: 2026-12-19
related: /markdown-viewer/open-md-file-windows, /markdown-viewer/preview-markdown-in-vs-code, /markdown-viewer/why-md-file-shows-symbols, /readme-generator/how-to-open-readme-md
---
Right-click the file in File Explorer and choose Edit with Notepad++, or use File, Open. You get the markdown source with the syntax coloured, because Notepad++ ships a Markdown highlighting definition. It has no formatted preview of its own: for headings, tables and lists rendered, install a preview plugin such as Markdown Panel from Plugins, Plugins Admin.

A `.md` file is plain text, so Notepad++ can always open it. The question is only how much help you get on top of the raw text. Out of the box, Notepad++ colours the markdown so headings, emphasis and code stand out, but every `#`, `*` and `|` stays on screen. A preview plugin adds a docked panel next to the editor that shows the rendered document.

## Does Notepad++ support markdown out of the box?

Yes, as highlighted text. Markdown is not one of the roughly 90 built-in languages in the [Notepad++ user manual](https://npp-user-manual.org/docs/programing-languages/); it comes as a User Defined Language that is installed with the editor. There are two versions, **Markdown (preinstalled)** and **Markdown (preinstalled dark mode)**. Both claim the `md` and `markdown` extensions, so a `.md` file picks one automatically: the dark one when Notepad++ is in dark mode, the light one otherwise. The status bar then reads **User Defined language file - Markdown (preinstalled)**. Highlighting colours the syntax; it does not hide it or turn a table into a grid.

## How do I turn on markdown highlighting if it is not showing?

Open the **Language** menu and choose **Markdown (preinstalled)** from the user-defined languages listed below the built-in ones. If your file uses an extension the definition does not claim, such as `.mkdn`, open **Language**, **User Defined Language**, **Define Your Language**, pick the Markdown definition and add the extension to the **Ext.** box, separated by a space. The [user manual's UDL page](https://npp-user-manual.org/docs/user-defined-language-system/) also notes that through version 8.9.9.1, switching between light and dark mode does not recolour a markdown file that is already open; close it and open it again.

## How do I get a rendered markdown preview in Notepad++?

Install a preview plugin. Markdown Panel is in the official plugin list for both the 32-bit and 64-bit editor and had its most recent release, 0.9.3, in July 2026. To install it:

1. Open **Plugins**, **Plugins Admin**.
2. On the **Available** tab, type `markdown` in the **Search** box.
3. Tick the checkbox next to **Markdown Panel**. Clicking only the name shows its description but does not enable **Install**.
4. Click **Install**. Notepad++ restarts with the plugin loaded.
5. Open your `.md` file and click the small purple markdown icon in the toolbar. Click it again to hide the panel.

The [Markdown Panel README](https://github.com/mohzy83/NppMarkdownPanel) lists what else it does. Under **Plugins**, **MarkdownPanel** you can keep the preview in step with the caret or with the first visible line, and show an outline of the headings. **Settings** in the same menu sets the CSS, the zoom level, which file extensions it renders and whether the panel opens on its own for those files. To toggle the panel from the keyboard, open **Settings**, **Shortcut Mapper**, go to the **Plugin commands** tab and give **Toggle Markdown Panel** a shortcut. The plugin needs .NET Framework 4.7.2 or later and renders with Microsoft Edge WebView2 by default.

## Which markdown plugins are in the Plugins Admin list?

More than one. In release 2.0 of the [Notepad++ plugin list](https://github.com/notepad-plus-plus/nppPluginList), from October 2026, the 64-bit list has about ten plugins that preview markdown, including Markdown Panel, Markdown with Mermaid and MarkdownReader. Markdown Table Editor is there too; it aligns tables in the source rather than rendering them. Several preview plugins say in their description that they use the Microsoft Edge WebView2 Runtime. Read the description in Plugins Admin before installing. You only need one.

Many older guides name MarkdownViewer++. Its repository is archived, its last release, 0.8.2, dates from 2018, and in November 2026 it was taken out of the 64-bit list in the plugin list's repository. If you still have it and it misbehaves, remove it on the **Installed** tab and install a maintained plugin instead.

## What if the plugin is missing from Plugins Admin?

Check three things. First, the plugin list is a file that ships with Notepad++, so an old installation shows an old list; the Plugins Admin window shows the list version, and **?**, **Update Notepad++** brings the editor and its list up to date. Second, the lists differ by build: the ARM64 list does not include Markdown Panel, but it does include MarkdownReader. Third, Plugins Admin downloads from the internet; on a network that needs a proxy, set it under **?**, **Set Updater Proxy**.

If you install a plugin by hand instead, the user manual's [plugins page](https://npp-user-manual.org/docs/plugins/) says the DLL goes in its own folder under `plugins`, for example `plugins\NppMarkdownPanel\`. Windows blocks DLLs downloaded from the internet: right-click each DLL, choose **Properties**, tick **Unblock**, click **Apply**, then **OK**, or Notepad++ reports that the plugin is not compatible. Installing into Program Files may need Notepad++ to run as administrator.

## Why is the preview panel blank or out of date?

Look at the plugin's settings first. Markdown Panel only renders the extensions in its **Supported File Extensions** list, so a `.markdown` or `.txt` file may show a warning until you add its extension. If the panel stays empty, check the **HTML Rendering Engine** setting: Edge (WebView2) is the default, and the README notes that Windows 7 needs Microsoft's WebView2 Runtime installed first. If you installed Markdown Panel before version 0.9.3, update it on the **Updates** tab: the README asks everyone to upgrade because earlier versions had a security flaw that allowed arbitrary code to run.

## Can I read the file formatted without a plugin?

Yes, in a browser. Open the [markdown viewer](/markdown-viewer) and drag the `.md` file onto it, or click **Open .md file**. The file is read by your browser and not uploaded, and it renders with GitHub's rules: tables, task lists, footnotes, highlighted code and Mermaid diagrams. This suits a work laptop where you cannot install plugins, or a one-off file. If you also use VS Code, its built-in preview does the same job inside the editor; the [VS Code preview guide](/markdown-viewer/preview-markdown-in-vs-code) covers the shortcuts.

## Can I edit in Notepad++ and see the result somewhere else?

Yes. Notepad++ works on the file on disk, so any viewer that reads the same file shows your saved changes. Keep the file open in Notepad++, save, and reload it in the browser viewer or VS Code. A docked plugin saves the switching between windows, but splitting the work this way needs nothing installed in Notepad++. For other ways to open the file on a PC, see [how to open a .md file on Windows](/markdown-viewer/open-md-file-windows).

## Which option should I pick?

If Notepad++ is already your editor and you preview markdown often, install Markdown Panel. If you only open the occasional README, the built-in highlighting plus the browser viewer is enough and adds nothing to your editor. If symbols still look wrong after rendering, [why a .md file shows # and * symbols](/markdown-viewer/why-md-file-shows-symbols) explains the usual causes.
