// Made_by Rushiraj Bholane
// Node-side: drives a headless Chrome/Edge over the DevTools protocol, runs converter.js in the page.
// Kept ES2017-safe (CEP ships old Node versions).
var cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
var WebSocket = require('ws');

function findBrowser() {
  var env = process.env, c = [];
  if (env.H2AI_CHROME) c.push(env.H2AI_CHROME);
  if (process.platform === 'win32') {
    var pf = [env['PROGRAMFILES'], env['PROGRAMFILES(X86)'], env['LOCALAPPDATA']].filter(Boolean);
    pf.forEach(function (p) {
      c.push(p + '\\Google\\Chrome\\Application\\chrome.exe', p + '\\Microsoft\\Edge\\Application\\msedge.exe', p + '\\BraveSoftware\\Brave-Browser\\Application\\brave.exe');
    });
  } else if (process.platform === 'darwin') {
    ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium'].forEach(function (n) { c.push('/Applications/' + n + '.app/Contents/MacOS/' + n); });
  } else {
    c.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge');
  }
  for (var i = 0; i < c.length; i++) if (fs.existsSync(c[i])) return c[i];
  return null;
}

function rmrf(p) {
  try {
    if (!fs.existsSync(p)) return;
    fs.readdirSync(p).forEach(function (f) {
      var q = path.join(p, f);
      if (fs.lstatSync(q).isDirectory()) rmrf(q); else try { fs.unlinkSync(q); } catch (e) {}
    });
    fs.rmdirSync(p);
  } catch (e) {}
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function getJson(port, p) {
  return new Promise(function (res, rej) {
    http.get({ host: '127.0.0.1', port: port, path: p }, function (r) {
      var b = ''; r.on('data', function (d) { b += d; });
      r.on('end', function () { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
    }).on('error', rej);
  });
}

var STUB = "window.chrome={runtime:{onMessage:{addListener:function(){}},sendMessage:async function(m){try{var r=await fetch(m.url);if(!r.ok)return{ok:false};var b=await r.blob();var t=b.type;if(!/^image\\//.test(t)){var e=(m.url.split('?')[0].split('.').pop()||'').toLowerCase();t={svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',avif:'image/avif'}[e]||t;b=new Blob([b],{type:t});}var d=await new Promise(function(res,rej){var f=new FileReader();f.onload=function(){res(f.result)};f.onerror=rej;f.readAsDataURL(b)});return{ok:true,dataUrl:d}}catch(e){return{ok:false}}}}};";
var SCROLL = "(async()=>{try{await document.fonts.ready}catch(e){}var y=0;while(y<document.documentElement.scrollHeight&&y<40000){window.scrollTo(0,y);y+=window.innerHeight*0.8;await new Promise(function(r){setTimeout(r,120)})}window.scrollTo(0,0);await new Promise(function(r){setTimeout(r,600)});return true})()";

/**
 * opts: {url, width, height, layers, images, shadows, converterPath, log}
 * returns {svg, filename, count, fonts, note}
 */
async function captureUrl(o) {
  var log = o.log || function () {};
  var exe = findBrowser();
  if (!exe) throw new Error('Chrome, Edge or Brave was not found. Install Chrome, or set the H2AI_CHROME environment variable to its path.');
  var converter = fs.readFileSync(o.converterPath, 'utf8');
  var port = 9300 + Math.floor(Math.random() * 600);
  var profile = fs.mkdtempSync(path.join(os.tmpdir(), 'h2ai-'));
  var args = ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--disable-web-security', '--allow-file-access-from-files',
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio', '--force-device-scale-factor=1', '--window-size=' + o.width + ',' + o.height, 'about:blank'];
  log('Starting browser…');
  var proc = cp.spawn(exe, args, { stdio: 'ignore', windowsHide: true });
  var ws = null;
  try {
    var targets = null;
    for (var i = 0; i < 60 && !targets; i++) {
      await sleep(250);
      try { var t = await getJson(port, '/json/list'); if (t.some(function (x) { return x.type === 'page'; })) targets = t; } catch (e) {}
    }
    if (!targets) throw new Error('Browser did not start.');
    var page = targets.filter(function (x) { return x.type === 'page'; })[0];
    ws = new WebSocket(page.webSocketDebuggerUrl, { perMessageDeflate: false, maxPayload: 512 * 1024 * 1024 });
    await new Promise(function (res, rej) { ws.on('open', res); ws.on('error', rej); });
    var id = 0, pending = {}, listeners = [];
    ws.on('message', function (m) {
      var d = JSON.parse(m);
      if (d.id && pending[d.id]) { var p = pending[d.id]; delete pending[d.id]; d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
      else listeners.forEach(function (l) { l(d); });
    });
    var send = function (method, params) { return new Promise(function (res, rej) { var n = ++id; pending[n] = { res: res, rej: rej }; ws.send(JSON.stringify({ id: n, method: method, params: params || {} })); }); };

    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: o.width, height: o.height, deviceScaleFactor: 1, mobile: o.width < 500 });
    var loaded = new Promise(function (res) { listeners.push(function (d) { if (d.method === 'Page.loadEventFired') res(); }); });
    log('Loading page…');
    var nav = await send('Page.navigate', { url: o.url });
    if (nav.errorText) throw new Error('Could not load page: ' + nav.errorText);
    await Promise.race([loaded, sleep(45000)]);
    await sleep(1200);
    log('Scrolling to load lazy content…');
    await send('Runtime.evaluate', { expression: SCROLL, awaitPromise: true, returnByValue: true });
    log('Converting…');
    var opts = JSON.stringify({ layers: o.layers, images: o.images, shadows: o.shadows });
    var expr = '(async()=>{' + STUB + '\n' + converter + '\nreturn await window.__h2ai.capture("page",' + opts + ');})()';
    var r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
    return r.result.value;
  } finally {
    try { if (ws) ws.close(); } catch (e) {}
    try { proc.kill(); } catch (e) {}
    setTimeout(function () { rmrf(profile); }, 2000);
  }
}
module.exports = { captureUrl: captureUrl, findBrowser: findBrowser };
