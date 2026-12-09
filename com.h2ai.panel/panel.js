// Made_by Rushiraj Bholane
(function () {
  var req = window.require || (window.cep_node && window.cep_node.require);
  var $ = function (id) { return document.getElementById(id); };
  var logEl = $('log');
  function log(m, cls) { logEl.textContent = m; logEl.className = cls || ''; }
  if (!req) { log('Node.js is not enabled for this panel. Re-run the installer and restart Illustrator.', 'err'); $('go').disabled = true; return; }

  var fs = req('fs'), path = req('path'), os = req('os');
  var root = decodeURIComponent(window.__adobe_cep__.getSystemPath('extension')).replace(/^file:\/\/\/?/, '');
  if (!/^[A-Za-z]:/.test(root)) root = '/' + root;
  var cap = req(path.join(root, 'capture.js'));

  var KEY = 'h2ai.prefs';
  try { var p = JSON.parse(localStorage.getItem(KEY) || '{}'); ['url', 'device', 'layers'].forEach(function (k) { if (p[k]) $(k).value = p[k]; }); if (p.images === false) $('images').checked = false; if (p.shadows === false) $('shadows').checked = false; } catch (e) {}

  function evalJsx(code) { return new Promise(function (res) { window.__adobe_cep__.evalScript(code, res); }); }

  $('go').onclick = async function () {
    var url = $('url').value.trim();
    if (!url) { log('Enter a URL first.', 'err'); return; }
    if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = 'https://' + url;
    var wh = $('device').value.split('x').map(Number);
    try { localStorage.setItem(KEY, JSON.stringify({ url: $('url').value, device: $('device').value, layers: $('layers').value, images: $('images').checked, shadows: $('shadows').checked })); } catch (e) {}
    $('go').disabled = true; log('Working…');
    try {
      var r = await cap.captureUrl({
        url: url, width: wh[0], height: wh[1], layers: $('layers').value, images: $('images').checked, shadows: $('shadows').checked,
        converterPath: path.join(root, 'converter.js'), log: log
      });
      var dir = path.join(os.homedir(), 'Documents', 'HTML to Illustrator');
      try { fs.mkdirSync(path.join(os.homedir(), 'Documents')); } catch (e) {}
      try { fs.mkdirSync(dir); } catch (e) {}
      var host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) {}
      var name = (host || r.filename.replace(/\.svg$/, '')).replace(/[^A-Za-z0-9._-]+/g, '_') + '-' + wh[0] + '.svg';
      var file = path.join(dir, name);
      fs.writeFileSync(file, r.svg);
      log('Opening in Illustrator…');
      var out = await evalJsx('h2aiOpen(' + JSON.stringify(file) + ')');
      if (/^OK:/.test(out)) log(out.slice(3) + '\nSaved: ' + file + (r.fonts.length ? '\nFonts: ' + r.fonts.slice(0, 6).join(', ') : '') + (r.note ? '\n' + r.note : ''), 'ok');
      else log('Saved ' + file + ' but Illustrator could not open it:\n' + out, 'err');
    } catch (e) {
      log(String(e && e.message || e), 'err');
    } finally { $('go').disabled = false; }
  };
})();
