// Lead forms: post to Netlify Forms; if that fails (form detection off, offline, or the private preview),
// open the visitor's email app addressed to James with everything they typed, so no inquiry is lost.
(function () {
  var LABELS = { name: 'Name', email: 'Email', phone: 'Phone', address: 'Property address', home_type: 'Type of home', timing: 'Thinking of selling', topic: 'I am', best_time: 'Best times to talk', property: 'Property', estimate: 'Estimate', message: 'Message' };
  var KEY = 'jr-address';
  function conv(f) { if (window.gtag && f.dataset.conv) window.gtag('event', 'conversion', { send_to: f.dataset.conv }); }

  // Address box on the home page: the address goes to the valuation page through this browser's own session storage, never in the link.
  document.querySelectorAll('form.addr-start').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = f.querySelector('input').value.trim();
      try { if (v) sessionStorage.setItem(KEY, v); } catch (err) { /* storage off: they type it again on the next page */ }
      location.href = f.querySelector('a').href;
    });
  });

  // Seller ad page: the address first, then how to reach them. Without this script the whole short form shows at once.
  document.querySelectorAll('form.lead.steps').forEach(function (f) {
    var addr = f.querySelector('[name=address]'), next = f.querySelector('.next'), who = f.querySelector('.step-for'), one = f.querySelector('.step-1'), two = f.querySelector('.step-2');
    function show(second) {
      one.hidden = second; two.hidden = !second;
      if (second) { who.hidden = false; who.querySelector('strong').textContent = addr.value.trim(); f.querySelector('[name=name]').focus({ preventScroll: true }); }
    }
    function go() { if (!addr.value.trim()) addr.value = ''; if (addr.reportValidity()) show(true); }
    next.hidden = false; two.hidden = true;
    next.addEventListener('click', go);
    addr.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } });
    who.querySelector('button').addEventListener('click', function () { show(false); addr.focus(); });
    var saved = '';
    try { saved = sessionStorage.getItem(KEY) || ''; sessionStorage.removeItem(KEY); } catch (err) { /* storage off */ }
    if (saved) { addr.value = saved; show(true); }
  });

  document.querySelectorAll('form.lead').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var data = new FormData(f), done = f.querySelector('.form-done'), btn = f.querySelector('button[type=submit]');
      if (String(data.get('bot-field') || '')) return;
      var lines = [];
      data.forEach(function (v, k) { if (LABELS[k] && String(v).trim()) lines.push(LABELS[k] + ': ' + v); });
      var subject = f.dataset.subject + (data.get('address') ? ' - ' + data.get('address') : '');
      var mail = 'mailto:' + f.dataset.to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\n'));
      // Not counted as an ad lead: nothing has been sent until they press send in their own email app.
      function fallback() {
        done.innerHTML = 'Your email app should open with your details filled in. Just press send. If it doesn\'t open, email <a href="mailto:' + f.dataset.to + '">' + f.dataset.to + '</a>.';
        done.hidden = false; window.location.href = mail;
      }
      if (f.dataset.mode !== 'netlify' || location.protocol === 'file:') return fallback();
      btn.disabled = true;
      fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString() })
        .then(function (r) {
          if (!r.ok) throw new Error('form');
          f.reset(); done.textContent = 'Thank you. James has your message and will get back to you soon.'; done.hidden = false; conv(f);
          if (f.classList.contains('steps')) f.classList.add('sent');
        })
        .catch(fallback)
        .then(function () { btn.disabled = false; });
    });
  });
})();
