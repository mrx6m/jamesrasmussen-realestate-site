// "What's that home worth?" (/whats-that-home-worth/): point a phone at a San Francisco home and see public-record
// details, its assessed value, a rough range from nearby sales and the recent sales around it, then ask James for a
// real valuation. How it finds the home: GPS position plus the compass direction the back camera faces picks the
// parcels in view (no image recognition); the visitor taps to confirm. Data: San Francisco Assessor-Recorder secured
// property tax roll on DataSF (dataset wv5m-vpq2, public domain, PDDL 1.0), queried straight from the browser, so it
// costs nothing and uses no Netlify credits. The camera picture never leaves the phone. In the private preview
// (window.HOME_SCAN_SAMPLE set by assets/home-scan-sample.js) a fixed spot near Pierce and Avila and a turn slider
// stand in for GPS and the compass, and the 60-parcel sample stands in for DataSF.
(function () {
  var root = document.getElementById('home-scan');
  if (!root) return;
  var SAMPLE = window.HOME_SCAN_SAMPLE || null;
  var HOSTS = ['https://data.sf.gov', 'https://data.sfgov.org'];
  var DATASET = '/resource/wv5m-vpq2.json';
  var FIELDS = 'parcel_number,property_location,use_definition,year_property_built,number_of_bedrooms,number_of_bathrooms,number_of_units,property_area,lot_area,current_sales_date,assessed_land_value,assessed_improvement_value,percent_of_ownership,the_geom';
  var NEAR_M = 110, COMPS_M = 600, VIEW_M = 90;
  var $ = function (id) { return document.getElementById(id); };
  var state = { pos: null, heading: null, homes: [], fetchedAt: null, roll: null, picked: null, last: '' };

  // ---------- small helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function usd(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function round3(n) { if (!n) return 0; var p = Math.pow(10, Math.max(0, Math.floor(Math.log10(n)) - 2)); return Math.round(n / p) * p; }
  function shortUsd(n) { n = round3(n); return n >= 1e6 ? '$' + (n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : '$' + Math.round(n / 1e3) + 'K'; }
  function monthYear(d) { if (!d) return ''; var t = new Date(d.slice(0, 10) + 'T12:00:00'); return isNaN(t) ? '' : t.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); }
  function rad(d) { return d * Math.PI / 180; }
  function dist(a, b) { var R = 6371000, dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon), x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2); return 2 * R * Math.asin(Math.sqrt(x)); }
  function bearing(a, b) { var y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat)), x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon)); return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; }
  function angDiff(a, b) { var d = ((a - b) % 360 + 540) % 360 - 180; return d; }
  function point(r) { var c = r.the_geom && r.the_geom.coordinates; return c ? { lon: +c[0], lat: +c[1] } : null; }
  function value(r) { return num(r.assessed_land_value) + num(r.assessed_improvement_value); }

  // Roll addresses look like "0000 0224 AVILA               ST0000" or "3533 3531 PIERCE   ST0000" (a range) or "...ST0207" (unit 207).
  var TYPES = { ST: 'St', AV: 'Ave', WY: 'Way', BL: 'Blvd', DR: 'Dr', TR: 'Ter', PL: 'Pl', CT: 'Ct', LN: 'Ln', RD: 'Rd', CR: 'Cir', AL: 'Alley', HY: 'Hwy', PZ: 'Plaza', SQ: 'Sq', WK: 'Walk', PK: 'Park', PT: 'Point' };
  function titleCase(s) { return s.toLowerCase().replace(/\b([a-z])/g, function (m) { return m.toUpperCase(); }).replace(/\b(\d+)(St|Nd|Rd|Th)\b/g, function (m, n, o) { return n + o.toLowerCase(); }); }
  function parseAddr(loc) {
    var m = /^(\d{4})\s(\d{4})\s(.+?)\s{2,}(\S*)\s*$/.exec(loc || '') || /^(\d{4})\s(\d{4})\s(.+?)\s(\S+)\s*$/.exec(loc || '');
    if (!m) return { street: titleCase((loc || '').trim()), number: '', unit: '', label: titleCase((loc || '').trim()) };
    var a = +m[1], b = +m[2], tail = m[4] || '', type = '', unit = tail;
    if (/^[A-Z]{2}/.test(tail)) { type = TYPES[tail.slice(0, 2)] || titleCase(tail.slice(0, 2)); unit = tail.slice(2); }
    unit = unit.replace(/^0+/, '');
    var lo = Math.min(a || b, b || a), hi = Math.max(a, b), number = a && a !== b ? lo + '-' + hi : String(b || a);
    var street = titleCase(m[3].trim()) + (type ? ' ' + type : '');
    return { number: number, street: street, unit: unit, base: number + ' ' + street, label: number + ' ' + street + (unit ? ' #' + unit : '') };
  }
  function isUnit(r) { return !!parseAddr(r.property_location).unit; }
  function kind(r) { var u = r.use_definition || ''; return /single family/i.test(u) ? (isUnit(r) ? 'Condo or unit' : 'Single-family home') : u.replace(/ Residential$/, ' residential') || 'Property'; }

  // ---------- data ----------
  function soql(params) {
    var q = new URLSearchParams(params).toString(), i = 0;
    function attempt() {
      return fetch(HOSTS[i] + DATASET + '?' + q, { headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .catch(function (e) { if (++i < HOSTS.length) return attempt(); throw e; });
    }
    return attempt();
  }
  function rollYear() {
    if (state.roll) return Promise.resolve(state.roll);
    if (SAMPLE) return Promise.resolve(state.roll = SAMPLE.roll_year);
    var cached = sessionStorage.getItem('hs-roll');
    if (cached) return Promise.resolve(state.roll = cached);
    return soql({ $select: 'max(closed_roll_year) as y' }).then(function (d) { state.roll = (d[0] && d[0].y) || '2025'; sessionStorage.setItem('hs-roll', state.roll); return state.roll; });
  }
  function sampleWithin(c, m, extra) { return SAMPLE.rows.filter(function (r) { var p = point(r); return p && dist(c, p) <= m && (!extra || extra(r)); }); }
  function near(c) {
    if (SAMPLE) return Promise.resolve(sampleWithin(c, NEAR_M));
    return rollYear().then(function (y) { return soql({ $select: FIELDS, $where: "closed_roll_year='" + y + "' AND within_circle(the_geom," + c.lat.toFixed(6) + ',' + c.lon.toFixed(6) + ',' + NEAR_M + ')', $limit: '1500' }); });
  }
  // Sales in the two calendar years before the roll's January 1 date: by then the city has reset those homes' assessed values to market value.
  function salesWindow(y) { return [(+y - 2) + '-01-01', (+y - 1) + '-12-31']; }
  function comps(c, use) {
    return rollYear().then(function (y) {
      var w = salesWindow(y);
      if (SAMPLE) return sampleWithin(c, COMPS_M, function (r) { var d = (r.current_sales_date || '').slice(0, 10); return d >= w[0] && d <= w[1] && r.use_definition === use; });
      return soql({ $select: FIELDS, $where: "closed_roll_year='" + y + "' AND use_definition='" + use.replace(/'/g, "''") + "' AND current_sales_date between '" + w[0] + "T00:00:00' and '" + w[1] + "T23:59:59' AND within_circle(the_geom," + c.lat.toFixed(6) + ',' + c.lon.toFixed(6) + ',' + COMPS_M + ')', $limit: '800' });
    });
  }
  function search(text) {
    var m = /^\s*(\d{1,5})[a-z]?\s+(.+?)\s*$/i.exec(text || '');
    if (!m) return Promise.reject(new Error('format'));
    var n = ('0000' + m[1]).slice(-4), word = m[2].toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/\b(STREET|ST|AVENUE|AVE|AV|WAY|BLVD|BOULEVARD|DRIVE|DR|TERRACE|TER|PLACE|PL|COURT|CT|LANE|LN|ROAD|RD)\b.*$/, '').trim();
    if (!word) return Promise.reject(new Error('format'));
    if (SAMPLE) return Promise.resolve(SAMPLE.rows.filter(function (r) { var l = r.property_location || ''; return (l.indexOf(' ' + n + ' ' + word) >= 0 || l.indexOf(n + ' ') === 0 && l.indexOf(word) > 0); }));
    return rollYear().then(function (y) { return soql({ $select: FIELDS, $where: "closed_roll_year='" + y + "' AND (property_location like '% " + n + ' ' + word + "%' OR property_location like '" + n + ' % ' + word + "%')", $limit: '200' }); });
  }
  // One "home" per building: units of a condo building share a point and street address.
  function group(rows) {
    var by = {};
    rows.forEach(function (r) {
      var p = point(r); if (!p) return;
      var a = parseAddr(r.property_location), k = p.lat.toFixed(6) + ',' + p.lon.toFixed(6) + '|' + a.base;
      (by[k] = by[k] || { key: k, p: p, label: a.base, units: [] }).units.push(r);
    });
    return Object.keys(by).map(function (k) { var h = by[k]; h.units.sort(function (x, y) { return parseAddr(x.property_location).unit.localeCompare(parseAddr(y.property_location).unit, 'en', { numeric: true }); }); return h; });
  }

  // ---------- sensors ----------
  function smooth(h) { state.heading = state.heading == null ? h : (state.heading + angDiff(h, state.heading) * 0.25 + 360) % 360; }
  function onOrient(e) {
    var h = null;
    if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) {
      var so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
      h = (e.webkitCompassHeading + so + 360) % 360;
    } else if (e.absolute && e.alpha != null && e.beta != null) {
      // Direction the back camera faces: the device's -Z axis turned into east/north by alpha, beta, gamma.
      var a = rad(e.alpha), b = rad(e.beta), g = rad(e.gamma || 0);
      var east = -Math.sin(g) * Math.cos(a) - Math.cos(g) * Math.sin(b) * Math.sin(a);
      var north = -Math.sin(g) * Math.sin(a) + Math.cos(g) * Math.sin(b) * Math.cos(a);
      h = (Math.atan2(east, north) * 180 / Math.PI + 360) % 360;
    }
    if (h != null) { smooth(h); schedule(); }
  }
  function startCompass() {
    var D = window.DeviceOrientationEvent;
    if (!D) return Promise.resolve(false);
    var ask = typeof D.requestPermission === 'function' ? D.requestPermission() : Promise.resolve('granted');
    return ask.then(function (s) {
      if (s !== 'granted') return false;
      window.addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', onOrient);
      return true;
    }).catch(function () { return false; });
  }
  function startCamera() {
    var v = $('hs-video');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.resolve(false);
    return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then(function (s) { v.srcObject = s; v.hidden = false; root.classList.add('hs-cam'); return true; })
      .catch(function () { return false; });
  }
  function startGps() {
    return new Promise(function (resolve) {
      if (!navigator.geolocation) return resolve(false);
      var first = true;
      navigator.geolocation.watchPosition(function (p) {
        setPos({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy });
        if (first) { first = false; resolve(true); }
      }, function () { if (first) { first = false; resolve(false); } }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    });
  }
  function setPos(p) {
    state.pos = p;
    if (!state.fetchedAt || dist(state.fetchedAt, p) > 35) {
      state.fetchedAt = p; hint('Finding homes around you...');
      near(p).then(function (rows) {
        state.homes = group(rows);
        if (!state.homes.length) { hint('No San Francisco homes found near you. This works in San Francisco only. You can type an address instead.'); showSearch(); }
        schedule(true);
      }).catch(function () { hint('Property records are not loading right now. You can type an address instead, or try again in a minute.'); showSearch(); });
    }
    schedule();
  }

  // ---------- view ----------
  var queued = false;
  function schedule(force) { if (force) state.last = ''; if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; draw(); }); }
  function hint(t) { $('hs-hint').textContent = t; }
  function inView() {
    var me = state.pos; if (!me) return [];
    var list = state.homes.map(function (h) { return { h: h, d: dist(me, h.p), b: bearing(me, h.p) }; }).filter(function (x) { return x.d <= NEAR_M; });
    if (state.heading == null) return list.sort(function (a, b) { return a.d - b.d; }).slice(0, 6);
    var acc = Math.min(me.acc || 10, 40);
    return list.filter(function (x) { var tol = Math.max(14, Math.atan2(9 + acc / 2, Math.max(x.d, 1)) * 180 / Math.PI); return x.d <= VIEW_M && Math.abs(angDiff(x.b, state.heading)) <= tol; })
      .sort(function (a, b) { return a.d - b.d; }).slice(0, 3);
  }
  function draw() {
    var me = state.pos, svg = $('hs-radar'), hd = state.heading;
    $('hs-heading').textContent = hd == null ? 'No compass' : Math.round(hd) + '\u00b0 ' + ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(hd / 45) % 8];
    $('hs-acc').textContent = me && me.acc ? 'Location \u00b1' + Math.round(me.acc) + ' m' : '';
    if (!me) return;
    var picks = inView(), sig = picks.map(function (x) { return x.h.key; }).join(';') + '|' + Math.round((hd || 0) / 3);
    if (sig === state.last) return;
    state.last = sig;
    var rot = hd == null ? 0 : -hd, s = 100 / NEAR_M, parts = [];
    parts.push('<circle r="100" class="hs-ring"/><circle r="50" class="hs-ring"/>');
    if (hd != null) parts.push('<path class="hs-cone" d="M0 0 L' + (-100 * Math.sin(rad(18))).toFixed(1) + ' ' + (-100 * Math.cos(rad(18))).toFixed(1) + ' A100 100 0 0 1 ' + (100 * Math.sin(rad(18))).toFixed(1) + ' ' + (-100 * Math.cos(rad(18))).toFixed(1) + ' Z"/>');
    parts.push('<g transform="rotate(' + rot.toFixed(1) + ')">');
    parts.push('<text class="hs-n" x="0" y="-104" text-anchor="middle">N</text>');
    var hot = {}; picks.forEach(function (x) { hot[x.h.key] = 1; });
    state.homes.forEach(function (h, i) {
      var d = dist(me, h.p); if (d > NEAR_M) return;
      var b = rad(bearing(me, h.p)), x = Math.sin(b) * d * s, y = -Math.cos(b) * d * s;
      parts.push('<circle class="hs-dot' + (hot[h.key] ? ' on' : '') + '" data-i="' + i + '" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (hot[h.key] ? 5 : 3.4) + '"><title>' + esc(h.label) + '</title></circle>');
    });
    parts.push('</g><circle r="4" class="hs-me"/>');
    svg.innerHTML = parts.join('');
    $('hs-picks').innerHTML = picks.length ? picks.map(function (x) {
      var i = state.homes.indexOf(x.h), u = x.h.units.length;
      return '<li><button type="button" data-i="' + i + '"><strong>' + esc(x.h.label) + '</strong><span>' + Math.round(x.d) + ' m away' + (u > 1 ? ' \u00b7 ' + u + ' units' : '') + '</span></button></li>';
    }).join('') : '';
    if (state.homes.length) hint(picks.length ? (hd == null ? 'Tap the home you mean. No compass on this device, so these are the closest homes.' : 'Is it one of these? Tap the home you are pointing at.') : 'Point at the front of a home within about 90 m, or tap a dot on the map.');
  }

  // ---------- result ----------
  function pick(h) {
    state.picked = h;
    var r = $('hs-result'); r.hidden = false;
    render(h, h.units[0]);
    r.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function render(h, u) {
    var a = parseAddr(u.property_location), v = value(u), sale = (u.current_sales_date || '').slice(0, 10), y = state.roll || (SAMPLE && SAMPLE.roll_year) || '';
    var w = y ? salesWindow(y) : ['', ''], reset = sale && sale >= w[0] && sale <= w[1] && num(u.percent_of_ownership) >= 0.999;
    var facts = [
      ['Type', kind(u)],
      ['Built', u.year_property_built ? u.year_property_built : ''],
      ['Bedrooms', num(u.number_of_bedrooms) ? num(u.number_of_bedrooms) : ''],
      ['Bathrooms', num(u.number_of_bathrooms) ? num(u.number_of_bathrooms) : ''],
      ['Units', num(u.number_of_units) > 1 ? num(u.number_of_units) : ''],
      ['Living area', num(u.property_area) ? Math.round(num(u.property_area)).toLocaleString('en-US') + ' sq ft' : ''],
      ['Last recorded transfer', sale ? monthYear(sale) : 'Not listed']
    ].filter(function (f) { return f[1] !== ''; });
    var unitPicker = h.units.length > 1 ? '<label class="hs-unit">Unit<select id="hs-unit">' + h.units.map(function (x, i) { var p = parseAddr(x.property_location); return '<option value="' + i + '"' + (x === u ? ' selected' : '') + '>' + esc(p.unit ? '#' + p.unit : 'Unit ' + (i + 1)) + '</option>'; }).join('') + '</select></label>' : '';
    $('hs-result').innerHTML = '<p class="eyebrow">Public record</p><h2>' + esc(a.label) + '</h2>' + unitPicker +
      '<dl class="hs-facts">' + facts.map(function (f) { return '<div><dt>' + f[0] + '</dt><dd>' + esc(f[1]) + '</dd></div>'; }).join('') + '</dl>' +
      (v ? '<div class="hs-val"><span>Assessed value, ' + esc(y) + ' roll</span><strong>' + usd(v) + '</strong><p class="small">' + (reset ? 'This home changed hands in ' + monthYear(sale) + ', when the city resets the assessed value to market value, so this figure is usually close to what was paid then.' : 'Under Proposition 13 the assessed value only rises about 2% a year until a home sells, so for a home held a long time it is often far below what it would sell for today.') + '</p></div>' : '') +
      '<div id="hs-est" class="hs-est"><p class="small">Looking for recent sales nearby...</p></div>' +
      '<div class="hs-cta"><button type="button" class="btn" id="hs-ask">Get James\'s free valuation for this home</button><p class="small">A real opinion of value from a Compass agent, based on today\'s market, the home\'s condition and recent sales. Free, no obligation.</p></div>';
    var sel = $('hs-unit'); if (sel) sel.addEventListener('change', function () { render(h, h.units[+sel.value]); });
    $('hs-ask').addEventListener('click', function () { prefill(a, u); });
    comps(h.p, u.use_definition || 'Single Family Residential').then(function (rows) { $('hs-est').innerHTML = estimateHtml(u, rows, h.p, y); })
      .catch(function () { $('hs-est').innerHTML = '<p class="small">Recent sales are not loading right now. James can pull them for you with a free valuation.</p>'; });
  }
  function estimateHtml(u, rows, at, y) {
    var w = salesWindow(y), subjUnit = isUnit(u), area = num(u.property_area);
    var sold = rows.filter(function (r) { return r.parcel_number !== u.parcel_number && num(r.percent_of_ownership) >= 0.999 && num(r.property_area) >= 300 && isUnit(r) === subjUnit && point(r); })
      .map(function (r) { return { r: r, ppsf: value(r) / num(r.property_area), d: dist(at, point(r)) }; })
      .filter(function (x) { return x.ppsf >= 300 && x.ppsf <= 6000; }); // drops transfers that kept an old value (trusts, family) and data errors
    var html = '';
    if (sold.length >= 5 && area >= 300) {
      var p = sold.map(function (x) { return x.ppsf; }).sort(function (a, b) { return a - b; });
      var q = function (f) { var i = (p.length - 1) * f, lo = Math.floor(i); return p[lo] + (p[Math.ceil(i)] - p[lo]) * (i - lo); };
      html += '<div class="hs-range"><span>Rough range from nearby sales</span><strong>' + shortUsd(q(0.25) * area) + ' to ' + shortUsd(q(0.75) * area) + '</strong><p class="small">From ' + sold.length + ' similar ' + (subjUnit ? 'condos and units' : 'homes') + ' within about ' + Math.round(COMPS_M / 160.9) / 10 + ' miles that changed hands in ' + (+y - 2) + ' and ' + (+y - 1) + ' (middle half of their assessed value per square foot, about ' + usd(q(0.5)) + '). It doesn\'t know this home\'s condition, view, parking or updates, or how prices have moved since then.</p></div>';
    } else {
      html += '<p class="small">Not enough similar sales nearby in the public record for a rough range' + (area < 300 ? ', and the roll lists no living area for this home' : '') + '. James can price it from current market data.</p>';
    }
    var recent = sold.sort(function (a, b) { return a.d - b.d; }).slice(0, 6);
    if (recent.length) html += '<h3>Recent sales nearby</h3><ul class="hs-sales">' + recent.map(function (x) {
      return '<li><strong>' + esc(parseAddr(x.r.property_location).label) + '</strong><span>' + monthYear(x.r.current_sales_date) + ' \u00b7 ' + Math.round(num(x.r.property_area)).toLocaleString('en-US') + ' sq ft \u00b7 assessed ' + usd(value(x.r)) + ' after the sale</span></li>';
    }).join('') + '</ul><p class="small">The public roll does not list sale prices. These are the assessed values the city set after each sale, which usually track the price paid.</p>';
    return html;
  }
  function prefill(a, u) {
    var f = document.querySelector('#valuation form.lead');
    if (!f) return;
    var addr = f.querySelector('[name=address]'), type = f.querySelector('[name=home_type]');
    if (addr) addr.value = a.label + ', San Francisco, CA';
    if (type) { var n = num(u.number_of_units), t = isUnit(u) ? 'Condo' : /multi/i.test(u.use_definition || '') ? (n >= 5 ? '5+ units' : '2 to 4 units') : /single family/i.test(u.use_definition || '') ? 'Single-family home' : 'Other'; type.value = t; }
    $('valuation').scrollIntoView({ behavior: 'smooth', block: 'start' });
    var name = f.querySelector('[name=name]'); if (name) setTimeout(function () { name.focus({ preventScroll: true }); }, 600);
  }

  // ---------- typed address ----------
  function showSearch() { $('hs-search').hidden = false; }
  $('hs-search').addEventListener('submit', function (e) {
    e.preventDefault();
    var out = $('hs-found'); out.innerHTML = '<li class="small">Searching the public record...</li>';
    search($('hs-q').value).then(function (rows) {
      var homes = group(rows);
      if (!homes.length) { out.innerHTML = '<li class="small">No San Francisco property found for that address. Try the street number and name, like 224 Avila St.</li>'; return; }
      if (homes.length === 1) { out.innerHTML = ''; return pick(homes[0]); }
      out.innerHTML = homes.slice(0, 8).map(function (h, i) { return '<li><button type="button" data-k="' + i + '"><strong>' + esc(h.label) + '</strong>' + (h.units.length > 1 ? '<span>' + h.units.length + ' units</span>' : '') + '</button></li>'; }).join('');
      out.onclick = function (ev) { var b = ev.target.closest('button[data-k]'); if (b) pick(homes[+b.dataset.k]); };
    }).catch(function (err) { out.innerHTML = '<li class="small">' + (err.message === 'format' ? 'Type a street number and street name, like 224 Avila St.' : 'Property records are not loading right now. Please try again in a minute.') + '</li>'; });
  });

  // ---------- start ----------
  $('hs-picks').addEventListener('click', function (e) { var b = e.target.closest('button[data-i]'); if (b) pick(state.homes[+b.dataset.i]); });
  $('hs-radar').addEventListener('click', function (e) { var c = e.target.closest('[data-i]'); if (c) pick(state.homes[+c.dataset.i]); });
  $('hs-type').addEventListener('click', function () { showSearch(); $('hs-q').focus(); });
  $('hs-go').addEventListener('click', function () {
    // The compass permission has to be asked first, inside the tap, or iPhones refuse it.
    var compass = SAMPLE ? Promise.resolve(false) : startCompass();
    $('hs-view').hidden = false; $('hs-go').hidden = true; hint('Asking for your camera and location...');
    compass.then(function (hasCompass) {
      return startCamera().then(function (hasCam) {
        if (!hasCam) root.classList.add('hs-nocam');
        if (SAMPLE) {
          var t = $('hs-turn'); t.parentNode.hidden = false; state.heading = +t.value;
          t.addEventListener('input', function () { state.heading = +t.value; schedule(); });
          setPos({ lat: 37.80312, lon: -122.43993, acc: 8 });
          return;
        }
        return startGps().then(function (hasGps) {
          if (!hasGps) { hint('Location is off, so I can\'t tell which home you\'re looking at. Type the address instead.'); showSearch(); return; }
          if (!hasCompass) setTimeout(function () { if (state.heading == null) schedule(true); }, 1500);
        });
      });
    });
  });
  if (SAMPLE) $('hs-preview-note').hidden = false;
})();
