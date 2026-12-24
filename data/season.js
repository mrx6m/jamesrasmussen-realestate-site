/* The holiday look, chosen by the visitor's own date, so it changes by itself every year. On all other days the jets fly, with no greeting. Each line: name, first day, last day. Fleet Week runs only in years whose dates have been announced. ?season=NAME looks ahead. */
(function (now, ask) {
  var y = now.getFullYear(), D = function (m, d) { return new Date(y, m - 1, d); }, back = function (t, n) { return new Date(t.getFullYear(), t.getMonth(), t.getDate() - n); };
  var nth = function (m, wd, n) { var f = D(m, 1).getDay(); return D(m, 1 + (wd - f + 7) % 7 + 7 * (n - 1)); }, last = function (m, wd) { var e = new Date(y, m, 0); return back(e, (e.getDay() - wd + 7) % 7); };
  var a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), q = h + l - 7 * m + 114, easter = D(Math.floor(q / 31), q % 31 + 1);
  var lunar = { 2027: [2, 6], 2028: [1, 26], 2029: [2, 13], 2030: [2, 3], 2031: [1, 23], 2032: [2, 11], 2033: [1, 31], 2034: [2, 19], 2035: [2, 8], 2036: [1, 28], 2037: [2, 15], 2038: [2, 4], 2039: [1, 24], 2040: [2, 12] }[y];
  var fleet = { 2027: [9, 19, 10, 11] }[y], two = function (k, t) { return [k, back(t, 14), t]; }, mem = last(5, 1);
  var L = [['newyear', D(1, 1), D(1, 2)], lunar && two('lunar', D(lunar[0], lunar[1])), two('love', D(2, 14)), two('clover', D(3, 17)), two('spring', easter), ['memorial', back(mem, 14), mem], two('july4', D(7, 4)), fleet && ['fleet', D(fleet[0], fleet[1]), D(fleet[2], fleet[3])], two('hallow', D(10, 31)), two('veterans', D(11, 11)), two('thanks', nth(11, 4, 4)), ['xmas', D(12, 1), D(12, 25)], ['newyear', D(12, 26), D(12, 31)]].filter(Boolean);
  var today = D(now.getMonth() + 1, now.getDate()), k = '', end = Infinity;
  L.forEach(function (r) { if (today >= r[1] && today <= r[2] && +r[2] < end) { k = r[0]; end = +r[2]; } }); // when two overlap, the one that comes first
  if (ask) k = ask === 'off' ? '' : ask;
  var say = { newyear: 'Happy New Year from San Francisco', lunar: 'Happy Lunar New Year from San Francisco', love: 'Happy Valentine\u2019s Day from San Francisco Bay', clover: 'Happy St. Patrick\u2019s Day from San Francisco', spring: 'Happy Easter from San Francisco Bay', memorial: 'Remembering those who served this Memorial Day', july4: 'Happy Fourth of July from San Francisco Bay', fleet: 'Welcome to Fleet Week and Tech Week in San Francisco', hallow: 'Happy Halloween from San Francisco', veterans: 'Thank you to everyone who served', thanks: 'Happy Thanksgiving from San Francisco Bay', xmas: 'Happy holidays from Ghirardelli Square' };
  if (say[k]) { document.documentElement.dataset.season = k === 'memorial' || k === 'veterans' ? 'flag' : k; document.documentElement.dataset.greeting = say[k]; } else document.documentElement.dataset.season = '';
  if (!k || k === 'fleet') document.documentElement.dataset.jets = '1'; // our jets fly on every day without a holiday look, and in Fleet Week
  return k;
})
