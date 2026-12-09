(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const controls = ['training', 'noise', 'dimension', 'function', 'metric', 'sort'];
  const state = {rows: [], selected: null};
  const fmt = new Intl.NumberFormat('en-US', {maximumFractionDigits: 1});
  const numeric = (a, b) => Number(a) - Number(b);
  const unique = (values, compare) => [...new Set(values)].sort(compare);
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const median = values => {
    if (!values.length) return null;
    const sorted = values.slice().sort(numeric), middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  };
  const timeText = value => value === null ? '—' : value < 1 ? `${value.toFixed(2)} s` : value < 60 ? `${fmt.format(value)} s` : value < 3600 ? `${fmt.format(value / 60)} min` : `${fmt.format(value / 3600)} hr`;
  const percent = value => `${fmt.format(value * 100)}%`;

  function options(id, values, allLabel, preferred) {
    const el = $(id), old = preferred ?? el.value;
    el.replaceChildren();
    if (allLabel) el.add(new Option(allLabel, 'all'));
    values.forEach(value => el.add(new Option(String(value), String(value))));
    el.value = [...el.options].some(option => option.value === old) ? old : el.options[0].value;
  }
  function updateOptions(changed) {
    const n = $('training').value;
    const trainingRows = state.rows.filter(row => n === 'all' || row[1] === Number(n));
    const nsrs = unique(trainingRows.map(row => row[2]), numeric);
    options('noise', nsrs, 'All noise levels');
    const noise = $('noise').value;
    const base = trainingRows.filter(row => noise === 'all' || row[2] === Number(noise));
    options('dimension', unique(base.map(row => row[4]), numeric), 'All dimensions');
    const dimension = $('dimension').value;
    const subset = dimension === 'all' ? base : base.filter(row => row[4] === Number(dimension));
    options('function', unique(subset.map(row => row[0]), (a, b) => a.localeCompare(b)), 'All functions');
  }
  function calculate() {
    const n = $('training').value, noise = $('noise').value, dim = $('dimension').value, fn = $('function').value, metric = Number($('metric').value);
    const filtered = state.rows.filter(r => (n === 'all' || r[1] === Number(n)) && (noise === 'all' || r[2] === Number(noise)) && (dim === 'all' || r[4] === Number(dim)) && (fn === 'all' || r[0] === fn));
    const methods = new Map();
    const coverage = new Map();
    for (const r of filtered) {
      const group = JSON.stringify([r[0], r[1], r[2], r[3], r[4]]);
      coverage.set(group, Math.max(coverage.get(group) || 0, r[6]));
      if (!methods.has(r[5])) methods.set(r[5], {name:r[5], count:0, ranks:0, wins:0, top10:0, failures:0, times:[], coverage:new Map()});
      const item = methods.get(r[5]);
      item.count += r[6]; item.ranks += r[7][metric]; item.wins += r[8][metric]; item.failures += r[9]; item.times.push(...r[10]); item.top10 += r[11][metric]; item.coverage.set(group, r[6]);
    }
    const complete = item => item.coverage.size === coverage.size && [...coverage].every(([key, count]) => item.coverage.get(key) === count);
    const excluded = [...methods.values()].filter(item => !complete(item)).map(item => item.name).sort();
    const data = [...methods.values()].filter(complete).map(d => ({...d, rank:d.ranks / d.count, win:d.wins / d.count, top:d.top10 / d.count, failure:d.failures / d.count, time:median(d.times)}));
    const functions = new Set(filtered.map(r => r[0])).size;
    const scenarios = new Set(filtered.map(r => r[0] + '|' + r[1] + '|' + r[2] + '|' + r[3])).size;
    const runs = data.length ? Math.max(...data.map(d => d.count)) : 0;
    const settings = `${n === 'all' ? 'All training sizes' : `${Number(n).toLocaleString()} training points`} · ${noise === 'all' ? 'All available noise levels' : `NSR ${noise}`}`;
    $('setting-summary').textContent = `${functions} test function${functions === 1 ? '' : 's'} · ${runs} scenarios per method · ${data.length} methods · ${settings}${excluded.length ? ` · Excluded for incomplete coverage: ${excluded.join(', ')}` : ''}`;
    return {data, n, scenarios};
  }
  function selectMethod(name, data) {
    state.selected = name;
    const item = data.find(d => d.name === name);
    if (item) $('chart-detail').textContent = `${item.name}: mean rank ${item.rank.toFixed(2)}, win rate ${percent(item.win)}, median successful runtime ${timeText(item.time)}, failures ${item.failures} of ${item.count}.`;
    else $('chart-detail').textContent = 'Select a point or method below to explore.';
    document.querySelectorAll('[data-method]').forEach(el => el.classList.toggle('selected', el.dataset.method === name));
  }
  function drawChart(data) {
    const svg = $('tradeoff');
    const tooltip = $('chart-tooltip'), wrap = $('chart-wrap');
    tooltip.hidden = true;
    svg.querySelectorAll('[data-drawn]').forEach(el => el.remove());
    const ns = 'http://www.w3.org/2000/svg';
    function add(tag, attrs, text) {
      const element = document.createElementNS(ns, tag);
      Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
      element.setAttribute('data-drawn', '');
      if (text !== undefined) element.textContent = text;
      svg.appendChild(element); return element;
    }
    const points = data.filter(d => d.time !== null && d.time > 0);
    if (!points.length) { $('front-summary').textContent = ''; add('text', {x:400,y:160,'text-anchor':'middle'}, 'No successful runtimes in this setting.'); return; }
    const left=70, right=770, top=20, bottom=270;
    const logs = points.map(d => Math.log10(d.time));
    let min = Math.floor(Math.min(...logs)), max = Math.ceil(Math.max(...logs));
    if (min === max) { min -= 1; max += 1; }
    const yMax = Math.max(2, ...data.map(d => Math.ceil(d.rank / 5) * 5));
    const x = t => left + (Math.log10(t) - min) / (max - min) * (right-left);
    const y = r => bottom - (r - 1) / (yMax - 1) * (bottom-top);
    for (let v=0; v<=yMax; v+=5) {
      if (v < 1) continue;
      const pos = y(v); add('line',{x1:left,y1:pos,x2:right,y2:pos,class:'grid'}); add('text',{x:left-10,y:pos+4,'text-anchor':'end'},String(v));
    }
    for (let v=min;v<=max;v++) {
      const pos = left + (v-min)/(max-min)*(right-left);
      add('line',{x1:pos,y1:top,x2:pos,y2:bottom,class:'grid'});
      add('text',{x:pos,y:bottom+20,'text-anchor':'middle'},v === 0 ? '1 s' : v > 0 && v <= 4 ? `${Math.pow(10,v)} s` : `10${String(v).replace('-', '⁻')} s`);
    }
    add('line',{x1:left,y1:bottom,x2:right,y2:bottom,class:'axis'}); add('line',{x1:left,y1:top,x2:left,y2:bottom,class:'axis'});
    add('text',{x:(left+right)/2,y:320,'text-anchor':'middle'},'Median successful runtime (log scale) →');
    add('text',{x:15,y:145,transform:'rotate(-90 15 145)','text-anchor':'middle'},'Mean rank (lower is better)');
    const front = points.filter(d => !points.some(other => other !== d && other.time <= d.time && other.rank <= d.rank && (other.time < d.time || other.rank < d.rank))).sort((a,b) => a.time-b.time || a.rank-b.rank);
    $('front-summary').textContent = `Pareto front (mean rank and median successful runtime): ${front.map(d => d.name).join(', ')}.`;
    if (front.length > 1) add('polyline', {points:front.map(d => `${x(d.time)},${y(d.rank)}`).join(' '), class:'pareto-line', 'aria-hidden':'true'});
    function showTooltip(d, circle) {
      tooltip.textContent = d.name;
      tooltip.hidden = false;
      const point = circle.getBoundingClientRect(), box = wrap.getBoundingClientRect();
      const width = tooltip.offsetWidth, height = tooltip.offsetHeight;
      const px = point.left + point.width / 2 - box.left + wrap.scrollLeft;
      const py = point.top - box.top;
      tooltip.style.left = `${Math.max(wrap.scrollLeft + 4, Math.min(px - width / 2, wrap.scrollLeft + wrap.clientWidth - width - 4))}px`;
      tooltip.style.top = `${Math.max(2, py - height - 10)}px`;
    }
    for (const d of points) {
      const circle = add('circle',{cx:x(d.time),cy:y(d.rank),r:7,class:front.includes(d) ? 'point pareto-point' : 'point',tabindex:'0',role:'button','aria-label':`${d.name}: mean rank ${d.rank.toFixed(2)}, median successful time ${timeText(d.time)}${front.includes(d) ? ', Pareto front' : ''}`,'data-method':d.name});
      circle.addEventListener('pointerenter', () => showTooltip(d,circle));
      circle.addEventListener('pointerleave', () => { tooltip.hidden = true; });
      circle.addEventListener('focus', () => showTooltip(d,circle));
      circle.addEventListener('blur', () => { tooltip.hidden = true; });
      circle.addEventListener('click', () => selectMethod(d.name,data));
      circle.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectMethod(d.name,data); } });
    }
    const placed = [];
    for (const d of front) {
      const px = x(d.time), py = y(d.rank), width = d.name.length * 7 + 6, height = 16;
      let best, bestScore = Infinity;
      for (const offset of [12,-22,28,-38,44,-54,60,-70]) {
        for (const side of [1,-1]) {
          const lx = Math.max(left+2, Math.min(right-width-2, px + (side === 1 ? 10 : -width-10)));
          const ly = Math.max(top+height, Math.min(bottom-3, py+offset));
          const rect = {x:lx, y:ly-height, w:width, h:height};
          const collisions = placed.filter(q => rect.x < q.x+q.w && rect.x+rect.w > q.x && rect.y < q.y+q.h && rect.y+rect.h > q.y).length;
          const pointHits = points.filter(p => Math.abs(x(p.time)-(lx+width/2)) < width/2+7 && Math.abs(y(p.rank)-(ly-height/2)) < height/2+7).length;
          const score = collisions*1000 + pointHits*100 + Math.abs(offset);
          if (score < bestScore) { bestScore=score; best={...rect, baseline:ly}; }
        }
      }
      placed.push(best);
      add('line',{x1:px,y1:py,x2:best.x+best.w/2,y2:best.baseline-height/2,class:'pareto-leader','aria-hidden':'true'});
      add('text',{x:best.x,y:best.baseline,class:'pareto-label','aria-hidden':'true'},d.name);
    }
  }
  function render() {
    const {data} = calculate(), sort = $('sort').value;
    const sorted = data.slice().sort((a,b) => {
      const value = sort === 'name' ? a.name.localeCompare(b.name) : sort === 'wins' ? b.win-a.win : sort === 'top10' ? b.top-a.top : sort === 'failure' ? a.failure-b.failure : sort === 'time' ? (a.time ?? Infinity)-(b.time ?? Infinity) : a.rank-b.rank;
      return value || a.name.localeCompare(b.name);
    });
    $('leader-rows').innerHTML = sorted.map(d => `<tr data-method="${escape(d.name)}"><td><button class="method-button" type="button" data-select="${escape(d.name)}">${escape(d.name)}</button></td><td>${d.rank.toFixed(2)}</td><td>${percent(d.win)}</td><td>${percent(d.top)}</td><td>${timeText(d.time)}</td><td>${percent(d.failure)} <span class="failure-count">(${d.failures}/${d.count})</span></td></tr>`).join('');
    $('leader-rows').querySelectorAll('button[data-select]').forEach(button => button.addEventListener('click', () => selectMethod(button.dataset.select, data)));
    drawChart(data);
    selectMethod(state.selected, data);
  }
  function reset() {
    $('training').value = '1000'; $('noise').value = '0'; $('dimension').value = 'all'; $('function').value = 'all'; $('metric').value = '0'; $('sort').value = 'rank';
    updateOptions(); state.selected = null; render();
  }
  fetch('data/leaderboard.json').then(response => { if (!response.ok) throw Error('Data unavailable'); return response.json(); }).then(data => {
    if (data.version !== 2 || !Array.isArray(data.rows) || !data.rows.length) throw Error('Invalid data');
    state.rows = data.rows;
    options('training', unique(state.rows.map(row => row[1]), numeric), 'All training sizes', '1000');
    updateOptions(); reset(); $('results').hidden = false;
    controls.forEach(id => $(id).addEventListener('change', () => { if (['training','noise','dimension'].includes(id)) updateOptions(id); state.selected = null; render(); }));
    $('reset').addEventListener('click', reset);
  }).catch(error => { console.error(error); $('load-error').hidden = false; $('setting-summary').textContent = 'Results unavailable.'; });
})();
