(function () {
  'use strict';

  var USERNAME = 'Dhanush-Projectile';
  var canvas = document.getElementById('contribution-canvas');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var tooltip = document.getElementById('tooltip');

  var MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  var DOW = ['S','M','T','W','T','F','S'];
  var COLORS = ['#ffffff', '#d4e8ff', '#80d0ff', '#2a9aff', '#0055cc'];
  var YEAR_CELL = 12, YEAR_GAP = 2;
  var CAL_CELL = 44, CAL_GAP = 8;

  var grid = [], totalCount = 0;
  var contributionByDate = {};
  var currentYear = new Date().getFullYear();
  var currentView = 'year';
  var monthKeys = [];
  var cellHitmap = [];
  var yearHitmap = [];
  var monthHitboxes = [];
  var hoveredDay = null;
  var repoCache = {};
  var activeMonthKey = null;
  var yearCanvasW = 300, yearCanvasH = 160;

  var yearLabel = document.getElementById('year-label');
  var yearPrev = document.getElementById('year-prev');
  var yearNext = document.getElementById('year-next');
  var yearSelector = document.getElementById('year-selector');
  var monthHeader = document.getElementById('month-header');
  var monthLabel = document.getElementById('month-label');
  var monthBack = document.getElementById('month-back');

  yearPrev.addEventListener('click', function () { loadYear(currentYear - 1); });
  yearNext.addEventListener('click', function () { loadYear(currentYear + 1); });
  monthBack.addEventListener('click', function () { showYearView(); });
  canvas.addEventListener('click', onCanvasClick);
  canvas.addEventListener('mousemove', onCanvasMove);
  canvas.addEventListener('mouseleave', function () { hideTooltip(); });

  loadYear(currentYear);

  function normalizeContributionData(data) {
    var byDate = {};
    var total = 0;

    if (data && Array.isArray(data.contributions)) {
      for (var i = 0; i < data.contributions.length; i++) {
        var item = data.contributions[i];
        if (!item || !item.date) continue;
        var count = Number(item.count || item.contributionCount || 0);
        byDate[item.date] = count;
        total += count;
      }
    }

    if (data && data.total && typeof data.total === 'object') {
      total = Number(data.total[currentYear] || total || 0);
    } else if (data && data.totalContributions) {
      total = Number(data.totalContributions || 0);
    }

    if (!total && data && data.total && typeof data.total === 'object') {
      for (var yearKey in data.total) {
        total += Number(data.total[yearKey] || 0);
      }
    }

    return { byDate: byDate, total: total };
  }

  function loadYear(year) {
    currentYear = year;
    var from = year + '-01-01';
    var to = year + '-12-31';

    fetch('https://github-contributions-api.jogruber.de/v4/' + USERNAME + '?from=' + from + '&to=' + to)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var normalized = normalizeContributionData(data);
        contributionByDate = normalized.byDate;
        totalCount = normalized.total;
        grid = data.contributions || [];
        yearLabel.textContent = year;
        if (!Object.keys(contributionByDate).length || !totalCount) { renderEmpty(); return; }
        currentView = 'year';
        yearSelector.style.display = '';
        monthHeader.style.display = 'none';
        renderYear();
      })
      .catch(function () { renderError(); });
  }

  function showYearView() {
    currentView = 'year';
    yearSelector.style.display = '';
    monthHeader.style.display = 'none';
    hideTooltip();
    renderYear();
  }

  function showMonthView(monthKey) {
    currentView = 'month';
    activeMonthKey = monthKey;
    yearSelector.style.display = 'none';
    monthHeader.style.display = '';

    var parts = monthKey.split('-');
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    monthLabel.textContent = MONTHS[m - 1] + ' ' + y;

    if (!repoCache[monthKey]) {
      fetchReposForMonth(monthKey);
    }

    renderMonth(monthKey);
  }

  function fetchReposForMonth(monthKey) {
    var searchUrl = 'https://api.github.com/search/commits?q=author:' + USERNAME + '+author-date:' + monthKey + '&per_page=100&sort=author-date';

    fetch(searchUrl, { headers: { 'Accept': 'application/vnd.github.cloak-preview' } })
      .then(function (r) {
        if (!r.ok) throw new Error('API error');
        return r.json();
      })
      .then(function (data) {
        var byDate = {};
        if (data.items) {
          for (var i = 0; i < data.items.length; i++) {
            var item = data.items[i];
            var dateStr = (item.commit.author.date || item.commit.committer.date).slice(0, 10);
            var repoName = item.repository.full_name;
            if (!byDate[dateStr]) byDate[dateStr] = {};
            byDate[dateStr][repoName] = (byDate[dateStr][repoName] || 0) + 1;
          }
        }
        repoCache[monthKey] = byDate;
        if (currentView === 'month' && activeMonthKey === monthKey && hoveredDay) {
          updateTooltipContent(hoveredDay);
        }
      })
      .catch(function () { repoCache[monthKey] = {}; });
  }

  function onCanvasClick(e) {
    var pos = getCanvasPos(e);
    if (!pos) return;
    var mx = pos.x, my = pos.y;

    if (currentView === 'year') {
      for (var i = 0; i < monthHitboxes.length; i++) {
        var hb = monthHitboxes[i];
        if (mx >= hb.x0 && mx <= hb.x1 && my >= hb.y0 && my <= hb.y1) {
          showMonthView(hb.monthKey);
          return;
        }
      }
      for (var j = 0; j < yearHitmap.length; j++) {
        var c = yearHitmap[j];
        if (mx >= c.x && mx <= c.x + YEAR_CELL && my >= c.y && my <= c.y + YEAR_CELL) {
          showMonthView(c.dateStr.slice(0, 7));
          return;
        }
      }
    }
  }

  function onCanvasMove(e) {
    var pos = getCanvasPos(e);
    if (!pos) return;

    var hitmap = currentView === 'month' ? cellHitmap : yearHitmap;
    var size = currentView === 'month' ? CAL_CELL : YEAR_CELL;

    for (var i = 0; i < hitmap.length; i++) {
      var cell = hitmap[i];
      if (pos.x >= cell.x && pos.x <= cell.x + size &&
          pos.y >= cell.y && pos.y <= cell.y + size) {
        hoveredDay = cell.dateStr;
        updateTooltipContent(cell.dateStr);
        showTooltipAt(e.clientX, e.clientY);
        return;
      }
    }
    hideTooltip();
    hoveredDay = null;
  }

  function getCanvasPos(e) {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height)
    };
  }

  function updateTooltipContent(dateStr) {
    var count = contributionByDate[dateStr] || 0;

    var parts = dateStr.split('-');
    var displayDate = MONTHS[parseInt(parts[1], 10) - 1] + ' ' + parseInt(parts[2], 10) + ', ' + parts[0];
    var html = '<div>' + displayDate + '</div>';
    html += '<div>' + count + ' contribution' + (count !== 1 ? 's' : '') + '</div>';

    var monthKey = dateStr.slice(0, 7);
    var repos = repoCache[monthKey];
    if (repos && repos[dateStr]) {
      html += '<div style="border-top:1px solid #8080b0;margin:4px 0 2px 0"></div>';
      var repoList = Object.keys(repos[dateStr]);
      for (var i = 0; i < repoList.length && i < 5; i++) {
        var shortName = repoList[i].replace(USERNAME + '/', '');
        html += '<div>' + shortName + ' <span style="color:#8080b0">x' + repos[dateStr][repoList[i]] + '</span></div>';
      }
      if (repoList.length > 5) {
        html += '<div style="color:#8080b0">+' + (repoList.length - 5) + ' more</div>';
      }
    }

    tooltip.innerHTML = html;
  }

  function showTooltipAt(cx, cy) {
    tooltip.style.display = 'block';
    var tw = tooltip.offsetWidth;
    var th = tooltip.offsetHeight;
    var tx = cx - tw / 2;
    var ty = cy - th - 5;
    if (tx < 4) tx = 4;
    if (tx + tw > window.innerWidth - 4) tx = window.innerWidth - tw - 4;
    if (ty < 4) ty = 4;
    if (ty + th > window.innerHeight - 4) ty = window.innerHeight - th - 4;
    tooltip.style.left = tx + 'px';
    tooltip.style.top = ty + 'px';
  }

  function hideTooltip() {
    tooltip.style.display = 'none';
    hoveredDay = null;
  }

  function renderYear() {
    var startDate = new Date(currentYear, 0, 1);
    var endDate   = new Date(currentYear, 11, 31);
    var firstDow  = startDate.getDay();

    var weeks = [];
    var colOfDate = {};
    var d = new Date(startDate);
    var msDay = 86400000;
    while (d <= endDate) {
      var dow = d.getDay();
      var doy = Math.floor((d - startDate) / msDay);
      var wIdx = Math.floor((doy + firstDow) / 7);
      var ds = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      if (!weeks[wIdx]) weeks[wIdx] = [];
      weeks[wIdx][dow] = ds;
      colOfDate[ds] = wIdx;
      d.setDate(d.getDate() + 1);
    }
    var numWeeks = weeks.length;

    var cell = YEAR_CELL, gap = YEAR_GAP, pitch = cell + gap;
    var leftPad = 26, rightPad = 12;
    var tagTop = 14, tagH = 17;
    var gridTop = tagTop + tagH;
    var gridH = 7 * pitch - gap;
    var footPad = 8, legendH = 20;
    var W = leftPad + numWeeks * pitch - gap + rightPad;
    var H = tagTop + tagH + gridH + footPad + legendH;

    canvas.width = W;
    canvas.height = H;
    canvas.style.aspectRatio = W + ' / ' + H;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    yearCanvasW = W;
    yearCanvasH = H;

    monthHitboxes = [];
    ctx.font = '8px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#8080b0';
    for (var m = 0; m < 12; m++) {
      var f = currentYear + '-' + String(m + 1).padStart(2, '0') + '-01';
      var lDate = new Date(currentYear, m + 1, 0);
      var l = currentYear + '-' + String(lDate.getMonth() + 1).padStart(2, '0') + '-' + String(lDate.getDate()).padStart(2, '0');
      var fc = colOfDate[f], lc = colOfDate[l];
      if (fc === undefined || lc === undefined) continue;
      var midCol = (fc + lc) / 2;
      var labelX = leftPad + midCol * pitch + cell / 2;
      ctx.fillText(MONTHS[m], labelX, tagTop);
      monthHitboxes.push({
        monthKey: currentYear + '-' + String(m + 1).padStart(2, '0'),
        x0: leftPad + fc * pitch - 4,
        x1: leftPad + (lc + 1) * pitch - gap + 4,
        y0: tagTop - 2,
        y1: gridTop
      });
    }

    var legendY = H - legendH - 2;
    ctx.font = '7px "Press Start 2P", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#8080b0';
    ctx.fillText('Less', leftPad, legendY + 4);
    for (var i = 0; i < 5; i++) {
      ctx.fillStyle = COLORS[i];
      ctx.fillRect(leftPad + 46 + i * 14, legendY + 2, 12, 12);
    }
    ctx.fillStyle = '#8080b0';
    ctx.fillText('More', leftPad + 46 + 5 * 14 + 4, legendY + 4);
    ctx.textAlign = 'right';
    ctx.fillText('Total: ' + totalCount, W - rightPad, legendY + 4);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '7px "Press Start 2P", monospace';
    ctx.fillStyle = '#b8b8d0';
    for (var r = 0; r < 7; r++) {
      ctx.fillText(DOW[r], 8, gridTop + r * pitch + cell / 2);
    }

    yearHitmap = [];
    for (var wc = 0; wc < numWeeks; wc++) {
      for (var r = 0; r < 7; r++) {
        var ds = weeks[wc] && weeks[wc][r];
        if (!ds) continue;
        var count = contributionByDate[ds] || 0;
        var level = count === 0 ? 0 : (count <= 2 ? 1 : (count <= 5 ? 2 : (count <= 10 ? 3 : 4)));
        var px = leftPad + wc * pitch;
        var py = gridTop + r * pitch;
        ctx.fillStyle = COLORS[level];
        ctx.fillRect(px, py, cell, cell);
        yearHitmap.push({ x: px, y: py, dateStr: ds });
      }
    }
  }

  function renderMonth(monthKey) {
    var parts = monthKey.split('-');
    var year = parseInt(parts[0], 10);
    var month = parseInt(parts[1], 10);

    var daysInMonth = new Date(year, month, 0).getDate();
    var firstDOW = new Date(year, month - 1, 1).getDay();
    var totalDays = daysInMonth + firstDOW;
    var rows = Math.ceil(totalDays / 7);

    var dayData = {};
    for (var dateStr in contributionByDate) {
      if (dateStr.slice(0, 7) === monthKey) {
        dayData[dateStr] = contributionByDate[dateStr] || 0;
      }
    }

    var CELL = CAL_CELL, GAP = CAL_GAP, STEP = CELL + GAP;
    var W = yearCanvasW;
    var gridW = 7 * STEP - GAP;
    var headerH = 24, dowH = 12;
    var gridH = rows * STEP;
    var footH = 30;
    var H = Math.max(yearCanvasH, headerH + dowH + gridH + footH);
    var padX = (W - gridW) / 2;
    var topPad = Math.max(8, (H - headerH - dowH - gridH - footH) / 2);

    canvas.width = W;
    canvas.height = H;
    canvas.style.aspectRatio = W + ' / ' + H;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);

    ctx.font = '9px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#8080b0';
    ctx.fillText(MONTHS[month - 1] + ' ' + year, W / 2, topPad + headerH - 2);

    ctx.textBaseline = 'top';
    ctx.font = '7px "Press Start 2P", monospace';
    for (var d = 0; d < 7; d++) {
      ctx.fillStyle = '#8080b0';
      ctx.textAlign = 'center';
      ctx.fillText(DOW[d], padX + d * STEP + CELL / 2, topPad + headerH);
    }

    cellHitmap = [];
    var dayNum = 1;
    for (var row = 0; row < rows; row++) {
      for (var col = 0; col < 7; col++) {
        if (row === 0 && col < firstDOW) continue;
        if (dayNum > daysInMonth) break;

        var dateStr = year + '-' + String(month).padStart(2, '0') + '-' + String(dayNum).padStart(2, '0');
        var count = dayData[dateStr] || 0;
        var level = count === 0 ? 0 : (count <= 2 ? 1 : (count <= 5 ? 2 : (count <= 10 ? 3 : 4)));

        var cx = padX + col * STEP;
        var cy = topPad + headerH + dowH + row * STEP;

        ctx.fillStyle = COLORS[level];
        ctx.fillRect(cx, cy, CELL, CELL);

        ctx.fillStyle = level > 1 ? '#ffffff' : (level === 0 ? '#8080b0' : '#383e56');
        ctx.font = '10px "Press Start 2P", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(dayNum, cx + CELL / 2, cy + CELL / 2);

        cellHitmap.push({ x: cx, y: cy, dateStr: dateStr });
        dayNum++;
      }
    }

    var totalMonth = 0;
    for (var key in dayData) totalMonth += dayData[key];
    ctx.font = '7px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#8080b0';
    ctx.fillText('Hover for details', W / 2, topPad + headerH + dowH + rows * STEP + 8);
  }

  function renderEmpty() {
    var W = 300, H = 80;
    canvas.width = W;
    canvas.height = H;
    canvas.style.aspectRatio = W + ' / ' + H;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    ctx.font = '8px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8080b0';
    ctx.fillText('No contributions in ' + currentYear, W / 2, H / 2);
  }

  function renderError() {
    var W = 400, H = 100;
    canvas.width = W;
    canvas.height = H;
    canvas.style.aspectRatio = W + ' / ' + H;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    ctx.font = '8px "Press Start 2P", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ff6b6b';
    ctx.fillText('! FAILED TO LOAD', W / 2, H / 2 - 8);
    ctx.fillStyle = '#8080b0';
    ctx.font = '7px "Press Start 2P", monospace';
    ctx.fillText('Could not fetch contribution data', W / 2, H / 2 + 10);
  }
})();
