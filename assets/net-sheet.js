// Seller net sheet (page /seller-net-sheet/). Runs in the visitor's browser only; nothing is sent unless they use the form.
// San Francisco transfer tax: the city's rate for the price tier applies to the WHOLE price, per $500 or portion of $500.
// Rates from sf.gov/transfer-tax, checked Dec 22, 2026. Recheck there before changing.
(function () {
  var TIERS = [
    // [lowest price in tier, rate per $500]
    [25000000, 30.00],
    [10000000, 27.50],
    [5000000, 11.25],
    [1000000, 3.75],
    [250000.01, 3.40],
    [100.01, 2.50]
  ];
  var LINES = [1000000, 5000000, 10000000, 25000000];
  var root = document.getElementById('net-sheet');
  if (!root) return;
  var $ = function (id) { return document.getElementById(id); };
  var num = function (id) { var v = String($(id).value || '').replace(/[^0-9.]/g, ''); return v ? parseFloat(v) : 0; };
  var usd = function (n) { return '$' + Math.round(n).toLocaleString('en-US'); };
  function transferTax(price) {
    for (var i = 0; i < TIERS.length; i++) if (price >= TIERS[i][0]) return { tax: Math.ceil(price / 500) * TIERS[i][1], rate: TIERS[i][1] };
    return { tax: 0, rate: 0 };
  }
  function lineNote(price) {
    for (var i = 0; i < LINES.length; i++) {
      var d = price - LINES[i];
      if (Math.abs(d) <= LINES[i] * 0.03) {
        var below = transferTax(LINES[i] - 1).tax, above = transferTax(LINES[i]).tax;
        return 'Your price is within 3% of the ' + usd(LINES[i]) + ' line. Just under it the transfer tax is about ' + usd(below) + '; at ' + usd(LINES[i]) + ' it is about ' + usd(above) + ', because the higher rate applies to the whole price. It is worth talking through pricing before you list.';
      }
    }
    return '';
  }
  function fmtInput(el) {
    var v = String(el.value || '').replace(/[^0-9]/g, '');
    if (v) el.value = parseInt(v, 10).toLocaleString('en-US');
  }
  function calc() {
    var price = num('ns-price'), payoff = num('ns-payoff'), pct = num('ns-commission'), escrow = num('ns-escrow'), ptax = num('ns-proptax'), other = num('ns-other');
    var sellerPays = $('ns-seller-tt').checked;
    var tt = transferTax(price);
    var tax = sellerPays ? tt.tax : 0;
    var comm = price * pct / 100;
    var costs = tax + comm + escrow + ptax + other;
    var net = price - payoff - costs;
    var rows = [
      ['Sale price', price, false],
      ['Mortgage and line of credit payoff', -payoff, false],
      ['San Francisco transfer tax' + (sellerPays ? (tt.rate ? ' ($' + tt.rate.toFixed(2) + ' per $500 of the whole price)' : '') : ' (buyer pays, per your contract)'), -tax, false],
      ['Commission (' + (pct || 0) + '%)', -comm, false],
      ['Title and escrow fees' + (escrow ? '' : ' (not entered yet)'), -escrow, false],
      ['Prorated property tax' + (ptax ? '' : ' (not entered)'), -ptax, false],
      ['Repairs, credits and other costs', -other, false]
    ];
    var out = rows.map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td>' + (r[1] < 0 ? '- ' + usd(-r[1]) : usd(r[1])) + '</td></tr>'; }).join('');
    out += '<tr class="ns-net"><th scope="row">Estimated net to you</th><td>' + (net < 0 ? '- ' + usd(-net) : usd(net)) + '</td></tr>';
    $('ns-table').innerHTML = out;
    var note = price ? lineNote(price) : '';
    $('ns-line').textContent = note; $('ns-line').hidden = !note;
    $('ns-result').hidden = !price;
    var summary = ['Seller net sheet estimate (from the website)', 'Sale price: ' + usd(price), 'Payoff: ' + usd(payoff), 'Transfer tax: ' + usd(tax) + (sellerPays ? '' : ' (buyer pays)'), 'Commission: ' + (pct || 0) + '% = ' + usd(comm), 'Title and escrow: ' + usd(escrow), 'Prorated property tax: ' + usd(ptax), 'Other costs: ' + usd(other), 'Estimated net: ' + usd(net)].join('\n');
    var hidden = document.querySelector('form.lead input[name="estimate"]');
    if (hidden) hidden.value = price ? summary : '';
  }
  root.querySelectorAll('input').forEach(function (el) {
    el.addEventListener('input', calc);
    if (el.dataset.money !== undefined) el.addEventListener('blur', function () { fmtInput(el); });
  });
  calc();
})();
