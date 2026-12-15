(function () {
  'use strict';

  /* ────────────────────────────────────────────────────────────
     CONFIG
  ──────────────────────────────────────────────────────────── */
  var USERNAME = 'Dhanush-Proj';

  /* MD3 tonal palette — level 0..4 */
  var PALETTE_LIGHT = ['#E6E0E9', '#CDB4FF', '#9B72EF', '#6750A4', '#3B1F7C'];
  var PALETTE_DARK  = ['#36343B', '#4F378B', '#7965AF', '#D0BCFF', '#F0EAFF'];

  var MONTHS_SHORT = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  var MONTHS_FULL  = ['January','February','March','April','May','June',
                      'July','August','September','October','November','December'];
  var DOW = ['S','M','T','W','T','F','S'];

  /* ────────────────────────────────────────────────────────────
     DOM
  ──────────────────────────────────────────────────────────── */
  var canvas      = document.getElementById('contribution-canvas');
  if (!canvas) return;
  var ctx         = canvas.getContext('2d');
  var tooltipEl   = document.getElementById('tooltip');
  var yearLabel   = document.getElementById('year-label');
  var yearPrev    = document.getElementById('year-prev');
  var yearNext    = document.getElementById('year-next');
  var yearSel     = document.getElementById('year-selector');
  var monthHeader = document.getElementById('month-header');
  var monthLabel  = document.getElementById('month-label');
  var monthBack   = document.getElementById('month-back');

  /* ────────────────────────────────────────────────────────────
     STATE
  ──────────────────────────────────────────────────────────── */
  var byDate         = {};   /* { 'YYYY-MM-DD': count } */
  var totalCount     = 0;
  var currentYear    = new Date().getFullYear();
  var currentView    = 'year';   /* 'year' | 'month' */
  var activeMonth    = null;     /* 'YYYY-MM' */
  var repoCache      = {};
  var yearHitmap     = [];       /* [{x,y,w,h,dateStr}] desktop year-view */
  var mosaicHitmap   = [];       /* [{x,y,w,h,monthKey}] mobile month-mosaic */
  var cellHitmap     = [];       /* [{x,y,w,h,dateStr}] month calendar */
  var monthHitboxes  = [];       /* [{x0,x1,y0,y1,monthKey}] desktop month labels */
  var hoveredDay     = null;
  var touchTip       = false;
  var isLoading      = false;
  var loadSeq        = 0;

  /* ────────────────────────────────────────────────────────────
     EVENTS
  ──────────────────────────────────────────────────────────── */
  yearPrev.addEventListener('click', function () { loadYear(currentYear - 1); });
  yearNext.addEventListener('click', function () { loadYear(currentYear + 1); });
  monthBack.addEventListener('click', showYearView);

  canvas.addEventListener('click',      onCanvasClick);
  canvas.addEventListener('mousemove',  onCanvasMove);
  canvas.addEventListener('mouseleave', function () { if (!touchTip) hideTooltip(); });
  canvas.addEventListener('touchstart', onCanvasTouch, { passive: true });

  document.addEventListener('touchstart', function (e) {
    if (touchTip && !canvas.contains(e.target) && tooltipEl && !tooltipEl.contains(e.target)) {
      hideTooltip();
    }
  }, { passive: true });

  /* Redraw whenever container resizes (orientation flip, resize) */
  if (window.ResizeObserver) {
    new ResizeObserver(debounce(function () { redraw(); }, 60))
      .observe(canvas.parentElement);
  } else {
    window.addEventListener('resize', debounce(function () { redraw(); }, 60));
  }

  /* Redraw when light/dark theme class changes on body */
  if (window.MutationObserver) {
    new MutationObserver(function () { redraw(); })
      .observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }

  loadYear(currentYear);

  /* ────────────────────────────────────────────────────────────
     DATA LOADING
  ──────────────────────────────────────────────────────────── */
  function loadYear(year) {
    currentYear = year;
    yearLabel.textContent = year;
    isLoading = true;
    var seq = ++loadSeq;
    renderLoading();

    fetch('https://github-contributions-api.jogruber.de/v4/' + USERNAME +
          '?y=' + year)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (seq !== loadSeq) return;
        isLoading = false;
        var n = parseData(data);
        byDate     = n.byDate;
        totalCount = n.total;

        currentView = 'year';
        yearSel.style.display     = '';
        monthHeader.style.display = 'none';

        if (!Object.keys(byDate).length) { renderEmpty(); return; }
        renderYear();
      })
      .catch(function () {
        if (seq !== loadSeq) return;
        isLoading = false;
        renderError();
      });
  }

  function parseData(data) {
    var bd = {}, total = 0;
    var prefix = currentYear + '-';
    if (data && Array.isArray(data.contributions)) {
      data.contributions.forEach(function (item) {
        if (!item || !item.date || item.date.slice(0, 5) !== prefix) return;
        var c = Number(item.count || item.contributionCount || 0);
        bd[item.date] = c;
        total += c;
      });
    }
    if (data && data.total && typeof data.total === 'object') {
      if (Object.prototype.hasOwnProperty.call(data.total, currentYear)) {
        total = Number(data.total[currentYear]) || 0;
      }
    } else if (data && data.totalContributions) {
      total = Number(data.totalContributions);
    }
    return { byDate: bd, total: total };
  }

  function fetchReposForMonth(monthKey) {
    var url = 'https://api.github.com/search/commits?q=author:' + USERNAME +
              '+author-date:' + monthKey + '&per_page=100&sort=author-date';
    fetch(url, { headers: { Accept: 'application/vnd.github.cloak-preview' } })
      .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
      .then(function (data) {
        var res = {};
        if (data.items) {
          data.items.forEach(function (item) {
            var ds   = (item.commit.author.date || item.commit.committer.date).slice(0, 10);
            var repo = item.repository.full_name;
            if (!res[ds]) res[ds] = {};
            res[ds][repo] = (res[ds][repo] || 0) + 1;
          });
        }
        repoCache[monthKey] = res;
        if (currentView === 'month' && activeMonth === monthKey && hoveredDay) {
          buildTooltip(hoveredDay);
        }
      })
      .catch(function () { repoCache[monthKey] = {}; });
  }

  /* ────────────────────────────────────────────────────────────
     VIEW SWITCHING
  ──────────────────────────────────────────────────────────── */
  function showYearView() {
    currentView = 'year';
    yearSel.style.display     = '';
    monthHeader.style.display = 'none';
    hideTooltip();
    renderYear();
  }

  function showMonthView(monthKey) {
    currentView = 'month';
    activeMonth = monthKey;
    yearSel.style.display     = 'none';
    monthHeader.style.display = '';
    var p = monthKey.split('-');
    monthLabel.textContent = MONTHS_FULL[parseInt(p[1], 10) - 1] + ' ' + p[0];
    if (!repoCache[monthKey]) fetchReposForMonth(monthKey);
    renderMonth(monthKey);
  }

  function redraw() {
    if (isLoading) return;
    if (currentView === 'year') {
      if (!Object.keys(byDate).length) return;
      renderYear();
    } else if (currentView === 'month') {
      renderMonth(activeMonth);
    }
  }

  /* ────────────────────────────────────────────────────────────
     RESPONSIVE HELPERS
  ──────────────────────────────────────────────────────────── */
  function cw() {
    /* Available logical CSS pixels for the canvas */
    return Math.max(240, canvas.parentElement.clientWidth || 320);
  }

  function isMobile() { return cw() < 560; }

  /* ────────────────────────────────────────────────────────────
     COLOR HELPERS
  ──────────────────────────────────────────────────────────── */
  function pal()     { return document.body.classList.contains('dark-mode') ? PALETTE_DARK  : PALETTE_LIGHT; }
  function bgCol()   { return document.body.classList.contains('dark-mode') ? '#211F26' : '#F3EDF7'; }
  function dimCol()  { return document.body.classList.contains('dark-mode') ? '#938F99' : '#79747E'; }
  function textCol() { return document.body.classList.contains('dark-mode') ? '#CAC4D0' : '#49454F'; }
  function cellTxt(level) {
    if (document.body.classList.contains('dark-mode'))
      return level >= 3 ? '#1C1B1F' : level === 0 ? '#938F99' : '#E6E1E5';
    return level >= 3 ? '#FFFFFF' : level === 0 ? '#79747E' : '#1C1B1F';
  }
  function level(count) {
    return count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4;
  }

  /* ────────────────────────────────────────────────────────────
     CANVAS HELPERS
  ──────────────────────────────────────────────────────────── */
  function setSize(w, h) {
    var dpr = window.devicePixelRatio || 1;
    canvas.width  = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width  = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function rr(x, y, w, h, r) {  /* rounded rect path */
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ════════════════════════════════════════════════════════════
     RENDER — YEAR VIEW  (desktop: full week heatmap)
  ════════════════════════════════════════════════════════════ */
  function renderYear() {
    if (isMobile()) { renderMobileMosaic(); return; }

    /* ── build week grid ─────────────────────────────────── */
    var startDate = new Date(currentYear, 0, 1);
    var endDate   = new Date(currentYear, 11, 31);
    var firstDow  = startDate.getDay();
    var msDay     = 86400000;
    var weeks = [], colOf = {};
    var d = new Date(startDate);
    while (d <= endDate) {
      var dow  = d.getDay();
      var doy  = Math.floor((d - startDate) / msDay);
      var wi   = Math.floor((doy + firstDow) / 7);
      var ds   = fmt(d);
      if (!weeks[wi]) weeks[wi] = [];
      weeks[wi][dow] = ds;
      colOf[ds] = wi;
      d.setDate(d.getDate() + 1);
    }
    var numWeeks = weeks.length;

    /* ── sizing ──────────────────────────────────────────── */
    var DOW_PAD = 22, RIGHT_PAD = 8;
    var avail   = cw() - DOW_PAD - RIGHT_PAD;
    var cell    = Math.max(10, Math.floor(avail / (numWeeks * 1.2)));
    var gap     = Math.max(2, Math.round(cell * 0.18));
    var pitch   = cell + gap;

    var TAG_TOP  = 4,  TAG_H = 18;
    var GRID_TOP = TAG_TOP + TAG_H + 4;
    var GRID_H   = 7 * pitch - gap;
    var LEG_PAD  = 8, LEG_H = 20;
    var W = DOW_PAD + numWeeks * pitch - gap + RIGHT_PAD;
    var H = GRID_TOP + GRID_H + LEG_PAD + LEG_H + 8;

    setSize(W, H);
    yearHitmap    = [];
    monthHitboxes = [];
    var p = pal();

    ctx.fillStyle = bgCol();
    ctx.fillRect(0, 0, W, H);

    /* month labels */
    ctx.font = 'bold 9px "Roboto Mono",monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillStyle = dimCol();
    for (var m = 0; m < 12; m++) {
      var fk = currentYear + '-' + p2(m + 1) + '-01';
      var ld = new Date(currentYear, m + 1, 0);
      var lk = currentYear + '-' + p2(ld.getMonth() + 1) + '-' + p2(ld.getDate());
      var fc = colOf[fk], lc = colOf[lk];
      if (fc === undefined || lc === undefined) continue;
      var lx = DOW_PAD + ((fc + lc) / 2) * pitch + cell / 2;
      ctx.fillText(MONTHS_SHORT[m], lx, TAG_TOP);
      monthHitboxes.push({ monthKey: currentYear + '-' + p2(m + 1),
        x0: DOW_PAD + fc * pitch, x1: DOW_PAD + (lc + 1) * pitch,
        y0: TAG_TOP, y1: GRID_TOP });
    }

    /* DOW labels — only M W F to save space */
    ctx.font = '8px "Roboto Mono",monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = dimCol();
    [1, 3, 5].forEach(function (r) {
      ctx.fillText(DOW[r], DOW_PAD / 2, GRID_TOP + r * pitch + cell / 2);
    });

    /* cells */
    var rad = Math.max(2, Math.round(cell * 0.2));
    for (var wc = 0; wc < numWeeks; wc++) {
      for (var row = 0; row < 7; row++) {
        var ds2 = weeks[wc] && weeks[wc][row];
        if (!ds2) continue;
        var lv = level(byDate[ds2] || 0);
        var px = DOW_PAD + wc * pitch;
        var py = GRID_TOP + row * pitch;
        ctx.fillStyle = p[lv];
        rr(px, py, cell, cell, rad); ctx.fill();
        yearHitmap.push({ x: px, y: py, w: cell, h: cell, dateStr: ds2 });
      }
    }

    /* legend */
    var ly = H - LEG_H - 2;
    var sw = 12, sg = 3, lf = 9;
    ctx.font = lf + 'px "Roboto Mono",monospace';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = dimCol();
    ctx.fillText('Less', DOW_PAD, ly + sw / 2);
    var sx = DOW_PAD + 32;
    for (var i = 0; i < 5; i++) {
      ctx.fillStyle = p[i];
      rr(sx + i * (sw + sg), ly, sw, sw, 2); ctx.fill();
    }
    ctx.fillStyle = dimCol();
    ctx.fillText('More', sx + 5 * (sw + sg) + 3, ly + sw / 2);
    ctx.textAlign = 'right'; ctx.fillStyle = textCol();
    ctx.font = 'bold ' + lf + 'px "Roboto Mono",monospace';
    ctx.fillText(totalCount + ' contributions', W - RIGHT_PAD, ly + sw / 2);
  }

  /* ════════════════════════════════════════════════════════════
     RENDER — MOBILE MOSAIC  (12 month tiles in a 3×4 grid)
     Each tile shows month name + a mini 5-week bar sparkline
  ════════════════════════════════════════════════════════════ */
  function renderMobileMosaic() {
    var W      = cw();
    var COLS   = 3, ROWS = 4;
    var HPAD   = 12, VPAD = 12, GAP = 10;
    var tileW  = Math.floor((W - HPAD * 2 - GAP * (COLS - 1)) / COLS);
    var tileH  = Math.round(tileW * 0.9);
    var H      = VPAD + ROWS * tileH + (ROWS - 1) * GAP + VPAD + 28; /* 28 = total label */

    setSize(W, H);
    mosaicHitmap = [];
    var p = pal();

    ctx.fillStyle = bgCol();
    ctx.fillRect(0, 0, W, H);

    /* total label at bottom */
    ctx.font = 'bold 11px "Roboto Mono",monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = textCol();
    ctx.fillText(totalCount + ' contributions in ' + currentYear, W / 2, H - 6);

    for (var mi = 0; mi < 12; mi++) {
      var col = mi % COLS;
      var row = Math.floor(mi / COLS);
      var tx  = HPAD + col * (tileW + GAP);
      var ty  = VPAD + row * (tileH + GAP);

      /* tile background */
      ctx.fillStyle = bgCol();
      rr(tx, ty, tileW, tileH, 8); ctx.fill();
      /* subtle border */
      ctx.strokeStyle = document.body.classList.contains('dark-mode') ? '#49454F' : '#CAC4D0';
      ctx.lineWidth = 1;
      rr(tx, ty, tileW, tileH, 8); ctx.stroke();

      /* month label */
      var labelH = Math.round(tileH * 0.28);
      ctx.font = 'bold ' + Math.max(9, Math.round(tileW * 0.18)) + 'px "Roboto",sans-serif';
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = textCol();
      ctx.fillText(MONTHS_SHORT[mi], tx + 8, ty + labelH / 2);

      /* month total badge */
      var monthKey = currentYear + '-' + p2(mi + 1);
      var monthTotal = 0;
      for (var ds in byDate) {
        if (ds.slice(0, 7) === monthKey) monthTotal += byDate[ds] || 0;
      }
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillStyle = monthTotal > 0 ? p[3] : dimCol();
      ctx.font = 'bold ' + Math.max(8, Math.round(tileW * 0.14)) + 'px "Roboto Mono",monospace';
      ctx.fillText(monthTotal, tx + tileW - 8, ty + labelH / 2);

      /* mini week sparkline */
      drawMiniSparkline(tx, ty + labelH, tileW, tileH - labelH, monthKey, p);

      mosaicHitmap.push({ x: tx, y: ty, w: tileW, h: tileH, monthKey: monthKey });
    }
  }

  /**
   * Draw a compact weekly heatmap strip inside a tile.
   * Shows up to 5 rows (weeks) × 7 columns (days).
   */
  function drawMiniSparkline(tx, ty, tw, th, monthKey, p) {
    var parts       = monthKey.split('-');
    var year        = parseInt(parts[0], 10);
    var month       = parseInt(parts[1], 10);
    var daysInMonth = new Date(year, month, 0).getDate();
    var firstDow    = new Date(year, month - 1, 1).getDay();

    var PAD  = 6;
    var rows = Math.ceil((daysInMonth + firstDow) / 7);
    var cell = Math.min(
      Math.floor((tw - PAD * 2) / 7),
      Math.floor((th - PAD * 2) / rows)
    );
    cell = Math.max(4, cell);
    var gap  = Math.max(1, Math.round(cell * 0.15));
    var step = cell + gap;
    var gridW = 7 * step - gap;
    var gridH = rows * step - gap;
    var ox   = tx + (tw - gridW) / 2;
    var oy   = ty + (th - gridH) / 2;
    var rad  = Math.max(1, Math.round(cell * 0.25));

    for (var dayNum = 1; dayNum <= daysInMonth; dayNum++) {
      var idx  = dayNum - 1 + firstDow;
      var col  = idx % 7;
      var row  = Math.floor(idx / 7);
      var ds   = year + '-' + p2(month) + '-' + p2(dayNum);
      var lv   = level(byDate[ds] || 0);
      var cx   = ox + col * step;
      var cy   = oy + row * step;
      ctx.fillStyle = p[lv];
      rr(cx, cy, cell, cell, rad); ctx.fill();
    }
  }

  /* ════════════════════════════════════════════════════════════
     RENDER — MONTH CALENDAR VIEW  (both desktop & mobile)
  ════════════════════════════════════════════════════════════ */
  function renderMonth(monthKey) {
    if (!monthKey) return;
    var parts       = monthKey.split('-');
    var year        = parseInt(parts[0], 10);
    var month       = parseInt(parts[1], 10);
    var daysInMonth = new Date(year, month, 0).getDate();
    var firstDOW    = new Date(year, month - 1, 1).getDay();
    var rows        = Math.ceil((daysInMonth + firstDOW) / 7);

    var dayData = {};
    for (var ds in byDate) {
      if (ds.slice(0, 7) === monthKey) dayData[ds] = byDate[ds];
    }

    /* sizing: fill container, cells at least 36px */
    var HPAD = 16;
    var avail = cw() - HPAD * 2;
    var CELL  = Math.max(36, Math.floor(avail / 7 * 0.9));
    var GAP   = Math.max(4, Math.round(CELL * 0.1));
    var STEP  = CELL + GAP;

    var gridW  = 7 * STEP - GAP;
    var W      = gridW + HPAD * 2;
    var padX   = HPAD;
    var HEAD_H = 32, DOW_H = 24;
    var H      = HEAD_H + DOW_H + rows * STEP + 16;

    setSize(W, H);
    cellHitmap = [];
    var p = pal();

    ctx.fillStyle = bgCol();
    ctx.fillRect(0, 0, W, H);

    /* heading */
    ctx.font = 'bold 14px "Roboto",sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = textCol();
    ctx.fillText(MONTHS_FULL[month - 1] + ' ' + year, W / 2, HEAD_H / 2);

    /* DOW headers */
    ctx.font = '11px "Roboto Mono",monospace';
    ctx.fillStyle = dimCol();
    for (var c = 0; c < 7; c++) {
      ctx.fillText(DOW[c], padX + c * STEP + CELL / 2, HEAD_H + DOW_H / 2);
    }

    /* day cells */
    var rad = Math.max(6, Math.round(CELL * 0.15));
    var dayNum = 1;
    for (var row = 0; row < rows; row++) {
      for (var col = 0; col < 7; col++) {
        if (row === 0 && col < firstDOW) continue;
        if (dayNum > daysInMonth) break;

        var dateStr = year + '-' + p2(month) + '-' + p2(dayNum);
        var cnt     = dayData[dateStr] || 0;
        var lv      = level(cnt);
        var cx      = padX + col * STEP;
        var cy      = HEAD_H + DOW_H + row * STEP;

        ctx.fillStyle = p[lv];
        rr(cx, cy, CELL, CELL, rad); ctx.fill();

        /* day number */
        var numSz = Math.max(10, Math.round(CELL * 0.27));
        ctx.font = numSz + 'px "Roboto Mono",monospace';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = cellTxt(lv);
        ctx.fillText(dayNum, cx + CELL / 2, cy + (cnt > 0 ? CELL * 0.38 : CELL / 2));

        /* contribution count sub-label */
        if (cnt > 0) {
          var subSz = Math.max(7, Math.round(CELL * 0.18));
          ctx.font = subSz + 'px "Roboto Mono",monospace';
          ctx.textBaseline = 'bottom';
          ctx.globalAlpha = 0.8;
          ctx.fillText(cnt, cx + CELL / 2, cy + CELL - 4);
          ctx.globalAlpha = 1;
        }

        cellHitmap.push({ x: cx, y: cy, w: CELL, h: CELL, dateStr: dateStr });
        dayNum++;
      }
    }
  }

  /* ════════════════════════════════════════════════════════════
     LOADING / EMPTY / ERROR STATES
  ════════════════════════════════════════════════════════════ */
  function renderLoading() {
    var W = cw(), H = 80;
    setSize(W, H);
    ctx.fillStyle = bgCol(); ctx.fillRect(0, 0, W, H);
    ctx.font = '12px "Roboto Mono",monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = dimCol();
    ctx.fillText('Loading…', W / 2, H / 2);
  }

  function renderEmpty() {
    var W = cw(), H = 80;
    setSize(W, H);
    ctx.fillStyle = bgCol(); ctx.fillRect(0, 0, W, H);
    ctx.font = '12px "Roboto Mono",monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = dimCol();
    ctx.fillText('No contributions found for ' + currentYear, W / 2, H / 2);
  }

  function renderError() {
    var W = cw(), H = 80;
    setSize(W, H);
    ctx.fillStyle = bgCol(); ctx.fillRect(0, 0, W, H);
    ctx.font = '12px "Roboto Mono",monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#B3261E';
    ctx.fillText('Failed to load data', W / 2, H / 2);
  }

  /* ════════════════════════════════════════════════════════════
     HIT-TESTING & INTERACTION
  ════════════════════════════════════════════════════════════ */
  function canvasPos(clientX, clientY) {
    var rect   = canvas.getBoundingClientRect();
    if (!rect.width) return null;
    var scaleX = (canvas.width  / (window.devicePixelRatio || 1)) / rect.width;
    var scaleY = (canvas.height / (window.devicePixelRatio || 1)) / rect.height;
    return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
  }

  function hitCell(pos, hitmap) {
    for (var i = 0; i < hitmap.length; i++) {
      var c = hitmap[i];
      if (pos.x >= c.x && pos.x < c.x + c.w && pos.y >= c.y && pos.y < c.y + c.h) return c;
    }
    return null;
  }

  function onCanvasClick(e) {
    var pos = canvasPos(e.clientX, e.clientY); if (!pos) return;

    if (currentView === 'year') {
      /* desktop: month label hitboxes */
      for (var i = 0; i < monthHitboxes.length; i++) {
        var hb = monthHitboxes[i];
        if (pos.x >= hb.x0 && pos.x <= hb.x1 && pos.y >= hb.y0 && pos.y <= hb.y1) {
          showMonthView(hb.monthKey); return;
        }
      }
      /* desktop: individual day cell → zoom to that month */
      var ch = hitCell(pos, yearHitmap);
      if (ch) { showMonthView(ch.dateStr.slice(0, 7)); return; }

      /* mobile: mosaic tile */
      var mh = hitCell(pos, mosaicHitmap);
      if (mh) { showMonthView(mh.monthKey); return; }
    }
  }

  function onCanvasMove(e) {
    if (touchTip) return;
    var pos = canvasPos(e.clientX, e.clientY); if (!pos) return;

    /* only show hover tooltip on desktop day cells */
    var hitmap = currentView === 'month' ? cellHitmap : yearHitmap;
    var ch = hitCell(pos, hitmap);
    if (ch && ch.dateStr) {
      hoveredDay = ch.dateStr;
      buildTooltip(ch.dateStr);
      placeTooltip(e.clientX, e.clientY);
      tooltipEl.style.display = 'block';
    } else {
      hideTooltip();
    }
  }

  function onCanvasTouch(e) {
    var t = e.touches[0]; if (!t) return;
    var pos = canvasPos(t.clientX, t.clientY); if (!pos) return;

    /* mobile mosaic: tap tile → month view */
    if (currentView === 'year') {
      var mh = hitCell(pos, mosaicHitmap);
      if (mh) { showMonthView(mh.monthKey); return; }
      /* desktop year grid (landscape tablet) */
      for (var i = 0; i < monthHitboxes.length; i++) {
        var hb = monthHitboxes[i];
        if (pos.x >= hb.x0 && pos.x <= hb.x1 && pos.y >= hb.y0 && pos.y <= hb.y1) {
          showMonthView(hb.monthKey); return;
        }
      }
      var yh = hitCell(pos, yearHitmap);
      if (yh) { showMonthView(yh.dateStr.slice(0, 7)); return; }
      return;
    }

    /* month view: tap day → tooltip (second tap same day: dismiss) */
    var ch = hitCell(pos, cellHitmap);
    if (ch) {
      if (touchTip && hoveredDay === ch.dateStr) { hideTooltip(); return; }
      hoveredDay = ch.dateStr;
      touchTip   = true;
      buildTooltip(ch.dateStr);
      placeTooltip(t.clientX, t.clientY);
      tooltipEl.style.display = 'block';
    } else {
      hideTooltip();
    }
  }

  /* ── Tooltip ─────────────────────────────────────────────── */
  function buildTooltip(dateStr) {
    var cnt   = byDate[dateStr] || 0;
    var pp    = dateStr.split('-');
    var label = MONTHS_FULL[parseInt(pp[1], 10) - 1] + ' ' + parseInt(pp[2], 10) + ', ' + pp[0];
    var html  = '<div class="tt-date">' + label + '</div>' +
                '<div class="tt-count">' + cnt + ' contribution' + (cnt !== 1 ? 's' : '') + '</div>';

    var mk   = dateStr.slice(0, 7);
    var reps = repoCache[mk];
    if (reps && reps[dateStr]) {
      var list = Object.keys(reps[dateStr]);
      html += '<div class="tt-divider"></div>';
      list.slice(0, 5).forEach(function (r) {
        var sn = r.replace(USERNAME + '/', '');
        html += '<div class="tt-repo">' + sn +
                '<span class="tt-repo-count">×' + reps[dateStr][r] + '</span></div>';
      });
      if (list.length > 5)
        html += '<div class="tt-more">+' + (list.length - 5) + ' more</div>';
    }
    tooltipEl.innerHTML = html;
  }

  function placeTooltip(cx, cy) {
    tooltipEl.style.visibility = 'hidden';
    tooltipEl.style.display    = 'block';
    var tw = tooltipEl.offsetWidth, th = tooltipEl.offsetHeight;
    tooltipEl.style.visibility = '';
    var tx = cx - tw / 2, ty = cy - th - 14;
    if (tx < 8) tx = 8;
    if (tx + tw > window.innerWidth - 8) tx = window.innerWidth - tw - 8;
    if (ty < 8) ty = cy + 18;
    tooltipEl.style.left = tx + 'px';
    tooltipEl.style.top  = ty + 'px';
  }

  function hideTooltip() {
    if (tooltipEl) tooltipEl.style.display = 'none';
    hoveredDay = null;
    touchTip   = false;
  }

  /* ────────────────────────────────────────────────────────────
     UTILITIES
  ──────────────────────────────────────────────────────────── */
  function p2(n) { return String(n).padStart(2, '0'); }
  function fmt(d) { return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
  function debounce(fn, ms) {
    var t;
    return function () { clearTimeout(t); t = setTimeout(fn, ms); };
  }

})();
