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
    const n = Number($('training').value);
    const nsrs = unique(state.rows.filter(row => row[1] === n).map(row => row[2]), numeric);
    options('noise', nsrs, null, changed === 'training' && !nsrs.includes(Number($('noise').value)) ? String(nsrs[0]) : undefined);
    const base = state.rows.filter(row => row[1] === n && row[2] === Number($('noise').value));
    options('dimension', unique(base.map(row => row[4]), numeric), 'All dimensions');
    const dimension = $('dimension').value;
    const subset = dimension === 'all' ? base : base.filter(row => row[4] === Number(dimension));
    options('function', unique(subset.map(row => row[0]), (a, b) => a.localeCompare(b)), 'All functions');
  }
  function calculate() {
    const n = Number($('training').value), noise = Number($('noise').value), dim = $('dimension').value, fn = $('function').value, metric = Number($('metric').value);
    const filtered = state.rows.filter(r => r[1] === n && r[2] === noise && (dim === 'all' || r[4] === Number(dim)) && (fn === 'all' || r[0] === fn));
    const methods = new Map();
    for (const r of filtered) {
      if (!methods.has(r[5])) methods.set(r[5], {name:r[5], count:0, ranks:0, wins:0, failures:0, times:[]});
      const item = methods.get(r[5]);
      item.count += r[6]; item.ranks += r[7][metric]; item.wins += r[8][metric]; item.failures += r[9]; item.times.push(...r[10]);
    }
    const data = [...methods.values()].map(d => ({...d, rank:d.ranks / d.count, win:d.wins / d.count, failure:d.failures / d.count, time:median(d.times)}));
    const functions = new Set(filtered.map(r => r[0])).size;
    const scenarios = new Set(filtered.map(r => r[0] + '|' + r[1] + '|' + r[2] + '|' + r[3])).size;
    const runs = data.length ? Math.max(...data.map(d => d.count)) : 0;
    $('setting-summary').textContent = `${functions} test function${functions === 1 ? '' : 's'} · ${runs} scenarios per fully evaluated method · ${data.length} methods · ${n.toLocaleString()} training points · NSR ${noise}`;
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
    if (!points.length) { add('text', {x:400,y:160,'text-anchor':'middle'}, 'No successful runtimes in this setting.'); return; }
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
    for (const d of points) {
      const circle = add('circle',{cx:x(d.time),cy:y(d.rank),r:6,class:'point',tabindex:'0',role:'button','aria-label':`${d.name}: mean rank ${d.rank.toFixed(2)}, median successful time ${timeText(d.time)}`,'data-method':d.name});
      circle.addEventListener('click', () => selectMethod(d.name,data));
      circle.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); selectMethod(d.name,data); } });
    }
  }
  function render() {
    const {data} = calculate(), sort = $('sort').value;
    const sorted = data.slice().sort((a,b) => {
      const value = sort === 'name' ? a.name.localeCompare(b.name) : sort === 'wins' ? b.win-a.win : sort === 'failure' ? a.failure-b.failure : sort === 'time' ? (a.time ?? Infinity)-(b.time ?? Infinity) : a.rank-b.rank;
      return value || a.name.localeCompare(b.name);
    });
    $('leader-rows').innerHTML = sorted.map(d => `<tr data-method="${escape(d.name)}"><td><button class="method-button" type="button" data-select="${escape(d.name)}">${escape(d.name)}</button></td><td><span class="rank-value">${d.rank.toFixed(2)} <span class="rank-bar" aria-hidden="true"><span style="width:${Math.max(0,Math.min(100,(1-(d.rank-1)/Math.max(1,data.length-1))*100))}%"></span></span></span></td><td>${percent(d.win)}</td><td>${timeText(d.time)}</td><td>${percent(d.failure)} <span class="failure-count">(${d.failures}/${d.count})</span></td><td>${d.count}</td></tr>`).join('');
    $('leader-rows').querySelectorAll('button[data-select]').forEach(button => button.addEventListener('click', () => selectMethod(button.dataset.select, data)));
    drawChart(data);
    selectMethod(state.selected, data);
  }
  function reset() {
    $('training').value = '1000'; $('noise').value = '0'; $('dimension').value = 'all'; $('function').value = 'all'; $('metric').value = '0'; $('sort').value = 'rank';
    updateOptions(); state.selected = null; render();
  }
  fetch('data/leaderboard.json').then(response => { if (!response.ok) throw Error('Data unavailable'); return response.json(); }).then(data => {
    if (data.version !== 1 || !Array.isArray(data.rows) || !data.rows.length) throw Error('Invalid data');
    state.rows = data.rows;
    options('training', unique(state.rows.map(row => row[1]), numeric), null, '1000');
    updateOptions(); reset(); $('results').hidden = false;
    controls.forEach(id => $(id).addEventListener('change', () => { if (['training','noise','dimension'].includes(id)) updateOptions(id); state.selected = null; render(); }));
    $('reset').addEventListener('click', reset);
  }).catch(error => { console.error(error); $('load-error').hidden = false; $('setting-summary').textContent = 'Results unavailable.'; });
})();
