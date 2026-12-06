import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const WWW_DIR = path.join(ROOT, 'www');

function loadEsbuild() {
  const candidates = [
    path.join(ROOT, 'node_modules', 'esbuild'),
    '/home/sandbox/node_modules/esbuild',
  ];
  for (const cand of candidates) {
    try {
      return require(cand);
    } catch {
      // try next
    }
  }
  return require('esbuild');
}

function resolveNodePaths() {
  const paths = [];
  const localNm = path.join(ROOT, 'node_modules');
  const sandboxNm = '/home/sandbox/node_modules';
  if (fs.existsSync(localNm)) paths.push(localNm);
  if (fs.existsSync(sandboxNm)) paths.push(sandboxNm);
  return paths;
}

const OFFLINE_TOUCH_GAMEPAD_SHIM = `<script>
(function(){
  if (window.pillowfort && window.pillowfort.gamepad) return;
  var activeKeys = new Set();
  var overlay = null;
  var currentCfg = null;
  var isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

  function keyToCode(key) {
    if (!key) return '';
    if (key === 'Space' || key === ' ') return 'Space';
    if (key === 'Shift') return 'ShiftLeft';
    if (key === 'Enter') return 'Enter';
    if (key.startsWith('Arrow')) return key;
    if (/^[A-Za-z]$/.test(key)) return 'Key' + key.toUpperCase();
    if (/^[0-9]$/.test(key)) return 'Digit' + key;
    return key;
  }

  function fireKey(key, down) {
    var code = keyToCode(key);
    if (!code) return;
    if (down && activeKeys.has(code)) return;
    if (!down && !activeKeys.has(code)) return;
    if (down) activeKeys.add(code); else activeKeys.delete(code);
    var ev = new KeyboardEvent(down ? 'keydown' : 'keyup', {
      key: key === 'Space' ? ' ' : key,
      code: code,
      bubbles: true,
      cancelable: true
    });
    window.dispatchEvent(ev);
  }

  function releaseAll() {
    Array.from(activeKeys).forEach(function(code) {
      var key = code.startsWith('Key') ? code.slice(3) : (code === 'ShiftLeft' ? 'Shift' : code);
      fireKey(key, false);
    });
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'native-touch-gamepad';
    overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:40;display:none;touch-action:none;';
    overlay.innerHTML =
      '<div id="ntg-dpad" style="position:absolute;left:18px;bottom:22px;width:136px;height:136px;border-radius:50%;background:rgba(24,18,13,0.48);border:2px solid rgba(251,191,36,0.45);pointer-events:auto;touch-action:none;display:flex;align-items:center;justify-content:center;">' +
        '<div id="ntg-knob" style="width:52px;height:52px;border-radius:50%;background:rgba(251,191,36,0.82);border:2px solid #78350f;box-shadow:0 3px 10px rgba(0,0,0,0.45);pointer-events:none;"></div>' +
      '</div>' +
      '<div id="ntg-btns" style="position:absolute;right:18px;bottom:22px;width:148px;height:148px;pointer-events:none;"></div>';
    document.body.appendChild(overlay);

    var dpad = document.getElementById('ntg-dpad');
    var knob = document.getElementById('ntg-knob');
    var padTouchId = null;

    function updatePad(clientX, clientY) {
      var rect = dpad.getBoundingClientRect();
      var cx = rect.left + rect.width / 2;
      var cy = rect.top + rect.height / 2;
      var dx = clientX - cx;
      var dy = clientY - cy;
      var maxR = rect.width * 0.36;
      var dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
      var nx = dx / maxR;
      var ny = dy / maxR;
      var useWasd = currentCfg && currentCfg.dpad === 'wasd';
      var up = useWasd ? 'W' : 'ArrowUp';
      var down = useWasd ? 'S' : 'ArrowDown';
      var left = useWasd ? 'A' : 'ArrowLeft';
      var right = useWasd ? 'D' : 'ArrowRight';
      fireKey(up, ny < -0.28);
      fireKey(down, ny > 0.28);
      fireKey(left, nx < -0.28);
      fireKey(right, nx > 0.28);
    }

    function resetPad() {
      padTouchId = null;
      knob.style.transform = 'translate(0px,0px)';
      ['W','A','S','D','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].forEach(function(k){ fireKey(k, false); });
    }

    dpad.addEventListener('touchstart', function(e) {
      e.preventDefault();
      e.stopPropagation();
      if (padTouchId === null && e.changedTouches[0]) {
        padTouchId = e.changedTouches[0].identifier;
        updatePad(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }
    }, { passive: false });

    dpad.addEventListener('touchmove', function(e) {
      e.preventDefault();
      e.stopPropagation();
      for (var i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === padTouchId) {
          updatePad(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
        }
      }
    }, { passive: false });

    dpad.addEventListener('touchend', function(e) {
      e.preventDefault();
      e.stopPropagation();
      for (var i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === padTouchId) resetPad();
      }
    }, { passive: false });
    dpad.addEventListener('touchcancel', resetPad);

    return overlay;
  }

  function makeBtn(cfg, posStyle, bg) {
    var spec = typeof cfg === 'string' ? { label: cfg, key: 'Space' } : (cfg === true ? { label: 'Act', key: 'Space' } : cfg);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = spec.label || spec.key;
    btn.style.cssText = 'position:absolute;' + posStyle + ';width:56px;height:56px;border-radius:50%;border:2px solid #fef3c7;background:' + bg + ';color:#fff8ea;font-family:var(--font-display,sans-serif);font-size:13px;font-weight:700;pointer-events:auto;touch-action:none;box-shadow:0 4px 10px rgba(0,0,0,0.45);';
    btn.addEventListener('touchstart', function(e) { e.preventDefault(); e.stopPropagation(); fireKey(spec.key, true); }, { passive: false });
    btn.addEventListener('touchend', function(e) { e.preventDefault(); e.stopPropagation(); fireKey(spec.key, false); }, { passive: false });
    btn.addEventListener('touchcancel', function() { fireKey(spec.key, false); });
    return btn;
  }

  window.addEventListener('touchstart', function() {
    isTouchDevice = true;
    if (currentCfg && overlay) overlay.style.display = 'block';
  }, { passive: true, once: true });

  window.pillowfort = window.pillowfort || {};
  window.pillowfort.gamepad = {
    setControls: function(cfg) {
      currentCfg = cfg;
      var el = ensureOverlay();
      if (!cfg) {
        releaseAll();
        el.style.display = 'none';
        return;
      }
      var btns = document.getElementById('ntg-btns');
      btns.innerHTML = '';
      if (cfg.a) btns.appendChild(makeBtn(cfg.a, 'right:0;top:46px', 'rgba(245,158,11,0.88)'));
      if (cfg.b) btns.appendChild(makeBtn(cfg.b, 'left:46px;bottom:0', 'rgba(20,184,166,0.88)'));
      if (cfg.x) btns.appendChild(makeBtn(cfg.x, 'left:0;top:46px', 'rgba(56,189,248,0.88)'));
      if (cfg.y) btns.appendChild(makeBtn(cfg.y, 'left:46px;top:0', 'rgba(168,85,247,0.88)'));
      el.style.display = isTouchDevice ? 'block' : 'none';
    }
  };
})();
</script>`;

