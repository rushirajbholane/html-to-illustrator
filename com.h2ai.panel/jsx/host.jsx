// Made_by Rushiraj Bholane
// Runs inside Illustrator (ExtendScript)
function h2aiOpen(path) {
  var old = app.userInteractionLevel;
  try {
    var f = new File(path);
    if (!f.exists) return "ERR:file not found " + path;
    app.userInteractionLevel = UserInteractionLevel.DONTDISPLAYALERTS; // no missing-font popups
    var doc = app.open(f);
    app.userInteractionLevel = old;
    try { app.executeMenuCommand("fitall"); } catch (e) {}
    return "OK:" + doc.name + " (" + doc.layers.length + " layers)";
  } catch (e) {
    try { app.userInteractionLevel = old; } catch (e2) {}
    return "ERR:" + e;
  }
}
