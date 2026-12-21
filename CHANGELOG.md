# Changelog

## 1.22.10

- Fix drag-and-drop and URL paste handling so overlays consistently block them like keyboard shortcuts and File menu commands.
- Fix restoring a document's saved sidebar state from overwriting the global sidebar preference, and fix busy dialogs keeping their close button active while saving.
- Internal: update Vite for security audit compliance and deepen Electron main-process and renderer modules (unified atomic file saves, symmetric AI providers with shared SSE and credential storage, centralized file formats and PDF invariants, and expanded unit tests).

## 1.22.9

- Fix drag-and-drop and URL paste handling so overlays consistently block them like keyboard shortcuts and File menu commands.
- Fix restoring a document's saved sidebar state from overwriting the global sidebar preference, and fix busy dialogs keeping their close button active while saving.
- Internal: update Vite for security audit compliance and deepen Electron main-process and renderer modules (unified atomic file saves, symmetric AI providers with shared SSE and credential storage, centralized file formats and PDF invariants, and expanded unit tests).

## 1.22.8

- Fix drag-and-drop and URL paste handling so overlays consistently block them like keyboard shortcuts and File menu commands.
- Fix restoring a document's saved sidebar state from overwriting the global sidebar preference, and fix busy dialogs keeping their close button active while saving.
- Internal: update Vite for security audit compliance and deepen Electron main-process and renderer modules (unified atomic file saves, symmetric AI providers with shared SSE and credential storage, centralized file formats and PDF invariants, and expanded unit tests).

## 1.22.7

- Fix drag-and-drop and URL paste handling so overlays consistently block them like keyboard shortcuts and File menu commands.
- Fix restoring a document's saved sidebar state from overwriting the global sidebar preference, and fix busy dialogs keeping their close button active while saving.
- Internal: update Vite for security audit compliance and deepen Electron main-process and renderer modules (unified atomic file saves, symmetric AI providers with shared SSE and credential storage, centralized file formats and PDF invariants, and expanded unit tests).

## 1.22.6

- Fix drag-and-drop and URL paste handling so overlays consistently block them like keyboard shortcuts and File menu commands.
- Fix restoring a document's saved sidebar state from overwriting the global sidebar preference, and fix busy dialogs keeping their close button active while saving.
- Internal: update Vite for security audit compliance and deepen Electron main-process and renderer modules (unified atomic file saves, symmetric AI providers with shared SSE and credential storage, centralized file formats and PDF invariants, and expanded unit tests).

## 1.22.5

- Fix drag-and-drop and URL paste handling so overlays consistently block them like keyboard shortcuts and File menu commands.
- Fix restoring a document's saved sidebar state from overwriting the global sidebar preference, and fix busy dialogs keeping their close button active while saving.
- Internal: deepen Electron main-process and renderer modules (unified atomic file saves, symmetric AI providers with shared SSE and credential storage, centralized file formats and PDF invariants, and expanded unit tests).

## 1.22.4

- Internal: Doko is now built with Bun and its code is checked with Oxlint; nothing changes in how it works.

## 1.22.3

- Closing a PDF or photo with unsaved changes now asks in Doko's own dialog, with Save copy, Discard and Cancel.
- Internal cleanup of how Doko saves copies, keeps bookmarks in order and clears Ask AI conversations; nothing changes in how they work.

## 1.22.2

- Stopping an Ask AI answer before its first word no longer leaves "Thinking" showing in a PDF chat.
- With the image viewer open over a PDF, File menu Save, Print and Properties now wait until it closes, like their keyboard shortcuts.
- Clearing stored notes or AI conversations in Settings no longer reports a failure when other open windows can't be told about it.

## 1.22.1

- First published release with the 1.22.0 changes below: Ask AI for Markdown, colored Markdown source, Canvas tools in the Doko toolbar, document type cards and the Open menu.
- Make two release checks reliable on slower Windows and Linux build machines.

## 1.22.0

- Ask AI for Markdown: ask about a Markdown document or the selected passage, and ask for changes. Suggested edits appear as a preview, and Apply changes the document in one step that Undo reverts.
- Markdown source view colors headings, links, code, quotes and Markdown marks, with readable colors on every work-area color.
- Canvas tools now sit in the Doko toolbar in the same place as PDF tools, and Canvas controls match the rest of Doko.
- The start screen shows cards for Canvas, PDF, Markdown, Photos, Excel and Word, and a new Open menu in the PDF and Canvas toolbars creates a Canvas or opens any document type in a new tab.

