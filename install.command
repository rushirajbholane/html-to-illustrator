#!/bin/bash
cd "$(dirname "$0")"
DEST="$HOME/Library/Application Support/Adobe/CEP/extensions/com.h2ai.panel"
echo "Installing HTML to Illustrator - Made_by Rushiraj Bholane..."
rm -rf "$DEST"
mkdir -p "$(dirname "$DEST")"
cp -R com.h2ai.panel "$DEST"
for v in 9 10 11 12; do defaults write com.adobe.CSXS.$v PlayerDebugMode 1; done
echo
echo "Done. Fully quit and restart Illustrator, then open:"
echo "  Window > Extensions > HTML to Illustrator   (or Extensions (Legacy))"