async function main() {
  const esbuild = loadEsbuild();

  fs.rmSync(WWW_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(WWW_DIR, 'dist'), { recursive: true });

  const assetsSrc = path.join(ROOT, 'assets');
  if (fs.existsSync(assetsSrc)) {
    fs.cpSync(assetsSrc, path.join(WWW_DIR, 'assets'), { recursive: true });
  }

  await esbuild.build({
    entryPoints: [path.join(ROOT, 'src', 'main.ts')],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    platform: 'browser',
    outfile: path.join(WWW_DIR, 'dist', 'bundle.js'),
    minify: true,
    sourcemap: false,
    alias: {
      'three/addons': 'three/examples/jsm',
    },
    nodePaths: resolveNodePaths(),
  });

  let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  html = html.replace(
    /<script\s+src="https:\/\/www\.gstatic\.com\/pillowfort\/[^"]+"[^>]*><\/script>/gi,
    ''
  );
  html = html.replace(/<script\s+type="importmap">[\s\S]*?<\/script>/i, '');
  html = html.replace(
    /<script\s+type="module"\s+src="dist\/bundle\.js"><\/script>/i,
    `${OFFLINE_TOUCH_GAMEPAD_SHIM}\n  <script src="dist/bundle.js"></script>`
  );

  fs.writeFileSync(path.join(WWW_DIR, 'index.html'), html, 'utf8');

  const bundleSizeKb = (fs.statSync(path.join(WWW_DIR, 'dist', 'bundle.js')).size / 1024).toFixed(1);
  console.log(`Prepared offline native www/ bundle (${bundleSizeKb} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
