// Lead forms: post to Netlify Forms; if that fails (form detection off, offline, or the private preview),
// open the visitor's email app addressed to James with everything they typed, so no inquiry is lost.
(function () {
  var LABELS = { name: 'Name', email: 'Email', phone: 'Phone', address: 'Property address', home_type: 'Type of home', timing: 'Thinking of selling', topic: 'I am', best_time: 'Best times to talk', property: 'Property', estimate: 'Estimate', message: 'Message' };
  function conv(f) { if (window.gtag && f.dataset.conv) window.gtag('event', 'conversion', { send_to: f.dataset.conv }); }
  document.querySelectorAll('form.lead').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var data = new FormData(f), done = f.querySelector('.form-done'), btn = f.querySelector('button[type=submit]');
      if (String(data.get('bot-field') || '')) return;
      var lines = [];
      data.forEach(function (v, k) { if (LABELS[k] && String(v).trim()) lines.push(LABELS[k] + ': ' + v); });
      var subject = f.dataset.subject + (data.get('address') ? ' - ' + data.get('address') : '');
      var mail = 'mailto:' + f.dataset.to + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\n'));
      function fallback() {
        done.innerHTML = 'Your email app should open with your details filled in. Just press send. If it doesn\'t open, email <a href="mailto:' + f.dataset.to + '">' + f.dataset.to + '</a>.';
        done.hidden = false; conv(f); window.location.href = mail;
      }
      if (f.dataset.mode !== 'netlify' || location.protocol === 'file:') return fallback();
      btn.disabled = true;
      fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString() })
        .then(function (r) {
          if (!r.ok) throw new Error('form');
          f.reset(); done.textContent = 'Thank you. James has your message and will get back to you soon.'; done.hidden = false; conv(f);
        })
        .catch(fallback)
        .then(function () { btn.disabled = false; });
    });
  });
})();
