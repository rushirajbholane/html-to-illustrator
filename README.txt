HTML to Illustrator - Illustrator panel
Made_by Rushiraj Bholane
=======================================
Type a URL inside Illustrator; the panel renders the page in a hidden Chrome/Edge/Brave,
converts it to layered vector SVG (live text, gradients, clipping, embedded images,
named layers) and opens it as a new Illustrator document.

INSTALL (Illustrator CC 2014 - 2025, Windows or macOS)
  Windows : double-click install.bat
  macOS   : double-click install.command  (if blocked: right-click > Open)
  Then fully quit and restart Illustrator.
  Open it from  Window > Extensions > HTML to Illustrator  (newer versions: Extensions (Legacy)).

The installer copies the panel to your user CEP folder and enables "PlayerDebugMode",
which Adobe requires for panels that are not signed with a paid certificate.

REQUIREMENTS
  Google Chrome, Microsoft Edge or Brave installed (found automatically).
  To use a custom browser, set the H2AI_CHROME environment variable to its executable path.

USE
  Paste URL > choose viewport width (Desktop/Laptop/Tablet/Mobile) > Capture & open.
  A copy of each SVG is saved to Documents/HTML to Illustrator.

LIMITS
  - Pages that need a login cannot be captured (a fresh browser profile is used).
  - Web fonts are not embedded; install the fonts listed in the panel, or Illustrator substitutes.
  - Not converted: rotated/skewed transforms, ::before/::after content, conic gradients,
    text-shadow, blend modes, video / cross-origin iframes (grey placeholders).
  - Pages taller than ~16,000 px are cropped (Illustrator canvas limit).

UNINSTALL: run uninstall.bat / uninstall.command.