## 1.21.0

- New Canvas: File → New Canvas (Ctrl/Cmd+Shift+N) or New canvas on the start screen opens a hand-drawn whiteboard for shapes, arrows, text, frames, images and Mermaid diagrams. It works offline and follows the Doko theme.
- Save drawings as standard .excalidraw files (up to 50 MB with images), open them from the Open dialog, by drag and drop or by double-clicking, and export them to PNG, SVG or PDF. Unsaved drawings are kept until you save or discard them.
- Ask AI on a Canvas: describe a diagram and AI draws editable shapes and arrows or a Mermaid flowchart, sequence or class diagram. One Undo removes it, and Insert again adds a copy.

## 1.20.35

- Keep the original image snapshot across a denied Trash attempt so a changed file cannot be accepted during permission recovery, including on Windows filesystems with coarse timestamps.
- Keep ordinary Trash available when an image cannot be read; decline unsafe permission retries without an original snapshot.

## 1.20.34

- Recover from stalled AI and OCR work, retry failed local-copy removal, and release inactive readers when they become safe to suspend.
- Reuse document text, PDF editing sessions, and gallery reads to avoid repeated processing while preserving scanned-document search and AI.
- Keep the reading sidebar open while moving between photos.
- Make resource checks handle Windows line endings and retry temporary profile cleanup after native file locks.

## 1.20.32

- Keep PDF titles editable when newly typed letters are missing from an embedded font subset.

## 1.20.31

- Photo galleries: the carousel now joins the work area card, with Previous and Next arrows on the image edges, the position next to the page controls, and a small refresh button.

## 1.20.30

- Match the photo carousel background to the selected Work area color in Settings, with readable text in light and dark themes.

## 1.20.29

- Keep the update summary available after installing a new version.

## 1.20.28

- Retry a question after a scanned document could not be read without duplicating it in the conversation or saved history.
- Capture a desktop area in the installed app, then copy, save, or annotate it.
- Show useful messages when screen capture fails.

## 1.20.27

- Search recognized text in scanned PDFs, including unvisited pages, with matching-page excerpts and highlighted results.
- Ask AI about whole scanned documents using the same OCR text; cancel text preparation with Stop or by closing the panel.
- Capture a desktop area in any drag direction, then copy, save, or annotate the PNG in Doko.
- Copy edited images with drawings and text, and paste clipboard images into PDFs before saving a copy.
- Keep screenshot previews isolated from document edits and explain screen-recording permission failures.

## 1.20.26

- Keep Markdown section markers the same size at rest, with a theme-aware active colour.
- Follow the pointer with a smooth triangular hover lens; support keyboard section navigation.

## 1.20.24

- Use the public Doko repository for downloads, update feeds and releases.
- Reject publication if the release repository is private or renamed.

## 1.20.23

- Use a warm gray background (`#76736f`) and dark work area (`#202327`) by default for new and existing profiles. Later color choices are preserved.
- Keep reduced-transparency and increased-contrast settings effective on custom work areas.

## 1.20.21

- Keep the document tab bar visible with a single PDF and place the New tab button first on the left.
- Restore public downloads and updates after the repository move; older copies need one manual migration install.
- Publish installers separately from the private source repository.

## 1.20.20

- Give interface icons a consistent visual weight at compact sizes, with smooth rounded strokes and fixed SVG dimensions.
- Draw the More menu dots cleanly without an extra outline.

## 1.20.19

- Remove the green focus ring from document search; show keyboard focus with a subtle background instead.

## 1.20.18

- Use only a background on the Ask AI composer, without a border or focus ring.
- Show clearer response dates and times on hover; label older responses whose dates were not recorded.
- Keep response copy feedback icon-only, including copy failures.

## 1.20.17

- Match the Ask AI scrollbar to the document work area.
- Show an icon-only Copy action and the response date and time on hover or keyboard focus. Keep copy failures visible and preserve timestamps when reopening a conversation.

## 1.20.16

- Show one quiet focus cue on the Ask AI message box instead of two rings.

## 1.20.15

- Choose the Ask AI model inside the message box, next to a smaller Send button. The menu groups ChatGPT, Claude, and OpenRouter models by provider with their logos, newest first.
- Show the official ChatGPT, Claude, and OpenRouter logos in the provider picker.
- Remove the horizontal lines from the Ask AI panel.

## 1.20.13

- Show hover highlights clearly on light and dark backgrounds, and on a work area that differs from the background.
- Keep selected tabs and buttons readable on a custom work-area color.

