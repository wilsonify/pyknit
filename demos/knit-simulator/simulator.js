  (function() {
    var steps = [], cur = 0, playing = false, timer = null, speedMs = 400;
    var sockMode = false;
    var raglanMode = false;
    var hatMode = false;
    var swatchMode = false;
    var metaSections = [];
    var metaCounts = null;
    var topDown = false;
    var speedMap = {slow: 800, normal: 400, fast: 150};
    var lastSig = null, lastRevision = null, animRaf = null;
    function $(id) { return document.getElementById(id); }

    /* ── Sweater geometry (viewBox 0 0 320 340, bottom-up) ──── */
    var TOP_Y = 64;          // shoulder line
    var HEM_Y = 318;         // cast-on hem
    var MIN_REVEAL = 12;     // small sliver of fabric at step 0
    var garment = {totalRows: 1, bandH: 1};

    /* Simple outer boundary: hem -> left sleeve -> shoulder -> neckline
       scoop -> right shoulder -> right sleeve -> hem.  The armhole seams
       and sleeve shapes are decorative strokes drawn on top, not part of
       the clip (a non-simple path here would break the clip fill). */
    var SILHOUETTE =
      "M56,318 L66,150 L100,64 L108,64 " +
      "C130,108 190,108 212,64 L220,64 L254,150 L264,318 Z";

    /* ── SVG scaffold: built once per simulation ───────────── */
    function sweaterSvg() {
      return '' +
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 340" role="img" aria-label="Knitted sweater being constructed">' +
        '<defs>' +
          '<linearGradient id="bodyGrad" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0" stop-color="#c4a8d8"/>' +
            '<stop offset="0.5" stop-color="#e8dbf1"/>' +
            '<stop offset="1" stop-color="#c4a8d8"/>' +
          '</linearGradient>' +
          '<linearGradient id="sideShade" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0" stop-color="rgba(43,35,51,0.20)"/>' +
            '<stop offset="0.28" stop-color="rgba(43,35,51,0)"/>' +
            '<stop offset="0.72" stop-color="rgba(43,35,51,0)"/>' +
            '<stop offset="1" stop-color="rgba(43,35,51,0.20)"/>' +
          '</linearGradient>' +
          '<pattern id="knitPat" width="12" height="8" patternUnits="userSpaceOnUse">' +
            '<path d="M3,7.2 L6,1.8 L9,7.2" fill="none" stroke="rgba(90,42,117,0.16)" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>' +
          '</pattern>' +
          '<pattern id="ribPat" width="7" height="7" patternUnits="userSpaceOnUse">' +
            '<path d="M1.8,0 L1.8,7 M5.2,0 L5.2,7" stroke="rgba(90,42,117,0.14)" stroke-width="1"/>' +
          '</pattern>' +
          '<clipPath id="sweaterClip"><path d="' + SILHOUETTE + '"/></clipPath>' +
          '<clipPath id="revealClip"><rect id="revealRect" x="0" y="340" width="320" height="0"/></clipPath>' +
          '<filter id="softShadow" x="-25%" y="-25%" width="150%" height="150%">' +
            '<feDropShadow dx="0" dy="6" stdDeviation="5" flood-color="#2b2333" flood-opacity="0.28"/>' +
          '</filter>' +
        '</defs>' +
        '<ellipse cx="160" cy="327" rx="118" ry="8" fill="rgba(43,35,51,0.10)"/>' +
        '<g filter="url(#softShadow)">' +
          '<g clip-path="url(#sweaterClip)">' +
            '<g clip-path="url(#revealClip)">' +
              '<rect id="baseFabric" x="0" y="0" width="320" height="340" fill="url(#bodyGrad)"/>' +
              '<path d="M56,318 L66,150 L100,64 L94,170 L90,318 Z" fill="rgba(90,42,117,0.07)"/>' +
              '<path d="M264,318 L254,150 L220,64 L226,170 L230,318 Z" fill="rgba(90,42,117,0.07)"/>' +
              '<g id="bands"></g>' +
              '<g id="hem-strip"></g>' +
              '<g id="separators"></g>' +
              '<path d="M90,318 L94,170" fill="none" stroke="rgba(43,35,51,0.13)" stroke-width="1.5"/>' +
              '<path d="M230,318 L226,170" fill="none" stroke="rgba(43,35,51,0.13)" stroke-width="1.5"/>' +
              '<rect x="0" y="0" width="320" height="340" fill="url(#sideShade)"/>' +
              '<path d="M108,64 C130,108 190,108 212,64" fill="none" stroke="#b39bcb" stroke-width="11" stroke-linecap="round" opacity="0.9"/>' +
              '<path d="M56,318 L264,318" stroke="rgba(43,35,51,0.18)" stroke-width="2" stroke-linecap="round"/>' +
            '</g>' +
          '</g>' +
        '</g>' +
        '<g clip-path="url(#revealClip)">' +
          '<path d="' + SILHOUETTE + '" fill="none" stroke="rgba(90,42,117,0.28)" stroke-width="2" stroke-linejoin="round"/>' +
        '</g>' +
      '</svg>';
    }

    function isRib(step) {
      var ops = step.row_ops || [];
      for (var i = 0; i < ops.length; i++) if (ops[i] === 1) return true;
      return false;
    }

    function bandHtml(i, step) {
      var origin = topDown ? TOP_Y : HEM_Y;
      var top = (origin + (topDown ? 1 : -1) * (i + 1) * garment.bandH).toFixed(2);
      var h = garment.bandH.toFixed(2);
      var html = '';
      if (isRib(step)) {
        html += '<rect x="0" y="' + top + '" width="320" height="' + h + '" fill="rgba(123,63,160,0.10)"/>';
      }
      var pat = isRib(step) ? 'url(#ribPat)' : 'url(#knitPat)';
      html += '<rect x="0" y="' + top + '" width="320" height="' + h + '" fill="' + pat + '"/>';
      if (step.kind === 'bind_off') {
        html += '<line x1="40" y1="' + top + '" x2="280" y2="' + top + '" stroke="rgba(90,42,117,0.4)" stroke-width="2.5" stroke-linecap="round"/>';
      }
      return html;
    }

    function buildSweater() {
      if (!steps || !steps.length) throw new Error('no simulation steps');
      garment.totalRows = Math.max(steps.length - 1, 1);
      garment.bandH = (HEM_Y - TOP_Y) / garment.totalRows;

      /* one band per knitted row; the cast-on step renders as the hem strip */
      var bands = '';
      for (var i = 1; i < steps.length; i++) {
        bands += bandHtml(i - 1, steps[i]);
      }
      var seps = '';
      for (var i = 1; i < steps.length - 1; i++) {
        var origin = topDown ? TOP_Y : HEM_Y;
        var y = (origin + (topDown ? 1 : -1) * i * garment.bandH).toFixed(2);
        seps += '<line x1="0" y1="' + y + '" x2="320" y2="' + y + '" stroke="rgba(43,35,51,0.12)" stroke-width="1"/>';
      }
      var stripOrigin = topDown ? TOP_Y : (HEM_Y - MIN_REVEAL);
      var strip =
        '<rect x="0" y="' + stripOrigin + '" width="320" height="' + MIN_REVEAL +
        '" fill="rgba(90,42,117,0.18)"/>' +
        '<rect x="0" y="' + stripOrigin + '" width="320" height="' + MIN_REVEAL +
        '" fill="url(#ribPat)"/>';
      var svg = sweaterSvg();
      $('garment-view').innerHTML = svg;
      $('garment-view').querySelector('#bands').innerHTML = bands;
      $('garment-view').querySelector('#hem-strip').innerHTML = strip;
      $('garment-view').querySelector('#separators').innerHTML = seps;
      return true;
    }

    /* ── Reveal ─────────────────────────────────────────────── */

    function revealFor(i) {
      /* Bottom-up (manual sweaters): the clip rect reaches the floor (y 340)
         and the height includes the empty space below the hem, so the sliver
         anchors on the hem itself.  Top-down (raglan plans): the fabric is
         exposed from the shoulders down, starting with the cast-on collar. */
      if (topDown) {
        if (i <= 0) return TOP_Y + MIN_REVEAL;
        return TOP_Y + MIN_REVEAL + i * garment.bandH;
      }
      if (i <= 0) return (340 - HEM_Y) + MIN_REVEAL;
      return (340 - HEM_Y) + i * garment.bandH;
    }

    function setReveal(h, animate) {
      var rect = $('revealRect');
      if (!rect) return;
      var curH = Number.parseFloat(rect.getAttribute('height')) || 0;
      var targetY = topDown ? 0 : (340 - h);
      if (animRaf) { cancelAnimationFrame(animRaf); animRaf = null; }
      if (!animate || Math.abs(curH - h) < 0.5) {
        rect.setAttribute('height', String(h));
        rect.setAttribute('y', String(targetY));
        return;
      }
      var t0 = null;
      function frame(ts) {
        if (t0 === null) t0 = ts;
        var k = Math.min((ts - t0) / 240, 1);
        var e = 1 - Math.pow(1 - k, 3); /* ease-out cubic */
        var v = curH + (h - curH) * e;
        rect.setAttribute('height', String(v));
        rect.setAttribute('y', String(topDown ? 0 : (340 - v)));
        if (k < 1) animRaf = requestAnimationFrame(frame);
      }
      animRaf = requestAnimationFrame(frame);
    }

    /* ── Swatch (small manual patterns) ─────────────────────── */
    /* A small pattern like 'co 10 / k2 p2 across / k all' is not a
       garment: it is a swatch.  Show the live stitches as loops hanging
       on a needle, and each completed row as a band of individual stitch
       glyphs beneath it — knit Vs vs purl bumps, drawn per stitch from the
       step's own row_ops — so the knitter sees exactly what the
       instructions do.  The working row slides from the needle down into
       the fabric. */

    var swatch = {x0: 40, x1: 280, fabricY: 82, rowH: 30,
                  needleY0: 52, needleY1: 60, curR: 0, timer: null};

    function isSwatchPattern(parsed, meta) {
      if (meta && (meta.garment === 'sock' || meta.garment === 'raglan' || meta.garment === 'hat')) return false;
      var castOn = (parsed[0] && parsed[0].n) || 0;
      return castOn >= 1 && castOn <= 24 &&
             parsed.length >= 1 && parsed.length <= 60;
    }

    function swatchNeedleY(x) {
      return swatch.needleY0 + (x - 28) * (swatch.needleY1 - swatch.needleY0) / 264;
    }

    function swatchSvg(rows, rowH) {
      var fabH = rows * rowH;
      var H = Math.round(swatch.fabricY + fabH + 18);
      return '' +
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 ' + H + '" role="img" aria-label="Knitting swatch being constructed">' +
        '<rect x="30" y="' + (swatch.fabricY - 6) + '" width="260" height="' + (fabH + 12) + '" rx="8" fill="#f7f2fc" stroke="rgba(90,42,117,0.12)"/>' +
        '<path d="M28,52 Q160,58 292,60" fill="none" stroke="#a9b0bd" stroke-width="5" stroke-linecap="round"/>' +
        '<circle cx="292" cy="60" r="7" fill="#6b7180"/>' +
        '<g id="swatch-loops"></g>' +
        '<g id="swatch-rows"></g>' +
        '<g id="swatch-working"></g>' +
      '</svg>';
    }

    function buildSwatch() {
      if (!steps || !steps.length) throw new Error('no simulation steps');
      var rows = Math.max(steps.length - 1, 1);
      swatch.rowH = Math.max(8, Math.min(30, 320 / rows));
      $('garment-view').innerHTML = swatchSvg(rows, swatch.rowH);
      return true;
    }

    function swatchStitch(code, cx, y, rowH, spacing) {
      var h = rowH * 0.74;
      var w = clamp(spacing * 0.42, 2.2, 5);
      var top = y + rowH * 0.14;
      var K = '#7c55b0', P = '#3f2459', YO = '#b98cd9', DC = '#a33e5c', BO = '#8a6bb0';
      if (code === 1) {   /* purl: a wide horizontal bump on short legs */
        var bw = w * 1.25;
        var by = top + h * 0.26;
        return '<path d="M' + (cx - bw) + ',' + by + ' Q' + cx + ',' + (by + h * 0.34) + ' ' + (cx + bw) + ',' + by + '" fill="none" stroke="' + P + '" stroke-width="2.6" stroke-linecap="round"/>' +
               '<path d="M' + (cx - bw) + ',' + by + ' L' + (cx - bw) + ',' + (by + h * 0.48) + ' M' + (cx + bw) + ',' + by + ' L' + (cx + bw) + ',' + (by + h * 0.48) + '" fill="none" stroke="' + P + '" stroke-width="2" stroke-linecap="round"/>';
      }
      if (code === 2) {   /* yarn over: an open loop */
        return '<ellipse cx="' + cx + '" cy="' + (top + h * 0.5) + '" rx="' + Math.max(2.2, w * 0.6) + '" ry="' + (h * 0.42) + '" fill="none" stroke="' + YO + '" stroke-width="2"/>';
      }
      if (code === 3) {   /* decrease: a knit V with a merge mark */
        return '<path d="M' + (cx - w) + ',' + top + ' L' + cx + ',' + (top + h) + ' L' + (cx + w) + ',' + top + '" fill="none" stroke="' + K + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path d="M' + (cx - w * 1.7) + ',' + (top + h * 0.16) + ' Q' + cx + ',' + (top - 3) + ' ' + (cx + w * 1.7) + ',' + (top + h * 0.16) + '" fill="none" stroke="' + DC + '" stroke-width="1.7" stroke-linecap="round"/>';
      }
      if (code === 4) {   /* bind off: a V under a chain bar */
        return '<path d="M' + (cx - w) + ',' + top + ' L' + cx + ',' + (top + h) + ' L' + (cx + w) + ',' + top + '" fill="none" stroke="' + BO + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
               '<path d="M' + (cx - w * 1.6) + ',' + (top + h * 0.12) + ' Q' + cx + ',' + (top - 3) + ' ' + (cx + w * 1.6) + ',' + (top + h * 0.12) + '" fill="none" stroke="' + BO + '" stroke-width="1.7" stroke-linecap="round"/>';
      }
      return '<path d="M' + (cx - w) + ',' + top + ' L' + cx + ',' + (top + h) + ' L' + (cx + w) + ',' + top + '" fill="none" stroke="' + K + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>';
    }

    function swatchBandHtml(rowIdx, step, y, rowH) {
      var ops = step.row_ops || [];
      var worked = ops.length || 1;
      var w = (swatch.x1 - swatch.x0) / worked;
      var html = '<text x="21" y="' + (y + rowH * 0.62) + '" text-anchor="middle" font-size="9" fill="#b3a6c2">' + (rowIdx + 1) + '</text>';
      for (var i = 0; i < ops.length; i++) {
        var cx = swatch.x0 + (i + 0.5) * w;
        html += swatchStitch(ops[i], cx, y, rowH, w);
      }
      return html;
    }

    function renderSwatch(r) {
      var rowF = Math.floor(r);
      var frac = r - rowF;
      var rowsHtml = '', workingHtml = '', loopsHtml = '';
      var y0 = swatch.fabricY;
      for (var k = 0; k < rowF && k + 1 < steps.length; k++) {
        rowsHtml += swatchBandHtml(k, steps[k + 1], y0 + k * swatch.rowH, swatch.rowH);
      }
      if (rowF + 1 < steps.length && frac > 0.001) {
        var slotY = y0 + rowF * swatch.rowH;
        var midX = (swatch.x0 + swatch.x1) / 2;
        var dy = (1 - frac) * (swatchNeedleY(midX) - slotY);
        workingHtml = '<g transform="translate(0,' + dy.toFixed(1) + ')" opacity="' + (0.35 + 0.65 * frac).toFixed(2) + '">' +
                      swatchBandHtml(rowF, steps[rowF + 1], slotY, swatch.rowH) + '</g>';
      }
      var nIdx = Math.min(Math.ceil(r), steps.length - 1);
      var liveN = Math.max(steps[nIdx].n || 0, 0);
      var lw = (swatch.x1 - swatch.x0) / Math.max(liveN, 1);
      for (var i = 0; i < liveN; i++) {
        var x = swatch.x0 + (i + 0.5) * lw;
        var ny = swatchNeedleY(x);
        loopsHtml += '<path d="M' + (x - 3.5) + ',' + ny + ' Q' + (x - 4) + ',' + (ny + 9) + ' ' + x + ',' + (ny + 9) +
                     ' Q' + (x + 4) + ',' + (ny + 9) + ' ' + (x + 3.5) + ',' + ny + '" fill="none" stroke="#7c55b0" stroke-width="2.2" stroke-linecap="round"/>';
      }
      var L = $('swatch-loops'), R = $('swatch-rows'), W = $('swatch-working');
      if (L) L.innerHTML = loopsHtml;
      if (R) R.innerHTML = rowsHtml;
      if (W) W.innerHTML = workingHtml;
    }

    function swatchRevealFor(i) {
      return i;   /* rows completed (0 = cast-on only) */
    }

    function setSwatchReveal(r, animate) {
      var curR = swatch.curR != null ? swatch.curR : 0;
      if (animRaf) { cancelAnimationFrame(animRaf); animRaf = null; }
      if (swatch.timer) { clearTimeout(swatch.timer); swatch.timer = null; }
      function apply(v) {
        swatch.curR = v;
        renderSwatch(v);
      }
      if (!animate || Math.abs(curR - r) < 0.02) { apply(r); return; }
      var t0 = null;
      function frame(ts) {
        if (t0 === null) t0 = ts;
        var k = Math.min((ts - t0) / 240, 1);
        var e = 1 - Math.pow(1 - k, 3);
        apply(curR + (r - curR) * e);
        if (k < 1) animRaf = requestAnimationFrame(frame);
      }
      animRaf = requestAnimationFrame(frame);
      /* safety net: rAF can be throttled in background tabs/previews */
      swatch.timer = setTimeout(function() {
        if (animRaf) { cancelAnimationFrame(animRaf); animRaf = null; }
        apply(r);
      }, 420);
    }

    /* ── Status banner ──────────────────────────────────────── */

    function setStatus(state, message, detail) {
      var banner = $('status-banner');
      if (banner) banner.className = 'status-banner ' + state;
      var msg = $('status-message');
      if (msg) msg.textContent = message;
      var det = $('status-detail');
      if (det) det.textContent = detail || '';
    }

    function esc(s) {
      return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    /* ── Sock geometry (bent schematic, cuff top-left -> toe right) ── */

    var sock = {totalLen: 1, minSliver: 18};

    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

    function readMeta() {
      try {
        var raw = window.sim_meta_json;
        if (!raw) return null;
        if (typeof raw === 'string') return JSON.parse(raw);
        if (typeof raw.toJs === 'function') return raw.toJs();
        return raw;
      } catch (e) { return null; }
    }

    function sockGeometry(castOn, ankleSts) {
      var bx = 26, ty = 26, soleY = 192, ankleY = 152;
      var toeStartX = 204, toeEndX = 268, toeTipY = 160;
      var cuffDepth = clamp(16 + castOn * 0.5, 26, 64);
      var ankleDepth = clamp(14 + ankleSts * 0.45, 24, 58);
      return {
        bx: bx, ty: ty, soleY: soleY, ankleY: ankleY,
        toeStartX: toeStartX, toeEndX: toeEndX, toeTipY: toeTipY,
        cuffFrontX: bx + cuffDepth, ankleFrontX: bx + ankleDepth
      };
    }

    function sockSilhouette(g) {
      return 'M' + g.bx + ',' + g.ty +
        ' L' + g.bx + ',' + g.soleY +
        ' L' + g.toeStartX + ',' + g.soleY +
        ' Q' + g.toeEndX + ',' + g.soleY + ' ' + g.toeEndX + ',' + g.toeTipY +
        ' L' + g.ankleFrontX + ',' + g.ankleY +
        ' L' + g.cuffFrontX + ',' + g.ty + ' Z';
    }

    /* Knitting direction: cast-on edge (top of the cuff), down the leg,
       around the heel, along the sole and up the toe curve. */
    function sockCenterline(g) {
      return 'M' + g.bx + ',' + g.ty +
        ' L' + g.cuffFrontX + ',' + g.ty +
        ' L' + g.ankleFrontX + ',' + g.ankleY +
        ' L' + g.ankleFrontX + ',' + g.soleY +
        ' L' + (g.bx + 8) + ',' + g.soleY +
        ' L' + g.toeStartX + ',' + g.soleY +
        ' Q' + g.toeEndX + ',' + g.soleY + ' ' + g.toeEndX + ',' + g.toeTipY;
    }

    function sockSvg(g) {
      var sil = sockSilhouette(g);
      return '' +
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 230" role="img" aria-label="Knitted sock being constructed">' +
        '<defs>' +
          '<linearGradient id="sockGrad" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="#eef0fa"/>' +
            '<stop offset="0.55" stop-color="#dbe0f3"/>' +
            '<stop offset="1" stop-color="#c2cbe9"/>' +
          '</linearGradient>' +
          '<linearGradient id="sockShade" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="rgba(43,35,51,0.14)"/>' +
            '<stop offset="0.5" stop-color="rgba(43,35,51,0)"/>' +
            '<stop offset="1" stop-color="rgba(43,35,51,0.12)"/>' +
          '</linearGradient>' +
          '<pattern id="sockKnit" width="11" height="8" patternUnits="userSpaceOnUse">' +
            '<path d="M2.6,7 L5.5,1.6 L8.4,7" fill="none" stroke="rgba(90,42,117,0.15)" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round"/>' +
          '</pattern>' +
          '<pattern id="sockRib" width="6" height="6" patternUnits="userSpaceOnUse">' +
            '<path d="M1.6,0 L1.6,6 M4.4,0 L4.4,6" stroke="rgba(90,42,117,0.14)" stroke-width="1"/>' +
          '</pattern>' +
          '<pattern id="sockHeel" width="8" height="8" patternUnits="userSpaceOnUse">' +
            '<path d="M0,8 L8,0" stroke="rgba(90,42,117,0.13)" stroke-width="1.2"/>' +
          '</pattern>' +
          '<clipPath id="sockSilClip"><path d="' + sil + '"/></clipPath>' +
          '<mask id="sockRevealMask" maskUnits="userSpaceOnUse">' +
            '<path id="sockRevealPath" d="' + sockCenterline(g) + '" fill="none" stroke="#fff" stroke-width="112" stroke-linecap="butt"/>' +
          '</mask>' +
          '<filter id="sockShadow" x="-25%" y="-25%" width="150%" height="150%">' +
            '<feDropShadow dx="0" dy="5" stdDeviation="5" flood-color="#2b2333" flood-opacity="0.25"/>' +
          '</filter>' +
        '</defs>' +
        '<ellipse cx="150" cy="212" rx="132" ry="8" fill="rgba(43,35,51,0.10)"/>' +
        '<g filter="url(#sockShadow)">' +
          '<g clip-path="url(#sockSilClip)" mask="url(#sockRevealMask)">' +
            '<rect x="0" y="0" width="360" height="230" fill="url(#sockGrad)"/>' +
            '<rect x="0" y="0" width="360" height="230" fill="url(#sockKnit)"/>' +
            '<g id="sock-regions"></g>' +
            '<rect x="0" y="0" width="360" height="230" fill="url(#sockShade)"/>' +
          '</g>' +
        '</g>' +
        '<g clip-path="url(#sockSilClip)" mask="url(#sockRevealMask)">' +
          '<path d="' + sil + '" fill="none" stroke="rgba(90,42,117,0.32)" stroke-width="2" stroke-linejoin="round"/>' +
        '</g>' +
      '</svg>';
    }

    function buildSock() {
      if (!steps || !steps.length) throw new Error('no simulation steps');
      var meta = readMeta();
      var s = meta && meta.sock ? meta.sock : {};
      var castOn = s.cast_on_stitches || steps[0].n || 64;
      var ankle = s.ankle_stitches || castOn;
      var g = sockGeometry(castOn, ankle);
      $('garment-view').innerHTML = sockSvg(g);

      var path = $('sockRevealPath');
      sock.totalLen = path.getTotalLength() || 1;
      path.setAttribute('stroke-dasharray', String(sock.totalLen));
      path.setAttribute('stroke-dashoffset', String(sock.totalLen));

      /* region overlays: rib cuff, heel patch, decrease markers — every
         round comes from the calculator pattern, nothing is invented */
      var regions = '';
      var total = steps.length;
      var ribN = 0, heelN = 0, decPts = [];
      for (var i = 0; i < total; i++) {
        var st = steps[i];
        if (st.texture === 'rib') ribN++;
        if (st.texture === 'heel' || st.texture === 'gusset') heelN++;
        if (st.decreases > 0) decPts.push(i);
      }
      var legLen = g.soleY - g.ty;
      var cuffH = clamp(ribN / total * legLen, 16, 92);
      var heelH = clamp(heelN / total * legLen + 10, 14, 70);
      if (ribN > 0) {
        regions += '<rect x="' + (g.bx - 2) + '" y="' + (g.ty - 2) + '" width="' + (g.cuffFrontX - g.bx + 4) + '" height="' + cuffH.toFixed(1) + '" fill="rgba(123,63,160,0.10)"/>';
        regions += '<rect x="' + (g.bx - 2) + '" y="' + (g.ty - 2) + '" width="' + (g.cuffFrontX - g.bx + 4) + '" height="' + cuffH.toFixed(1) + '" fill="url(#sockRib)"/>';
      }
      if (heelN > 0) {
        regions += '<rect x="' + (g.bx - 2) + '" y="' + (g.soleY - heelH).toFixed(1) + '" width="' + (g.ankleFrontX - g.bx + 4) + '" height="' + heelH.toFixed(1) + '" fill="rgba(123,63,160,0.08)"/>';
        regions += '<rect x="' + (g.bx - 2) + '" y="' + (g.soleY - heelH).toFixed(1) + '" width="' + (g.ankleFrontX - g.bx + 4) + '" height="' + heelH.toFixed(1) + '" fill="url(#sockHeel)"/>';
      }
      for (var d = 0; d < decPts.length; d++) {
        var frac = decPts[d] / Math.max(total - 1, 1);
        var pt = path.getPointAtLength(sock.minSliver + frac * (sock.totalLen - sock.minSliver));
        regions += '<circle cx="' + pt.x.toFixed(1) + '" cy="' + pt.y.toFixed(1) + '" r="2.2" fill="rgba(90,42,117,0.55)"/>';
      }
      $('garment-view').querySelector('#sock-regions').innerHTML = regions;
      return true;
    }

    function sockRevealFor(i) {
      var f = steps[i].progress != null ? steps[i].progress : (i / Math.max(steps.length - 1, 1));
      return sock.minSliver + f * (sock.totalLen - sock.minSliver);
    }

    /* ── Raglan sweater (top-down, section-aware) ──────────── */

    /* The garment is drawn as three independent pieces so the construction
       is honest: the torso (collar -> widening yoke -> body -> hem) is
       revealed top-down while the neckline/yoke/body sections run, and each
       sleeve only appears once its own section starts (the pattern knits
       each sleeve after the body).  The yoke is a wedge that visibly widens
       from the neckline to the underarms as the reveal grows past it. */
    var raglan = {topY: 64, sleeveTopY: 66, underarmY: 152, hemY: 318, sleeveLen: 252, minSliver: 12, curFlare: 0, timer: null};

    /* The yoke flares from the neckline to the underarms as the increase
       rounds are worked: flare F is 0 (a narrow neck tube) at the cast-on
       and 1 (full shoulder width) once the yoke is complete.  The torso
       clip, raglan seams, wedge and outline all follow the same flare, so
       the garment visibly widens round by round — the geometry responds to
       the actual simulation state, never to a fixed picture. */
    function raglanTorsoPath(F) {
      var T = raglan.topY, U = raglan.underarmY, H = raglan.hemY;
      var sx = (108 - 16 * F).toFixed(1);
      var ex = (212 + 16 * F).toFixed(1);
      return 'M108,' + T + ' C130,108 190,108 212,' + T +
        ' L' + ex + ',' + U + ' L' + ex + ',' + H +
        ' L' + sx + ',' + H + ' L' + sx + ',' + U + ' Z';
    }

    function raglanWedgePoints(F) {
      var T = raglan.topY, U = raglan.underarmY;
      var sx = (108 - 16 * F).toFixed(1);
      var ex = (212 + 16 * F).toFixed(1);
      return '108,' + T + ' 212,' + T + ' ' + ex + ',' + U + ' ' + sx + ',' + U;
    }

    /* Each sleeve is a tube that hangs from the yoke: its top edge sits at
       the shoulder next to the neck, its inner edge follows the raglan seam
       down to the underarm, and it hangs straight down to the cuff — so the
       sleeves read as attached to the yoke, not to the body's sides. */
    function raglanSvg() {
      var T = raglan.topY, U = raglan.underarmY, H = raglan.hemY;
      var torso = raglanTorsoPath(1);
      var wedge = '108,' + T + ' 212,' + T + ' 228,' + U + ' 92,' + U;
      var sleeveL = 'M74,76 L108,66 L92,' + U + ' L92,' + (H - 12) +
        ' Q92,' + H + ' 86,' + H + ' L68,' + H + ' Q62,' + H + ' 62,' + (H - 12) +
        ' L62,84 Z';
      var sleeveR = 'M246,76 L212,66 L228,' + U + ' L228,' + (H - 12) +
        ' Q228,' + H + ' 234,' + H + ' L252,' + H + ' Q258,' + H + ' 258,' + (H - 12) +
        ' L258,84 Z';
      return '' +
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 340" role="img" aria-label="Raglan sweater being constructed top-down">' +
        '<defs>' +
          '<linearGradient id="raglanGrad" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0" stop-color="#c4a8d8"/>' +
            '<stop offset="0.5" stop-color="#e8dbf1"/>' +
            '<stop offset="1" stop-color="#c4a8d8"/>' +
          '</linearGradient>' +
          '<linearGradient id="raglanShade" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0" stop-color="rgba(43,35,51,0.20)"/>' +
            '<stop offset="0.28" stop-color="rgba(43,35,51,0)"/>' +
            '<stop offset="0.72" stop-color="rgba(43,35,51,0)"/>' +
            '<stop offset="1" stop-color="rgba(43,35,51,0.20)"/>' +
          '</linearGradient>' +
          '<pattern id="raglanKnit" width="12" height="8" patternUnits="userSpaceOnUse">' +
            '<path d="M3,7.2 L6,1.8 L9,7.2" fill="none" stroke="rgba(90,42,117,0.16)" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>' +
          '</pattern>' +
          '<pattern id="raglanRib" width="7" height="7" patternUnits="userSpaceOnUse">' +
            '<path d="M1.8,0 L1.8,7 M5.2,0 L5.2,7" stroke="rgba(90,42,117,0.14)" stroke-width="1"/>' +
          '</pattern>' +
          '<pattern id="raglanGarter" width="10" height="6" patternUnits="userSpaceOnUse">' +
            '<path d="M2,5 Q5,2 8,5" fill="none" stroke="rgba(90,42,117,0.18)" stroke-width="1.2" stroke-linecap="round"/>' +
          '</pattern>' +
          '<clipPath id="raglanTorsoClip"><path id="raglanTorsoPath" d="' + torso + '"/></clipPath>' +
          '<clipPath id="raglanSLClip"><path d="' + sleeveL + '"/></clipPath>' +
          '<clipPath id="raglanSRClip"><path d="' + sleeveR + '"/></clipPath>' +
          '<clipPath id="raglanRevealTorso"><rect id="rtTorso" x="0" y="' + T + '" width="320" height="0"/></clipPath>' +
          '<clipPath id="raglanRevealSL"><rect id="rtSleeveL" x="0" y="' + raglan.sleeveTopY + '" width="320" height="0"/></clipPath>' +
          '<clipPath id="raglanRevealSR"><rect id="rtSleeveR" x="0" y="' + raglan.sleeveTopY + '" width="320" height="0"/></clipPath>' +
          '<filter id="raglanShadow" x="-25%" y="-25%" width="150%" height="150%">' +
            '<feDropShadow dx="0" dy="6" stdDeviation="5" flood-color="#2b2333" flood-opacity="0.28"/>' +
          '</filter>' +
        '</defs>' +
        '<ellipse cx="160" cy="327" rx="118" ry="8" fill="rgba(43,35,51,0.10)"/>' +
        '<g filter="url(#raglanShadow)">' +
          '<g clip-path="url(#raglanTorsoClip)">' +
            '<g clip-path="url(#raglanRevealTorso)">' +
              '<rect x="0" y="0" width="320" height="340" fill="url(#raglanGrad)"/>' +
              '<rect x="0" y="0" width="320" height="340" fill="url(#raglanKnit)"/>' +
              '<polygon id="raglanWedge" points="' + wedge + '" fill="rgba(123,63,160,0.12)"/>' +
              '<path id="raglanSeamL" d="M108,' + T + ' L92,' + U + '" stroke="rgba(90,42,117,0.4)" stroke-width="2.5" stroke-linecap="round"/>' +
              '<path id="raglanSeamR" d="M212,' + T + ' L228,' + U + '" stroke="rgba(90,42,117,0.4)" stroke-width="2.5" stroke-linecap="round"/>' +
              '<g id="raglan-inc-dots"></g>' +
              '<!-- Waste yarn: dashed sleeve outlines visible during body/hem -->' +
              '<g id="raglan-waste-yarn" style="display:none">' +
                '<path d="M82,76 L108,66 L92,152 L82,152 Z" fill="none" stroke="#a9b0bd" stroke-width="1.5" stroke-dasharray="4,3" opacity="0.7"/>' +
                '<path d="M238,76 L212,66 L228,152 L238,152 Z" fill="none" stroke="#a9b0bd" stroke-width="1.5" stroke-dasharray="4,3" opacity="0.7"/>' +
                '<text x="82" y="162" text-anchor="middle" font-size="7" fill="#8a82a0">on waste yarn</text>' +
                '<text x="238" y="162" text-anchor="middle" font-size="7" fill="#8a82a0">on waste yarn</text>' +
              '</g>' +
              '<!-- Underarm pickup indicator: visible when a sleeve section starts -->' +
              '<g id="raglan-pickup-indicator" style="display:none">' +
                '<circle cx="92" cy="155" r="4" fill="#e74c3c" stroke="white" stroke-width="1.5"/>' +
                '<text x="92" y="168" text-anchor="middle" font-size="7" fill="#a33e5c" font-weight="600">pick up</text>' +
                '<circle cx="228" cy="155" r="4" fill="#e74c3c" stroke="white" stroke-width="1.5"/>' +
                '<text x="228" y="168" text-anchor="middle" font-size="7" fill="#a33e5c" font-weight="600">pick up</text>' +
              '</g>' +
              '<g id="raglan-hem"></g>' +
              '<rect x="0" y="0" width="320" height="340" fill="url(#raglanShade)"/>' +
            '</g>' +
          '</g>' +
          '<g clip-path="url(#raglanSLClip)">' +
            '<g clip-path="url(#raglanRevealSL)">' +
              '<rect x="0" y="0" width="320" height="340" fill="url(#raglanGrad)"/>' +
              '<rect x="0" y="0" width="320" height="340" fill="url(#raglanKnit)"/>' +
              '<rect x="75" y="0" width="12" height="340" fill="url(#raglanGarter)"/>' +
              '<g id="raglan-cuff-l"></g>' +
              '<rect x="0" y="0" width="320" height="340" fill="url(#raglanShade)"/>' +
            '</g>' +
          '</g>' +
          '<g clip-path="url(#raglanSRClip)">' +
            '<g clip-path="url(#raglanRevealSR)">' +
              '<rect x="0" y="0" width="320" height="340" fill="url(#raglanGrad)"/>' +
              '<rect x="0" y="0" width="320" height="340" fill="url(#raglanKnit)"/>' +
              '<rect x="233" y="0" width="12" height="340" fill="url(#raglanGarter)"/>' +
              '<g id="raglan-cuff-r"></g>' +
              '<rect x="0" y="0" width="320" height="340" fill="url(#raglanShade)"/>' +
            '</g>' +
          '</g>' +
        '</g>' +
        '<g clip-path="url(#raglanTorsoClip)"><g clip-path="url(#raglanRevealTorso)">' +
          '<path id="raglanOutline" d="' + torso + '" fill="none" stroke="rgba(90,42,117,0.32)" stroke-width="2" stroke-linejoin="round"/>' +
          '<path d="M108,' + T + ' C130,108 190,108 212,' + T + '" fill="none" stroke="rgba(123,63,160,0.55)" stroke-width="6" stroke-linecap="round"/>' +
        '</g></g>' +
        '<g clip-path="url(#raglanSLClip)"><g clip-path="url(#raglanRevealSL)">' +
          '<path d="' + sleeveL + '" fill="none" stroke="rgba(90,42,117,0.32)" stroke-width="2" stroke-linejoin="round"/>' +
        '</g></g>' +
        '<g clip-path="url(#raglanSRClip)"><g clip-path="url(#raglanRevealSR)">' +
          '<path d="' + sleeveR + '" fill="none" stroke="rgba(90,42,117,0.32)" stroke-width="2" stroke-linejoin="round"/>' +
        '</g></g>' +
      '</svg>';
    }

    function buildRaglan() {
      if (!steps || !steps.length) throw new Error('no simulation steps');
      $('garment-view').innerHTML = raglanSvg();
      var H = raglan.hemY;
      var hem =
        '<rect x="92" y="' + (H - 12) + '" width="136" height="12" fill="rgba(123,63,160,0.10)"/>' +
        '<rect x="92" y="' + (H - 12) + '" width="136" height="12" fill="url(#raglanRib)"/>';
      var cuffL =
        '<rect x="62" y="' + (H - 12) + '" width="30" height="12" fill="rgba(123,63,160,0.10)"/>' +
        '<rect x="62" y="' + (H - 12) + '" width="30" height="12" fill="url(#raglanRib)"/>';
      var cuffR =
        '<rect x="228" y="' + (H - 12) + '" width="30" height="12" fill="rgba(123,63,160,0.10)"/>' +
        '<rect x="228" y="' + (H - 12) + '" width="30" height="12" fill="url(#raglanRib)"/>';
      $('garment-view').querySelector('#raglan-hem').innerHTML = hem;
      $('garment-view').querySelector('#raglan-cuff-l').innerHTML = cuffL;
      $('garment-view').querySelector('#raglan-cuff-r').innerHTML = cuffR;
      return true;
    }

    function secById(id) {
      for (var k = 0; k < metaSections.length; k++) {
        if (metaSections[k].id === id) return metaSections[k];
      }
      return null;
    }

    function raglanFlareFor(i) {
      var yoke = secById('yoke') || metaSections[1];
      if (!yoke || !metaSections.length) return 1;
      if (i < yoke.start) return 0;
      if (i >= yoke.end) return 1;
      return (i - yoke.start + 1) / (yoke.end - yoke.start);
    }

    function raglanRevealFor(i) {
      var body = secById('body') || metaSections[2];
      var bodyEnd = body ? body.end : (steps.length - 1);
      var s1 = secById('left_sleeve') || metaSections[3];
      var s2 = secById('right_sleeve') || metaSections[4];
      var torsoFull = raglan.hemY - raglan.topY;
      var torso = 0, sl = 0, sr = 0;
      if (i < bodyEnd) {
        var ft = (i + 1) / bodyEnd;
        torso = raglan.minSliver + ft * (torsoFull - raglan.minSliver);
      } else {
        torso = torsoFull;   /* body complete: the torso is fully revealed */
      }
      if (s1 && i >= s1.start) {
        var f1 = (i - s1.start + 1) / (s1.end - s1.start);
        sl = raglan.minSliver + Math.min(1, f1) * (raglan.sleeveLen - raglan.minSliver);
      }
      if (s2 && i >= s2.start) {
        var f2 = (i - s2.start + 1) / (s2.end - s2.start);
        sr = raglan.minSliver + Math.min(1, f2) * (raglan.sleeveLen - raglan.minSliver);
      }
      return {torso: torso, sl: sl, sr: sr, flare: raglanFlareFor(i)};
    }

    /* One dot per completed increase round sits on each raglan seam, and the
       seam itself splays outward as the flare grows — the reason the yoke
       widens is drawn, not just narrated. */
    function applyRaglanShape(F) {
      F = Math.max(0, Math.min(1, F));
      var T = raglan.topY, U = raglan.underarmY;
      var d = raglanTorsoPath(F);
      var el = $('raglanTorsoPath'); if (el) el.setAttribute('d', d);
      var out = $('raglanOutline'); if (out) out.setAttribute('d', d);
      var wd = $('raglanWedge'); if (wd) wd.setAttribute('points', raglanWedgePoints(F));
      var sx = (108 - 16 * F).toFixed(1);
      var ex = (212 + 16 * F).toFixed(1);
      var sl = $('raglanSeamL'), sr = $('raglanSeamR');
      if (sl) sl.setAttribute('d', 'M108,' + T + ' L' + sx + ',' + U);
      if (sr) sr.setAttribute('d', 'M212,' + T + ' L' + ex + ',' + U);
      var dots = $('raglan-inc-dots');
      if (dots && metaSections.length) {
        var yoke = secById('yoke') || metaSections[1];
        var done = 0, totalInc = 0;
        for (var i = yoke.start; i < yoke.end && i < steps.length; i++) {
          if (steps[i].increases > 0) {
            totalInc++;
            if (i < cur) done++;
          }
        }
        var html = '';
        for (var k = 0; k < done; k++) {
          var f = (k + 1) / Math.max(totalInc, 1);
          var y = T + (U - T) * f;
          html += '<circle cx="' + (108 + (Number.parseFloat(sx) - 108) * f).toFixed(1) +
                  '" cy="' + y.toFixed(1) + '" r="1.9" fill="rgba(90,42,117,0.55)"/>';
          html += '<circle cx="' + (212 + (Number.parseFloat(ex) - 212) * f).toFixed(1) +
                  '" cy="' + y.toFixed(1) + '" r="1.9" fill="rgba(90,42,117,0.55)"/>';
        }
        dots.innerHTML = html;
      }
    }

    function setRaglanReveal(r, animate) {
      var t = $('rtTorso'), l = $('rtSleeveL'), rr = $('rtSleeveR');
      if (!t || !l || !rr) return;
      var cT = Number.parseFloat(t.getAttribute('height')) || 0;
      var cL = Number.parseFloat(l.getAttribute('height')) || 0;
      var cR = Number.parseFloat(rr.getAttribute('height')) || 0;
      var cF = raglan.curFlare != null ? raglan.curFlare : 0;
      if (animRaf) { cancelAnimationFrame(animRaf); animRaf = null; }
      if (raglan.timer) { clearTimeout(raglan.timer); raglan.timer = null; }
      function apply(hT, hL, hR, F) {
        t.setAttribute('y', String(raglan.topY)); t.setAttribute('height', String(hT));
        l.setAttribute('y', String(raglan.sleeveTopY)); l.setAttribute('height', String(hL));
        rr.setAttribute('y', String(raglan.sleeveTopY)); rr.setAttribute('height', String(hR));
        applyRaglanShape(F);
        raglan.curFlare = F;
      }
      if (!animate || (Math.abs(cT - r.torso) < 0.5 && Math.abs(cL - r.sl) < 0.5 &&
          Math.abs(cR - r.sr) < 0.5 && Math.abs(cF - r.flare) < 0.02)) { apply(r.torso, r.sl, r.sr, r.flare); return; }
      var t0 = null;
      function frame(ts) {
        if (t0 === null) t0 = ts;
        var k = Math.min((ts - t0) / 240, 1);
        var e = 1 - Math.pow(1 - k, 3);
        apply(cT + (r.torso - cT) * e, cL + (r.sl - cL) * e, cR + (r.sr - cR) * e, cF + (r.flare - cF) * e);
        if (k < 1) animRaf = requestAnimationFrame(frame);
      }
      animRaf = requestAnimationFrame(frame);
      /* Safety net: requestAnimationFrame can be throttled in background
         tabs (or a preview webview), which would leave the reveal and the
         yoke flare stuck mid-animation.  Force the final state once the
         animation should have finished. */
      raglan.timer = setTimeout(function() {
        if (animRaf) { cancelAnimationFrame(animRaf); animRaf = null; }
        apply(r.torso, r.sl, r.sr, r.flare);
      }, 420);
    }

    function updateSectionInfo() {
      /* Show waste yarn outlines during body/hem sections (sleeves are on holders) */
      var wy = document.getElementById('raglan-waste-yarn');
      var pi = document.getElementById('raglan-pickup-indicator');
      if (wy && raglanMode) {
        var sec = step ? step.section : '';
        var inBodyPhase = (sec === 'body' || sec === 'hem');
        wy.style.display = inBodyPhase ? '' : 'none';
        /* Show pickup indicator when a sleeve section starts (first step of left/right sleeve) */
        if (pi) {
          var inSleeveStart = (sec === 'left_sleeve' || sec === 'right_sleeve') &&
                              step && step.sec_row <= 2 && step.kind === 'cast_on';
          pi.style.display = inSleeveStart ? '' : 'none';
        }
      }
      var ph = $('sim-phase-line');
      var sp = $('section-progress');
      if (!ph || !sp) return;
      var step = steps[cur];
      if ((raglanMode || hatMode) && step && step.section_label) {
        ph.style.display = '';
        var before = (step.before != null) ? step.before : (step.n - step.increases + step.decreases);
        var line1, line2;
        if (hatMode) {
          // Hat crown: explicit round + stitch-count transition for a real knitter
          // e.g. "Round 8: 80 → 72 stitches, 8 decreases."
          if (step.kind === 'cast_on') {
            line1 = 'Round ' + step.row + ': Cast on';
            line2 = 'Cast on ' + step.n + ' sts';
          } else if (step.kind === 'bind_off') {
            line1 = esc(step.section_label) + ' &mdash; Round ' + step.row;
            line2 = before + ' &rarr; 0 stitches (cinch closed)';
          } else if (step.decreases > 0) {
            line1 = esc(step.section_label) + ' &mdash; Round ' + step.row;
            line2 = 'Round ' + step.row + ': ' + before + ' &rarr; ' + step.n + ' stitches, ' + step.decreases + ' decreases.';
          } else {
            line1 = esc(step.section_label) + ' &mdash; Round ' + step.row;
            line2 = 'Round ' + step.row + ': ' + step.n + ' stitches (knit even)';
          }
        } else {
          line1 = esc(step.section_label) + ' &mdash; Round ' + step.sec_row + ' / ' + step.sec_rows;
          if (step.kind === 'cast_on') {
            line2 = 'Cast on ' + step.n + ' sts';
          } else if (step.kind === 'bind_off') {
            line2 = before + ' &rarr; 0 stitches (&minus;' + before + ')';
          } else if (step.increases > 0) {
            line2 = before + ' &rarr; ' + step.n + ' stitches (+' + step.increases + ')';
          } else if (step.decreases > 0) {
            line2 = before + ' &rarr; ' + step.n + ' stitches (&minus;' + step.decreases + ')';
          } else {
            line2 = step.n + ' stitches';
          }
        }
        ph.innerHTML = '<div>' + line1 + '</div><div>' + line2 + '</div>';
        var marks = '';
        for (var k = 0; k < metaSections.length; k++) {
          var sec = metaSections[k];
          var done = cur > sec.end - 1;
          var active = !done && cur >= sec.start;
          var mark = done ? '&#10003;' : (active ? '&#9679;' : '&#9675;');
          var label = esc(sec.label);
          if (active && step.section === sec.id) {
            label += ' ' + step.sec_row + '/' + step.sec_rows;
          }
          marks += '<span class="sec-mark ' + (done ? 'sec-done' : active ? 'sec-active' : '') + '">' +
                   mark + ' ' + label + '</span>';
        }
        sp.innerHTML = marks;
        sp.style.display = '';
        /* Show finishing badge when all sections are complete */
        if (cur >= steps.length - 1 && raglanMode) {
          ph.innerHTML += '<div style="margin-top:0.3rem;font-size:0.82rem;color:#2e7d32">&#10003; All done! Weave in ends, sew the underarm holes, and block.</div>';
        }
      } else {
        ph.style.display = 'none';
        sp.style.display = 'none';
      }
    }

    /* ── Hat crown (bottom-up dome, section-aware) ────────── */
    /* A hat plan from the Hat Crown Planner renders as a simple crown
       profile: the silhouette narrows from the cast-on brim to the cinched
       top exactly as the executed rounds step the count down, revealed from
       the brim up.  Each completed decrease round leaves a dot on the
       silhouette edge, and the section progress shows the schedule's
       phases (Curve in / Steady / Round over). */
    var hat = {topY: 22, brimY: 176, minSliver: 12, points: [], timer: null};

    function hatGeometry() {
      var pts = [];
      var n = Math.max(steps.length - 1, 1);
      var maxC = 1;
      for (var i = 0; i < steps.length; i++) maxC = Math.max(maxC, steps[i].n || 0);
      for (var i = 0; i < steps.length; i++) {
        var c = steps[i].n || 0;
        var f = i / n;
        pts.push({w: 104 * c / maxC, y: hat.brimY - f * (hat.brimY - hat.topY), c: c});
      }
      return pts;
    }

    function hatSilhouette(pts) {
      var right = '', left = '';
      for (var i = 0; i < pts.length; i++) {
        right += ' L ' + (160 + pts[i].w).toFixed(1) + ',' + pts[i].y.toFixed(1);
      }
      for (var i = pts.length - 1; i >= 0; i--) {
        left += ' L ' + (160 - pts[i].w).toFixed(1) + ',' + pts[i].y.toFixed(1);
      }
      return 'M' + (160 - pts[0].w).toFixed(1) + ',' + pts[0].y.toFixed(1) + right + left + ' Z';
    }

    function hatSvg() {
      var sil = hatSilhouette(hat.points);
      var cw = hat.points[0].w;
      return '' +
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240" role="img" aria-label="Hat crown being constructed — tapered dome with evenly spaced decreases">' +
        '<defs>' +
          '<linearGradient id="hatGrad" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="#e3d3f0"/>' +
            '<stop offset="1" stop-color="#c4a8d8"/>' +
          '</linearGradient>' +
          '<pattern id="hatKnit" width="11" height="8" patternUnits="userSpaceOnUse">' +
            '<path d="M2.6,7 L5.5,1.6 L8.4,7" fill="none" stroke="rgba(90,42,117,0.14)" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round"/>' +
          '</pattern>' +
          '<clipPath id="hatClip"><path id="hatSilPath" d="' + sil + '"/></clipPath>' +
          '<clipPath id="hatRevealClip"><rect id="hatRevealRect" x="0" y="' + hat.brimY + '" width="320" height="0"/></clipPath>' +
          '<filter id="hatShadow" x="-25%" y="-25%" width="150%" height="150%">' +
            '<feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#2b2333" flood-opacity="0.22"/>' +
          '</filter>' +
        '</defs>' +
        '<ellipse cx="160" cy="198" rx="112" ry="7" fill="rgba(43,35,51,0.10)"/>' +
        '<rect x="' + (160 - cw).toFixed(1) + '" y="' + hat.brimY + '" width="' + (2 * cw).toFixed(1) + '" height="34" fill="#f2eaf9" stroke="rgba(90,42,117,0.15)"/>' +
        '<text x="160" y="200" text-anchor="middle" font-size="9" fill="#8a82a0">hat body — knit to length, then work the crown</text>' +
        '<g filter="url(#hatShadow)">' +
          '<g clip-path="url(#hatClip)">' +
            '<g clip-path="url(#hatRevealClip)">' +
              '<rect x="0" y="0" width="320" height="240" fill="url(#hatGrad)"/>' +
              '<rect x="0" y="0" width="320" height="240" fill="url(#hatKnit)"/>' +
              '<g id="hat-round-lines"></g>' +
              '<g id="hat-dots"></g>' +
              '<g id="hat-stitch-rows"></g>' +
            '</g>' +
          '</g>' +
        '</g>' +
        '<g clip-path="url(#hatClip)"><g clip-path="url(#hatRevealClip)">' +
          '<path d="' + sil + '" fill="none" stroke="rgba(90,42,117,0.35)" stroke-width="1.8" stroke-linejoin="round"/>' +
          '<line x1="' + (160 - cw).toFixed(1) + '" y1="' + hat.brimY + '" x2="' + (160 + cw).toFixed(1) + '" y2="' + hat.brimY + '" stroke="#7b3fa0" stroke-width="2.5" stroke-linecap="round"/>' +
        '</g></g>' +
        '<g id="hat-current-row"></g>' +
      '</svg>';
    }

    /* Draw the evenly spaced decrease points for a hat step.
       A decrease round removes `repeats` stitches, one k2tog per marker,
       so the points are exactly `repeats` evenly spaced ticks along the
       round line at that height. Knit-even rounds get no ticks. */
    function hatDecreaseTicks(step, y, halfW) {
      var dec = step.decreases || 0;
      if (!dec) return '';
      var html = '';
      for (var d = 0; d < dec; d++) {
        var frac = (d + 0.5) / dec;
        var x = 160 - halfW + frac * 2 * halfW;
        html += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="3.2" fill="#a33e5c" stroke="white" stroke-width="1"/>';
        html += '<text x="' + x.toFixed(1) + '" y="' + (y - 6).toFixed(1) + '" text-anchor="middle" font-size="6" fill="#a33e5c" font-weight="700">×</text>';
      }
      return html;
    }

    /* 2D stitch/loop strip for the current hat round:
       Shows the actual stitch-count change. Knit stitches are Vs, purl/knit-even
       keeps the count, decrease stitches are marked and the two consumed stitches
       collapse into one — the knitter can see stitches being removed at the
       evenly spaced markers. */
    function hatStitchRowForStep(step) {
      if (!step || !step.row_ops || !step.row_ops.length) return '';
      var ops = step.row_ops;
      var n = ops.length;
      // map to a 280px strip centered at 160,  y = 222
      var x0 = 20, x1 = 300;
      var w = (x1 - x0) / Math.max(n, 1);
      var y = 222;
      var html = '<text x="18" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="7" fill="#6b6572">sts</text>';
      for (var i = 0; i < ops.length; i++) {
        var code = ops[i];
        // k2tog consumes two stitches but is one decrease point — merge the pair
        if (code === 3 && i + 1 < ops.length && ops[i + 1] === 3) {
          var cx = x0 + (i + 1) * w; // center between the two consumed stitches
          html += '<path d="M' + (cx - 5) + ',' + y + ' L' + cx + ',' + (y + 7) + ' L' + (cx + 5) + ',' + y + '" fill="none" stroke="#a33e5c" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>';
          html += '<circle cx="' + cx.toFixed(1) + '" cy="' + (y + 2).toFixed(1) + '" r="2.2" fill="#a33e5c"/>';
          i++; // skip the paired stitch
          continue;
        }
        var cx = x0 + (i + 0.5) * w;
        if (code === 3) {
          // single decrease (fallback)
          html += '<path d="M' + (cx - 3) + ',' + y + ' L' + cx + ',' + (y + 7) + ' L' + (cx + 3) + ',' + y + '" fill="none" stroke="#a33e5c" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>';
          html += '<circle cx="' + cx.toFixed(1) + '" cy="' + (y + 2).toFixed(1) + '" r="2" fill="#a33e5c"/>';
        } else if (code === 1) {
          html += '<path d="M' + (cx - 3) + ',' + (y + 2) + ' Q' + cx + ',' + (y + 7) + ' ' + (cx + 3) + ',' + (y + 2) + '" fill="none" stroke="#3f2459" stroke-width="1.4" stroke-linecap="round"/>';
        } else if (code === 4) {
          html += '<line x1="' + (cx - 2) + '" y1="' + y + '" x2="' + (cx + 2) + '" y2="' + y + '" stroke="#8a6bb0" stroke-width="1.6"/>';
        } else if (code === 0) {
          html += '<path d="M' + (cx - 3) + ',' + y + ' L' + cx + ',' + (y + 7) + ' L' + (cx + 3) + ',' + y + '" fill="none" stroke="#7c55b0" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>';
        } else {
          html += '<circle cx="' + cx.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="1.2" fill="#ccc"/>';
        }
      }
      // count label at right end
      var before = (step.before != null) ? step.before : step.n + step.decreases - step.increases;
      var label = step.decreases > 0 ? (before + ' → ' + step.n + '  (−' + step.decreases + ')') : (step.n + ' sts');
      html += '<text x="' + (x1 + 4).toFixed(1) + '" y="' + (y + 4).toFixed(1) + '" font-size="7" fill="#5a2a75">' + esc(label) + '</text>';
      return html;
    }

    function renderHatCurrentRow() {
      var host = document.getElementById('hat-current-row');
      if (!host || !steps[cur]) return;
      var step = steps[cur];
      // show stitches for the current round; cast_on shows the brim count
      if (step.kind === 'cast_on') {
        var n = step.n;
        var x0 = 20, x1 = 300;
        var w = (x1 - x0) / Math.max(n, 1);
        var y = 222;
        var html = '<text x="18" y="' + (y + 4).toFixed(1) + '" text-anchor="end" font-size="7" fill="#6b6572">sts</text>';
        for (var i = 0; i < n; i++) {
          var cx = x0 + (i + 0.5) * w;
          html += '<path d="M' + (cx - 3) + ',' + y + ' L' + cx + ',' + (y + 7) + ' L' + (cx + 3) + ',' + y + '" fill="none" stroke="#7c55b0" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>';
        }
        html += '<text x="' + (x1 + 4).toFixed(1) + '" y="' + (y + 4).toFixed(1) + '" font-size="7" fill="#5a2a75">' + n + ' sts (cast on)</text>';
        host.innerHTML = html;
        return;
      }
      host.innerHTML = hatStitchRowForStep(step);
    }

    function buildHat() {
      if (!steps || !steps.length) throw new Error('no simulation steps');
      hat.points = hatGeometry();
      $('garment-view').innerHTML = hatSvg();
      var lines = '', dots = '';
      for (var i = 1; i < hat.points.length; i++) {
        var p = hat.points[i];
        var step = steps[i];
        lines += '<line x1="' + (160 - p.w).toFixed(1) + '" y1="' + p.y.toFixed(1) +
                 '" x2="' + (160 + p.w).toFixed(1) + '" y2="' + p.y.toFixed(1) +
                 '" stroke="rgba(43,35,51,0.10)" stroke-width="1"/>';
        // evenly spaced decrease points for this round (not just edge dots)
        if (step && (step.decreases || 0) > 0) {
          dots += hatDecreaseTicks(step, p.y, p.w);
        }
        // stitch-level rows drawn faintly for every round, so knit-even rounds
        // are visibly plain (no red ticks) and keep the count/shape
        if (step && step.row_ops && step.row_ops.length) {
          // tiny stitch ticks along the line to hint at stitch density
          var ops = step.row_ops;
          var x0 = 160 - p.w, x1 = 160 + p.w;
          var gap = (x1 - x0) / Math.max(ops.length, 1);
          var tickHtml = '';
          for (var t = 0; t < ops.length; t++) {
            if (ops[t] === 3) continue; // decrease already drawn as red dot
            var tx = x0 + (t + 0.5) * gap;
            // faint knit tick
            tickHtml += '<circle cx="' + tx.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="0.7" fill="rgba(124,85,176,0.35)"/>';
          }
          dots += tickHtml;
        }
      }
      var rl = $('hat-round-lines'), hd = $('hat-dots');
      if (rl) rl.innerHTML = lines;
      if (hd) hd.innerHTML = dots;
      renderHatCurrentRow();
      return true;
    }

    function hatRevealFor(i) {
      var totalH = hat.brimY - hat.topY;
      var f = i / Math.max(steps.length - 1, 1);
      return hat.minSliver + f * (totalH - hat.minSliver);
    }

    function setHatReveal(r, animate) {
      var rect = $('hatRevealRect');
      if (!rect) return;
      var curH = Number.parseFloat(rect.getAttribute('height')) || 0;
      if (animRaf) { cancelAnimationFrame(animRaf); animRaf = null; }
      if (hat.timer) { clearTimeout(hat.timer); hat.timer = null; }
      function apply(v) {
        rect.setAttribute('y', String(hat.brimY - v));
        rect.setAttribute('height', String(v));
      }
      if (!animate || Math.abs(curH - r) < 0.5) { apply(r); return; }
      var t0 = null;
      function frame(ts) {
        if (t0 === null) t0 = ts;
        var k = Math.min((ts - t0) / 240, 1);
        var e = 1 - Math.pow(1 - k, 3);
        apply(curH + (r - curH) * e);
        if (k < 1) animRaf = requestAnimationFrame(frame);
      }
      animRaf = requestAnimationFrame(frame);
      hat.timer = setTimeout(function() {
        if (animRaf) { cancelAnimationFrame(animRaf); animRaf = null; }
        apply(r);
      }, 420);
    }

    function setSockReveal(len, animate) {
      var el = $('sockRevealPath');
      if (!el || !sock.totalLen) return;
      var dash = sock.totalLen - len;
      var cur = Number.parseFloat(el.getAttribute('stroke-dashoffset'));
      if (!Number.isFinite(cur)) cur = sock.totalLen;
      if (animRaf) { cancelAnimationFrame(animRaf); animRaf = null; }
      if (!animate || Math.abs(cur - dash) < 0.5) {
        el.setAttribute('stroke-dashoffset', String(dash));
        return;
      }
      var t0 = null;
      function frame(ts) {
        if (t0 === null) t0 = ts;
        var k = Math.min((ts - t0) / 240, 1);
        var e = 1 - Math.pow(1 - k, 3);
        el.setAttribute('stroke-dashoffset', String(cur + (dash - cur) * e));
        if (k < 1) animRaf = requestAnimationFrame(frame);
      }
      animRaf = requestAnimationFrame(frame);
    }

    function renderSummary(meta) {
      var box = $('sim-summary');
      var title = $('garment-title');
      if (!meta) {
        if (box) { box.style.display = 'none'; box.innerHTML = ''; }
        if (title) title.textContent = 'Garment';
        return;
      }
      if (meta.garment === 'raglan' && meta.plan && meta.plan.counts) {
        var c = meta.plan.counts;
        var rp = [
          c.neck != null ? 'Cast on ' + esc(c.neck) + ' sts' : null,
          c.calc_neck != null ? 'Neck ' + esc(c.calc_neck) + ' sts' : null,
          c.working != null ? 'Yoke ' + esc(c.working) + ' sts' : null,
          c.bust != null ? 'Bust ' + esc(c.bust) + ' sts' : null,
          c.arm != null ? 'Arm ' + esc(c.arm) + ' sts' : null,
          c.wrist != null ? 'Cuff ' + esc(c.wrist) + ' sts' : null
        ].filter(Boolean);
        if (box) {
          box.innerHTML = '<div class="sim-summary-row">' + rp.map(function(p) {
            return '<span class="sim-pill">' + p + '</span>';
          }).join('') + '</div>' +
            '<div class="sim-summary-hint">Pattern from the Raglan Sweater Planner &middot; top-down, in the round</div>';
          box.style.display = '';
        }
        if (title) title.textContent = 'Raglan sweater';
        return;
      }
      if (hatMode && meta && meta.plan && meta.plan.counts) {
        var hc = meta.plan.counts;
        if (box) {
          box.innerHTML = '<div class="sim-summary-row">' +
            '<span class="sim-pill">Cast on ' + esc(hc.cast_on) + ' sts</span>' +
            '<span class="sim-pill">' + esc(hc.repeats) + ' decrease repeats</span>' +
            '<span class="sim-pill">Finish ' + esc(hc.final) + ' sts</span></div>' +
            '<div class="sim-summary-hint">Pattern from the Hat Crown Planner &middot; tapered dome crown</div>';
          box.style.display = '';
        }
        if (title) title.textContent = 'Hat crown';
        return;
      }
      if (swatchMode && steps.length) {
        if (box) {
          box.innerHTML = '<div class="sim-summary-row">' +
            '<span class="sim-pill">Cast on ' + esc(steps[0].n) + ' sts</span>' +
            '<span class="sim-pill">' + (steps.length - 1) + ' rows</span></div>' +
            '<div class="sim-summary-hint">Swatch view &middot; knit and purl stitches drawn individually</div>';
          box.style.display = '';
        }
        if (title) title.textContent = 'Swatch';
        return;
      }
      if (meta.garment !== 'sock' || !meta.sock) {
        if (box) { box.style.display = 'none'; box.innerHTML = ''; }
        if (title) title.textContent = 'Sweater';
        return;
      }
      var s = meta.sock;
      var pills = [
        s.size ? 'Size: ' + esc(s.size) : null,
        'Cast on ' + esc(s.cast_on_stitches) + ' sts',
        s.ankle_stitches ? 'Ankle ' + esc(s.ankle_stitches) + ' sts' : null,
        s.total_rounds ? esc(s.total_rounds) + ' rounds' : null
      ].filter(Boolean);
      var hint = s.gauge ? '<div class="sim-summary-hint">Pattern from the Sock Calculator · gauge ' + esc(s.gauge) + '</div>' : '';
      if (box) {
        box.innerHTML = '<div class="sim-summary-row">' + pills.map(function(p) {
          return '<span class="sim-pill">' + p + '</span>';
        }).join('') + '</div>' + hint;
        box.style.display = '';
      }
      if (title) title.textContent = 'Sock';
    }

    function buildGarment() {
      if (sockMode) { buildSock(); }
      else if (raglanMode) { buildRaglan(); }
      else if (hatMode) { buildHat(); }
      else if (swatchMode) { buildSwatch(); }
      else { buildSweater(); }
      renderSummary(readMeta());
    }

    /* ── Player ─────────────────────────────────────────────── */

    function updateView(animate) {
      if (!steps.length) return;
      var step = steps[cur];
      $('sim-step-num').textContent = cur + 1;
      $('sim-step-total').textContent = steps.length;
      if (sockMode) { setSockReveal(sockRevealFor(cur), animate !== false); }
      else if (raglanMode) { setRaglanReveal(raglanRevealFor(cur), animate !== false); }
      else if (hatMode) { setHatReveal(hatRevealFor(cur), animate !== false); if (typeof renderHatCurrentRow === 'function') renderHatCurrentRow(); }
      else if (swatchMode) { setSwatchReveal(swatchRevealFor(cur), animate !== false); }
      else { setReveal(revealFor(cur), animate !== false); }
      updateSectionInfo();
      // For hats, the op line doubles as the honest stitch-count transition
      // the knitter follows: "Round 8: 80 → 72 stitches, 8 decreases."
      if (hatMode && step) {
        var hBefore = (step.before != null) ? step.before : step.n;
        var hLabel;
        if (step.kind === 'cast_on') hLabel = 'Cast on ' + step.n + ' sts';
        else if (step.kind === 'bind_off') hLabel = hBefore + ' → 0 stitches';
        else if (step.decreases > 0) hLabel = 'Round ' + step.row + ': ' + hBefore + ' → ' + step.n + ' stitches, ' + step.decreases + ' decreases.';
        else hLabel = 'Round ' + step.row + ': ' + step.n + ' stitches (knit even)';
        $('sim-op-line').innerHTML =
          '<span class="now-label">Now knitting:</span>' + esc(step.op) +
          ' &mdash; ' + esc(hLabel);
      } else {
        $('sim-op-line').innerHTML =
          '<span class="now-label">Now knitting:</span>' + esc(step.op) +
          ' &mdash; ' + step.n + ' stitches on needle';
      }
      var logHtml = '';
      for (var i = 0; i < steps.length; i++) {
        var cls = i === cur ? ' class="step-active"' : '';
        logHtml += '<div' + cls + '><strong>' + (i + 1) + '.</strong> ' +
                   esc(steps[i].op) + ' &mdash; ' + steps[i].n + ' sts</div>';
      }
      $('step-log').innerHTML = logHtml;
    }

    function stepForward() {
      if (!steps.length || cur >= steps.length - 1) { stopPlay(); return; }
      cur++;
      updateView(true);
    }

    function stepBack() {
      if (cur > 0) { cur--; updateView(true); }
    }

    function startPlay() {
      if (!steps.length || cur >= steps.length - 1) { stopPlay(); return; }
      playing = true;
      $('sim-play').textContent = 'Pause';
      timer = setInterval(function() {
        if (cur >= steps.length - 1) { stopPlay(); return; }
        cur++;
        updateView(true);
      }, speedMs);
    }

    function stopPlay() {
      playing = false;
      $('sim-play').textContent = 'Play';
      if (timer) { clearInterval(timer); timer = null; }
    }

    function resetSim() {
      stopPlay();
      cur = 0;
      updateView(true);
    }

    /* ── Capture & build ────────────────────────────────────── */

    function normalizeSteps(raw) {
      if (!raw) return [];
      if (typeof raw === 'string') {
        try { raw = JSON.parse(raw); } catch (e) { return []; }
      }
      if (typeof raw.toJs === 'function') {
        try { raw = raw.toJs(); } catch (e) { raw = []; }
      }
      if (!Array.isArray(raw)) {
        try { raw = JSON.parse(JSON.stringify(raw)); } catch (e) { raw = []; }
      }
      return Array.isArray(raw) ? raw : [];
    }

    function captureSteps() {
      var parsed = normalizeSteps(window.sim_steps_json || window.sim_steps);
      var sig = JSON.stringify(parsed);
      var rev = window.sim_revision || 0;
      if (sig === lastSig && rev === lastRevision) return false;
      lastSig = sig;
      lastRevision = rev;
      stopPlay();
      var meta = readMeta();
      sockMode = !!(meta && meta.garment === 'sock' && meta.sock);
      raglanMode = !!(meta && meta.garment === 'raglan' && meta.plan &&
                      meta.plan.sections && meta.plan.sections.length);
      hatMode = !!(meta && meta.garment === 'hat' && meta.plan &&
                   meta.plan.sections && meta.plan.sections.length);
      swatchMode = !sockMode && !raglanMode && !hatMode && isSwatchPattern(parsed, meta);
      metaSections = (raglanMode || hatMode) ? meta.plan.sections : [];
      metaCounts = (meta && meta.plan && meta.plan.counts) || null;
      topDown = !!(meta && meta.construction === 'top_down');

      if (!parsed.length) {
        /* simulation invalidated (bad instructions) — clear the stage */
        steps = [];
        cur = 0;
        sockMode = false;
        raglanMode = false;
        hatMode = false;
        swatchMode = false;
        metaSections = [];
        metaCounts = null;
        topDown = false;
        $('sim-section').style.display = 'none';
        $('garment-view').innerHTML =
          '<p style="color:#888;font-size:0.9rem;padding:2rem 0">Build the simulation to see the sweater.</p>';
        return true;
      }

      try {
        steps = parsed;
        cur = 0;
        buildGarment();
        updateView(false);
      } catch (e) {
        steps = [];
        console.error('Simulation render failed:', e);
        setStatus('error', 'Simulation render failed', String((e && e.message) || e));
        $('sim-section').style.display = 'none';
        return true;
      }

      $('sim-section').style.display = '';
      setStatus('ready', 'Simulation ready',
        'Step ' + (cur + 1) + ' of ' + steps.length + '. Use the controls to play.');
      var note = $('sock-plan-note');
      if (note) note.style.display = sockMode ? '' : 'none';
      var rnote = $('raglan-plan-note');
      if (rnote) rnote.style.display = (!sockMode && window.raglan_orientation) ? '' : 'none';
      var hnote = $('hat-plan-note');
      if (hnote) hnote.style.display = hatMode ? '' : 'none';
      return true;
    }

    $('sim-play').addEventListener('click', function() { playing ? stopPlay() : startPlay(); });
    $('sim-next').addEventListener('click', function() { stopPlay(); stepForward(); });
    $('sim-prev').addEventListener('click', function() { stopPlay(); stepBack(); });
    $('sim-reset').addEventListener('click', resetSim);
    $('sim-speed').addEventListener('change', function() {
      speedMs = speedMap[this.value] || 400;
      if (playing) { stopPlay(); startPlay(); }
    });

    var clearBtn = $('clear-sock-plan');
    if (clearBtn) clearBtn.addEventListener('click', function() {
      try { sessionStorage.removeItem('sock_sim_plan'); } catch (e) {}
      window.location.reload();
    });

    var clearRaglanBtn = $('clear-raglan-plan');
    if (clearRaglanBtn) clearRaglanBtn.addEventListener('click', function() {
      try { sessionStorage.removeItem('knit_sim_plan'); } catch (e) {}
      try { sessionStorage.removeItem('knit_sim_instructions'); } catch (e) {}
      window.raglan_orientation = false;
      window.location.reload();
    });

    var clearHatBtn = $('clear-hat-plan');
    if (clearHatBtn) clearHatBtn.addEventListener('click', function() {
      try { sessionStorage.removeItem('knit_sim_plan'); } catch (e) {}
      try { sessionStorage.removeItem('knit_sim_instructions'); } catch (e) {}
      window.raglan_orientation = false;
      window.location.reload();
    });

    var pollCount = 0;
    var poll = setInterval(function() {
      captureSteps();
      pollCount++;
      if (pollCount > 120) {
        clearInterval(poll);
      }
    }, 500);
  })();