## 1.20.12

- Offer two appearance colors, Background and Work area; the frame now always follows the background.

## 1.20.11

- Paint the frame in one tone around the whole window, including with window transparency or reduced transparency.
- Adapt text, lines, and surfaces to custom Frame and Work area colors so they stay readable with good contrast.

## 1.20.10

- Check for, download, and install updates from one toolbar button whose icon shows the state; hover it to see what's new.
- Show the library as a panel inset in the frame, like an open document.
- Keep the sidebar an opaque panel with window transparency on; only the frame shows the system backdrop.

## 1.20.9

- Show Ask AI, version history, and Markdown and other documents as rounded panels that match the work area.
- Keep the sidebar a tinted panel when window transparency is on.
- Make document tabs compact pills with less space between the toolbar and the panels.

## 1.20.8

- Give the app frame its own color, with the sidebar and work area as borderless rounded panels inside it.
- Choose separate Frame and Work area colors in Settings; they are saved and apply to every tab.
- Simplify background palettes to five: Paper, Sand, Sage, Ocean, and Slate.

## 1.20.7

- Switch between Markdown preview and source with one button and a matching icon.
- Show a denser Markdown section rail that emphasizes the current reading position.
- Keep selected drawings beneath dialogs, with a thin grey selection frame and visible handles.
- Mark the selected document tab with a dot that becomes the close button on hover.
- Preserve the existing macOS signing certificate in automated releases so installed apps can keep updating.

## 1.18.2

- Download and install Doko under its new name on Windows, macOS, and Linux.
- Replace the Linux APT signing key after the previous private key became unavailable. Existing .deb users must download and install this release manually once to trust future updates.
- Fix Windows installer packaging by excluding the update-only handle from the uninstaller.
- Keep the selected text available when choosing an underline or strike-through style.

## 1.18.0

- Switch Markdown documents between View and editable View Source, with syntax highlighting and section navigation.
- Draw, annotate, zoom, pan and export photos using the document tools. Browse folder thumbnails with the mouse wheel and contextual file actions.
- Use the native File menu for Save, Save As, Export / Convert, Reduce File Size, Print and document properties.
- Choose from ten appearance presets or a custom color, with consistent menus and corrected thin pen strokes.
- Cleared photo notes and bookmarks stay cleared. Saving preserves supported file access restrictions and refuses unsafe replacements.
- Releases now require successful Windows, macOS and Linux CI for the exact version being published.

## 1.17.0

- Open, edit, preview, and save Markdown documents.
- Browse photos in the same folder with scrolling, arrow keys, and zoom.
- Folio Local keeps a separate profile and checks the roqusanalytics/folio release channel.
- Check for updates and download new Mac versions from PDF, Markdown, and photo views.

## 1.16.1

- In **Pages**, Ctrl-click thumbnails (⌘-click on macOS) to select pages, or Shift-click for a range. Right-click a selected thumbnail to save those pages as a new PDF.
- In Ask AI, **New conversation** asks before it deletes the current conversation.
- Pen strokes stay under the pointer when the page refits while you draw.
- If you close the ChatGPT sign-in tab by mistake, choose **Open the sign-in page again** to carry on.
- Closing a tab while its link is still opening stops it, so the next link opens right away. Large PDFs from a link now finish downloading on slower connections.
- Keyboard shortcuts no longer act on the document behind an open dialog.
- The list of matching pages in search marks the right words in documents that use ligatures such as “ﬁ”.
- Accented letters, Chinese, Japanese and Korean text, and emoji stay intact in Claude's answers.
- Opening a link never shares a client certificate from your computer with the site. On Linux without a keyring, your ChatGPT sign-in lasts until you close Folio instead of being saved unprotected.

## 1.16.0

- In **Draw → Pen**, choose **Thin**, **Medium**, or **Thick**. Quick freehand strokes follow the pointer more smoothly through the end of the stroke.
- In **Settings → Ask AI**, connect your OpenRouter key and choose a model to ask about a PDF or a selected passage. Usage is billed to your OpenRouter account.
- Settings now groups **General**, **Ask AI**, and **Storage** separately. In Storage, you can clear saved annotations and saved conversations independently.
- In **Settings → General → Scan languages**, choose from 123 language and script options. Download the ones you need once and use them offline.
- After following a link inside a PDF, use **More → Back** to return to the spot you were reading. **Forward** takes you to the link destination again.
- **Print** previews each page at its own proportions. **Advanced** adds poster tiling, booklet printing, and multiple pages per sheet.
- On macOS, Folio can find Claude Code installed in standard Homebrew or npm locations when you open Folio from the Dock.

## 1.15.2

- The Pages sidebar shows each page’s shape and relative size, including when you filter to bookmarks or reorder pages.
- Updated the desktop app to Electron 45.2.1.

## 1.15.1

- After you update Folio, **What's new** shows the changes once. If you skip versions, it includes the releases you missed.
- Open **Settings → About → View changelog** to browse five releases at a time. Expand a version to read its notes, or follow **View releases on GitHub**.
- Closing the Ask AI panel now stops the answer in progress.

## 1.15.0

- Choose **Edit mode** to change text in a PDF or replace an embedded picture with a PNG or JPEG. Choose **Save copy** to keep the edited PDF.
- Open **More → Version history** to see what changed and reopen or download an earlier copy.

## 1.14.0

- Bookmark a page with the ribbon beside its thumbnail in **Pages**. Choose **Bookmarked** to see your saved pages and jump to one.
- Choose **Draw** to add rectangles, ovals, and arrows in your preferred ink color. **Save a copy** includes them in the PDF.
- In **Notes → Export**, copy your reading notes as Markdown or save them as JSON. The JSON includes page numbers, bookmarks, highlight colors, and drawing coordinates.

## 1.13.1

- Choose **Highlight** in the toolbar to mark each passage as soon as you finish selecting it. Switch colors between passages, then choose **Done** or press `Esc` to return to reading.

## 1.13.0

- Select or drop several PDFs to open them in one window. Each document keeps its page, zoom, and unsaved edits when you switch tabs.
- The tab strip appears when you open a second tab and disappears when only one remains. Choose **More → New tab** to open another document.

## 1.12.2

- Folio starts recognizing scanned text in the background when you open a PDF. Jumping to a page gives it priority.
  A message above the page controls shows when its text is still being prepared.
- Text selections stay visible on scans in **PDF dark mode**. You can start or end a drag just outside the printed words.
- Three-digit page numbers fit in the page field, and the macOS unsaved-work prompt shows the Mac save shortcut.

## 1.12.1

- On Windows, click **Restart** once to update. Folio shows a progress message and reopens the updated copy when installation finishes.

## 1.12.0

- Select, copy, and highlight English text on scanned pages in the PDF you already have open. Folio runs OCR
  on your device as those pages come into view, even offline.
- Open **⋯ → PDF dark mode** to dim the pages while keeping photos and figures in color.

## 1.11.0

- Turn on **Scroll one page at a time** in Settings to turn pages with each mouse wheel click or trackpad swipe.
- **Copy response** copies an Ask AI answer with its Markdown formatting and page citations.
- Choose **Reorder pages** in Pages or Outline, drag a page or enter its new position, then save and open the
  reordered PDF copy. Bookmarks, annotations and filled form fields follow their pages.

## 1.10.9

- Opening a Word document now checks the source and converted PDF before reusing a saved copy. Folio also
  protects private output files and limits the work a document can cause during conversion.
- PDF imports enforce the size limit before buffering the whole file and accept up to 10,000 pages. Desktop URL
  imports check the address they actually connect to, including redirects and images on imported webpages.
- Recent previews, annotations and Ask AI conversations follow the full document contents. Folio keeps older
  records for PDFs over 2 MiB on disk when it cannot safely match them. Ask AI keeps document text separate from its instructions.
- The release process verifies the source tag, build and platform artifacts. Linux package users receive a second
  trusted apt key through an update signed by the existing key. Install this release before the signing-key switch.

## 1.10.8

- Clicking a link in a PDF shows where it goes and asks before opening your browser or mail app. A PDF can make a link
  invisible and as large as the page, so any click could open a site.
- A pasted or dropped link fills in **Open from URL** instead of opening straight away, so you can check it first.
- Links and webpages can't reach your computer or local network (your router, a NAS, a dev server) unless you say so.
  Before, a web address that only pointed there by name got through.
- Word documents that Folio converts itself are read in a separate process. A document built to use up memory now
  fails with a message instead of closing Folio. LibreOffice converts with macros and linked content turned off.

## 1.10.7

- Highlighting keeps working after your first highlight. Before, it could stop until you reopened the document, and
  on a busy computer a highlight could be dropped.

## 1.10.6

- Open Word documents (.docx and .doc) in Folio: right-click and choose **Open with → Folio**, use **Open**, or drop
  one in. Folio converts it to a PDF, saves it next to the original ("Report.docx" gets "Report.pdf"), and opens it.
  It uses Microsoft Word or LibreOffice when installed, otherwise its own converter for .docx. Word stays the
  default app for double-clicking.

## 1.10.5

- Ask AI shows equations as math, in answers and in saved chats.
- Printing no longer marks unsaved highlights and signatures as saved, so Folio still asks before you open another
  document over them.
- Highlighting text on a page that's still loading works. Before, it could drop the highlight and your selection.
- Opening a PDF uses less memory by avoiding an extra copy of the document.
- Downloads include fewer unused resources without changing Folio's language or PDF support.
- The Ask AI welcome card stays inside its panel instead of covering the document.

## 1.10.3

- **Copy** buttons work in the desktop app. Copying selected text, **Copy all** in Notes, and **Copy image** said
  "Copied" but left the clipboard unchanged.
- Text boxes come back when you reopen a document. Before, they reopened empty and the next auto-save removed them.
- **Save a copy** and **Print** include every saved mark, not just the ones on pages you'd scrolled to since reopening.
- Opening another document over a placed signature, or over markup on a password-protected PDF, asks first instead of
  discarding it.

## 1.10.2

- **What's new** in Settings shows this changelog inside Folio.
- Opening, saving, or printing a document that fails now says so instead of doing nothing, and a Recent entry that
  can no longer be read is removed with a message. On the desktop, if printing fails, Folio saves a copy instead.
- Opening a PDF from your file manager no longer freezes Folio while it loads, and files over 300 MB are refused with
  a message (the same limit as links).
- PDFs over 50 MB still open normally but aren't kept in Recent, so it no longer stores gigabytes of copies on disk.
- Smaller fixes: downloaded and converted files never get a name Windows reserves (like `CON.pdf`); on macOS, opening
  the install folder shows the folder containing Folio rather than the inside of the app; the ChatGPT sign-in ignores
  malformed requests instead of failing; and the browser edition gets the same content security policy and 300 MB
  link limit as the desktop app.

## 1.10.1

- Drawing keeps the pointer captured during a stroke, including when it crosses the page boundary, and recovers
  cleanly when the window loses focus or a stroke is canceled.
- A redesigned signature dialog separates adding a signature from placing it on the page, with clearer camera and
  photo controls, a larger preview, keyboard placement, and an explicit approval footer that stays visible in small
  windows.
- The README now covers all current features, keyboard shortcuts, privacy, platform-specific updates, and limits,
  including saving a PDF copy to keep placed signatures.

## 1.10.0

- **Settings** in the ⋯ menu (Ctrl+,) gathers every preference in one place: theme, night reading, the default Ask AI
  provider, ChatGPT sign-in and Claude Code status, forgetting a remembered signature, and automatic updates. The
  separate theme and night-reading toggles, the update switch in About, the sign-out link in Ask AI, and Forget in the
  signature dialog moved there.

## 1.9.0

- **Linux .deb installs now update with the rest of your system.** The package adds Folio's signed apt repository,
  so new versions arrive through your regular software updates (or `sudo apt update && sudo apt upgrade`). Install
  this .deb once to switch over.
- Every release is checked to make sure Windows, macOS, and Linux all get the same version, before and after it's
  published and again every day.
- Release builds are ready to be signed for macOS (Developer ID, notarized, self-updating) and Windows (Azure Trusted
  Signing) as soon as the certificates are added.

## 1.8.2

- **Ask AI conversations stay with each document.** Your questions and answers are saved with the document on this
  computer, alongside its highlights and notes, and are there when you reopen it (even after restarting Folio). The **+**
  button starts a fresh conversation. Password-protected documents are never stored.
- Switching documents with the Ask AI panel open no longer carries the previous conversation over.

## 1.8.1

- A simpler toolbar without duplicate controls: highlighting happens by selecting text (or pressing H), so the separate
  Highlight tool is gone; notes live in the sidebar's **Notes** tab, so the extra notes button is gone; and **Sign**
  has its own icon instead of sharing Draw's pen.

## 1.8.0

- **Folio now runs on macOS and Linux.** Download a universal DMG for Mac (Apple Silicon and Intel), or a `.deb`
  (Ubuntu, Debian) or AppImage for Linux. Macs get native window buttons, ⌘ shortcuts, and "Open With" from Finder;
  Linux gets a desktop entry and PDF file association. AppImages update themselves; Macs show when a new version is out.
- Releases are now built and checked on GitHub Actions for all three platforms, and CI runs an end-to-end smoke test
  on Windows, macOS, and Linux.

## 1.7.0

- **Webpages look like the real site.** Converted pages keep their on-screen design (backgrounds, translucent and
  see-through panels, transparent images, and colors) instead of the site's print styles, at desktop width with no
  margins. Fade-in effects are captured finished, and sticky headers appear once instead of on every page.
- **Click an image** to **View larger** in a full-window viewer (sharp, with actual size and copy) or **Open in
  browser** when it has a web address. Images on converted webpages link to their original address.

## 1.6.0

- **Drop a webpage, get a PDF.** Drop, paste, or enter (Ctrl+Shift+O) a link to any webpage and Folio converts it to a
  PDF you can highlight, take notes on, and ask AI about, with the page's layout, images, and selectable text. PDF
  links still open directly.

## 1.5.1

- The sidebar keeps one width on every tab, so Pages, Outline, and Notes no longer change size when you switch between them.

## 1.5.0

- Selecting text shows a note box right away: type a note and press Enter to highlight with it (or click a color to
  highlight without one).
- Click any highlight to change its color, edit its note, ask AI about it, or **Remove** it in one click (or press Delete).
- Night reading keeps photos, figures, and other images in their true colors, on pages and thumbnails alike.
- A cleaner top bar: Notes, Ask AI, and Search stay visible; Save a copy, Print, Document info, Night reading, Focus
  mode, Dark theme, Keyboard shortcuts, and About Folio moved into the **⋯** menu.

## 1.4.0

- **Highlights and notes are first-class.** Select text and a toolbar pops up: click a color to highlight in one click
  (or press H), or choose Note (N) to highlight and write a note. Highlights, notes, drawings, and text boxes now save
  automatically and come back when you reopen a document.
- New **Notes** tab: every highlight with its note (click one to jump to it), a notes box for the whole document, and
  Copy all as Markdown.
- **Ask AI** about the whole document or a selected passage, with clickable page citations. Connect your ChatGPT plan
  with Sign in with ChatGPT, or use your Claude subscription through Claude Code. No API keys needed.
- Focus mode shows a discreet "Esc to exit focus mode" hint.

## 1.3.2

- Historical project-hosting migration. Current Doko downloads are available at
  https://github.com/roqusanalytics/doko/releases/latest.

## 1.3.1

- Folio is now open source under the MIT License.
- Security hardening: a strict Content Security Policy, main-process calls accepted only from Folio's own page,
  locked-down subframes, Electron fuses (no `ELECTRON_RUN_AS_NODE`, `NODE_OPTIONS`, or inspector flags; app code must
  load from an integrity-checked archive), XFA forms disabled, and Electron 45.1.0.
- Link downloads no longer follow redirects from a public site into local-network addresses; the size limit is now 300 MB.
- Password-protected PDFs are no longer kept in Recent. Added **Clear all** to the Recent list.
- New original sample document (replaces a third-party paper).

## 1.3.0

- Drop a PDF link anywhere in Folio, paste one with Ctrl+V outside a text field, or choose **Open from URL**
  (Ctrl+Shift+O). Folio downloads it and opens it automatically. Redirects are followed, the file name comes from the
  server or the final URL, and failed downloads show a clear error while keeping the current document open.
- Night reading remembers its on/off setting across documents and restarts, independently of the interface theme.

## 1.2.0

- Handwritten signatures: capture dark ink on white paper with your camera, or upload a PNG, JPEG, or WebP photo.
  Crop and adjust ink sensitivity to remove the paper background. Processing stays on your device.
- Folio checks each page for PDF signature fields and likely signature lines. Suggestions never sign automatically;
  you review and approve each placement. Signatures are embedded as visual stamp annotations, not cryptographic
  signatures.
- Remembering a signature is optional, and you can forget it at any time.
- **About Folio** has an Automatic updates toggle, saved across restarts. Manual checks remain available when it's off.
- Restart-to-update runs silently, without the Setup wizard.

## 1.1.1

- Faster thumbnails, zooming, reading-progress storage, and search snippets.

## 1.1.0

- Reopens the last document at startup and remembers each document's page, position, zoom, rotation, sidebar, and
  two-page mode.
- Find shows matching-page snippets and match counts.
- **About Folio** shows the version, edition, installation folder, and update status.
- Restores the window's size, position, and maximized state.

## 1.0.2

- Update status and a **Check for updates** button on the home screen.

## 1.0.1

- The toolbar's bottom border stays visible under the window controls.

## 1.0.0

- First release.
