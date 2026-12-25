// The home page: San Francisco by neighborhood (assets/city.js), then the team's sales, the three seller tools, a review,
// buying, and the last part of the scroll ride (assets/ride.js, from Ghirardelli to the Golden Gate) behind About and Contact.
// Called from build.mjs with the pieces every page shares. Views, pins and sale details: data/city-views.json (made by the picture build).
import fs from 'node:fs';
import path from 'node:path';

export default function cityHome(x) {
  const { cfg, root, esc, head, nav, footer, leadForm, formScript, bookingLink, saleGrid, sfPicks, sfSales, sfTotal, shortUsd, vars, pageOn, hoods, sellerReads, faqs, linkPhone, QUOTE, reviews, jsonld, PREVIEW, link, dre } = x;
  const V = JSON.parse(fs.readFileSync(path.join(root, 'data', 'city-views.json'), 'utf8'));
  // Schools and weather for each neighborhood: figures, sources and how to refresh them are in the README, "Schools and weather".
  const INFO = JSON.parse(fs.readFileSync(path.join(root, 'data', 'city-info.json'), 'utf8'));
  const base = PREVIEW ? 'assets/' : '/assets/', DIR = base + V.dir + '/', RIDE = base + x.rideDir + '/';
  const guide = Object.fromEntries(hoods.map(h => [h.meta.slug, h.meta]));
  // Every San Francisco sale in data/minchen-team-sales.tsv has to be on the map and in one neighborhood. The numbers on the page are
  // counted here from that list, so they can't disagree, and a sale without a place stops the build (the live site then stays as it is).
  const key = r => `${r.price ?? r.p}|${r.street ?? r.a}`, spot = V.sales.map(key), at = new Map(sfSales.map((r, i) => [key(r), i])), wrong = [];
  const pins = v => Object.fromEntries(['l', 'p'].map(k => [k, v.pins[k].filter(p => at.has(spot[p[0]])).map(p => [at.get(spot[p[0]]), ...p.slice(1)]).sort((a, b) => a[0] - b[0])]));
  const home = new Map(); V.views.forEach((v, i) => { if (v.ids) for (const k of v.ids) { if (home.has(spot[k])) wrong.push(`${spot[k]} is in two neighborhoods`); home.set(spot[k], i); } });
  const all = V.views.find(v => v.box);
  for (const r of sfSales) { const k = key(r), n = spot.indexOf(k); if (!home.has(k)) wrong.push(`${r.street} ($${r.price}) has no neighborhood`); else for (const q of ['l', 'p']) for (const v of [all, V.views[home.get(k)]]) if (!v.pins[q].some(p => p[0] === n)) wrong.push(`${r.street} ($${r.price}) has no mark in "${v.n}" at ${q === 'l' ? 'laptop' : 'phone'} size`); }
  for (const k of spot) if (!at.has(k)) console.warn(`Map: ${k} is on the map but no longer in data/minchen-team-sales.tsv, so it is left out`);
  for (const v of V.views.slice(1)) if (!v.box && !(INFO[v.s] && INFO[v.s].schools.length === 3)) throw new Error(`data/city-info.json has no schools and weather for ${v.n}`);
  if (wrong.length) throw new Error(`The home page map is missing San Francisco sales. Add each one's place to data/city-views.json (README, "The map of sales"):\n- ${wrong.join('\n- ')}`);
  const views = V.views.map((v, i) => { const { ids, ...o } = v, g = guide[v.s];
    if (i === 0) return { ...o, h: 'Your San Francisco home, positioned to sell.', t: 'See what our team has sold near you, then what your home could bring.' };
    if (v.box) return { ...o, pins: pins(v), ids: sfSales.map((_, k) => k), h: `${sfSales.length} homes sold`, sum: `by the Minchen Team in San Francisco, ${shortUsd(sfTotal)}` };
    return { ...o, info: INFO[v.s], ids: sfSales.map((r, k) => home.get(key(r)) === i ? k : -1).filter(k => k >= 0), ...(v.pins ? { pins: pins(v) } : {}), t: g ? g.intro || '' : '', ...(g ? { g: link(`/neighborhoods/${v.s}/`), gn: v.n.startsWith(g.title) ? g.title : v.n } : {}) }; });
  const sales = sfSales.map(r => ({ p: r.price, a: r.street, v: home.get(key(r)), ...(r.thumb || (PREVIEW && r.photo) ? { t: r.slug } : {}) }));
  const names = views.slice(2).map(v => v.n).sort((a, b) => a.localeCompare(b));
  const rail = views.map((v, i) => `<button type="button" aria-pressed="${i === 0}" style="--o:${i > 1 ? names.indexOf(v.n) + 2 : i}">${esc(i ? v.r || v.n : 'The skyline')}</button>`).join('');
  const data = JSON.stringify({ views, sales }).replace(/</g, '\\u003c');
  const phoneShort = cfg.phone.replace(/^\+1 /, '');
  const extra = `<link rel="preload" as="image" type="image/webp" href="${DIR}l/poster.webp" media="(min-aspect-ratio: 85/100)"><link rel="preload" as="image" type="image/webp" href="${DIR}p/poster.webp" media="(max-aspect-ratio: 85/100)"><link rel="stylesheet" href="/assets/city.css"><style>.c-hero{background-image:url(${DIR}l/poster.webp)}@media(max-aspect-ratio:85/100){.c-hero{background-image:url(${DIR}p/poster.webp)}}#poster{background-image:radial-gradient(farthest-corner,transparent,rgba(0,0,0,.05) 50%,rgba(0,0,0,.21)),url(${RIDE}l/${x.rideFirst.l}.webp)}@media(orientation:portrait){#poster{background-image:radial-gradient(farthest-corner,transparent,rgba(0,0,0,.05) 50%,rgba(0,0,0,.21)),url(${RIDE}p/${x.rideFirst.p}.webp)}}</style>`;
  return `${head({ title: cfg.title, description: cfg.metaDescription || cfg.description, pathName: '/', jsonld, extra }).replace('content="#101312"', 'content="#0b1531"')}
<body class="home city">${PREVIEW ? x.seasonScript.replace('location.search.match', "(location.search+location.hash.replace('#','?season=')).match") : x.seasonScript}${nav('/')}
<main id="content" tabindex="-1">
<section class="c-hero" id="city" data-dir="${DIR}" data-jets="${base}city-jets" data-fine="1" data-sales="${base}sales/thumbs/" aria-label="San Francisco by neighborhood">
<div id="still" hidden></div><canvas id="view" aria-hidden="true"></canvas><div class="c-shade"></div>
<div id="say" class="start" aria-live="polite">${x.seasonNote.replace('=t;', "=t.replace('Ghirardelli Square','San Francisco');")}<h1 id="name">${esc(views[0].h)}</h1><p id="intro">${esc(views[0].t)}</p><p id="sold"></p><p class="c-more"><button type="button" id="all">See all ${sfSales.length} homes on the map</button><button type="button" id="wide">Whole city</button><a id="more" class="info" hidden href="/neighborhoods/">More neighborhood information</a><button type="button" id="facts" class="info" hidden>More neighborhood information</button></p></div>
<svg id="guide" aria-hidden="true" hidden><path d="" fill="none" stroke="#fff" stroke-opacity=".7"/></svg><div id="ring" hidden></div><div id="pins"></div>
<div id="rail" role="group" aria-label="Choose your neighborhood">${rail}</div>
<div id="sale" role="status" hidden></div><div id="homes" role="region" aria-label="Homes sold by the Minchen Team" hidden></div>
<div class="c-foot"><div id="pick"><button type="button" id="prev" aria-label="Previous neighborhood"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5"/></svg></button><button type="button" id="list" aria-expanded="false" aria-controls="rail"><span>Pick a neighborhood</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 14.5 12 8.5l6 6"/></svg></button><button type="button" id="next" aria-label="Next neighborhood"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 5.5 16 12l-6.5 6.5"/></svg></button></div>
<form class="addr-start" id="ask" action="/home-value/"><label class="sr" for="address">Your home's address</label><input id="address" autocomplete="street-address" placeholder="Your home's address"><button class="btn" id="go" type="submit">Get my free valuation</button><a href="/home-value/" hidden>Free home valuation</a></form>
<p>James Rasmussen, ${esc(cfg.brokerage)}. Licensed USCG 100-ton master captain. ${dre}. Sales shown are the Minchen Team's.</p></div>
</section>${PREVIEW ? `
<style>.c-try{margin:0;padding:.7rem clamp(1.25rem,5vw,4rem);background:#050918;color:#c9d0e2;font-size:.85rem;line-height:1.9}.c-try a{color:var(--lamp);margin-left:.8rem;white-space:nowrap}</style><p class="c-try">Only in this preview, see the opening on: <a href="#today">today</a> <a href="#off">an ordinary day, with jets</a> <a href="#newyear">New Year</a></p><script>document.querySelector('.c-try').addEventListener('click',function(e){var a=e.target.closest('a');if(!a)return;e.preventDefault();location.hash=a.getAttribute('href');scrollTo(0,0);location.reload()})</script>` : ''}

<section class="c-band c-proof" id="team-sales"><div class="c-in">
<div class="c-figs"><p><b>${sfSales.length}</b>San Francisco homes sold</p><p><b>${shortUsd(sfTotal)}</b>in San Francisco sales</p><p class="who">Minchen Team at ${esc(cfg.brokerage)}, led by Steven Minchen and Kelly Minchen. The team's combined past sales. James is a member.</p></div>
${saleGrid(sfPicks.slice(0, 6))}
<p class="c-act"><a class="btn ghost" href="#sales-map">See all ${sfSales.length} on the map</a><a class="btn ghost" href="/minchen-team-sales/">See all team sales</a></p></div></section>

<section class="c-band c-sell" id="sell"><div class="c-in"><h2>Know your number before you list</h2>
<div class="c-three">
<a href="/home-value/"><strong>Free valuation</strong><span>What your home is likely worth now, from recent sales near you and a walk-through.</span><em>Start with your address</em></a>
${pageOn('seller-net-sheet') ? `<a href="/seller-net-sheet/"><strong>Your net</strong><span>What you'd walk away with after transfer tax, commission and closing costs.</span><em>Run the numbers</em></a>` : ''}
${pageOn('how-id-sell-your-home') ? `<a href="/how-id-sell-your-home/"><strong>The plan</strong><span>How I'd prepare, price and launch your home, step by step.</span><em>See the plan</em></a>` : ''}
</div>
${sellerReads.length ? `<ul class="c-reads">${sellerReads.map(p => `<li><a href="/blog/${p.meta.slug}/">${esc(p.meta.title)}</a></li>`).join('')}</ul>` : ''}</div></section>

${pageOn('client-reviews') ? `<section class="c-band c-quote" id="reviews"><picture><source media="(max-aspect-ratio: 85/100)" srcset="${DIR}p/quote.webp"><img src="${DIR}l/quote.webp" alt="" width="1600" height="900" loading="lazy" decoding="async"></picture><blockquote><p>${esc(QUOTE)}</p><footer>${esc(reviews[0].name)}. From a longer review. <a href="/client-reviews/">Read all ${reviews.length} reviews</a></footer></blockquote></section>` : ''}

<section class="c-band c-buy" id="neighborhoods"><div class="c-in"><h2>Buying? Know the neighborhood before you fall for the house</h2>
<p class="c-guides">${hoods.map(p => `<a href="/neighborhoods/${p.meta.slug}/">${esc(p.meta.title)}</a>`).join('')}</p>
<p class="c-act"><a class="btn ghost" href="/buy/">How I help buyers</a></p></div></section>

<div class="c-ride" id="ride"><div id="poster" aria-hidden="true"></div><canvas id="scene" aria-hidden="true" data-ride="${RIDE}" data-from="${x.rideFrom}"></canvas>
${x.rideFrom < 0.535 ? `<div class="view" data-view="alcatraz"><p class="c-cap"><b>Alcatraz</b></p></div>
` : ''}<div class="view" data-view="wheel"><p class="c-cap"><b>Fisherman's Wharf</b>The Ferris wheel at sunset.</p></div>
<div class="view" data-view="ghirardelli"><p class="c-cap"><b>Ghirardelli Square</b>Home of my ${esc(cfg.brokerage)} office.</p></div>
<section class="chapter center" id="about"><div class="panel wide xl">
<p class="eyebrow">About James</p><h2>A captain's eye for San Francisco homes.</h2>
<p>I've worked for about 20 years across real estate, vacation rentals, charter operations and technology, and I'm the founder and CEO of The Cool Views. I work with every kind of home in San Francisco. A few kinds get something extra from my background.</p>
<div class="paths">
<a href="/water-view-homes/"><strong>Bay-view homes</strong><span>Which rooms see the water, what could block it later, and how fog, light and wind change it through the day.</span><em>View homes</em></a>
<a href="/rental-property-investors/"><strong>Rental investors</strong><span>What the rules allow at an address first, then what it really costs to run.</span><em>For investors</em></a>
<a href="/boaters-and-marinas/"><strong>Boat owners</strong><span>A home that makes it easy to get on the water, from a 100-ton master captain and sailing instructor.</span><em>For boaters</em></a>
</div>
<a class="btn ghost" href="/about/">More about James</a><p class="small">${esc(cfg.licensedStates)}</p></div></section>
<div class="view" data-view="goldengate" aria-hidden="true"></div>
<section class="chapter center" id="contact"><div class="panel wide xl contact-panel"><div class="contact-cols"><div>
<img class="portrait contact-portrait" src="/assets/james-rasmussen-240.jpg" alt="James Rasmussen, Compass real estate agent, San Francisco" width="240" height="257" loading="lazy" decoding="async">
<p class="eyebrow">Contact</p><h2>Schedule a conversation.</h2>
<p>Buying, selling, or wondering what your home is worth? Tell me a little about it and I'll get back to you to set a time.</p>
${leadForm('conversation')}
<p class="contact-direct"><a class="btn ghost" href="tel:${cfg.phoneHref}">Call ${esc(cfg.phone)}</a><a class="btn ghost" href="mailto:${esc(cfg.email)}">Email James</a>${bookingLink}</p>
<p class="small">${esc(cfg.brokerage)}, ${esc(cfg.officeStreet)}, ${esc(cfg.officeCity)}. Also meeting clients in Oakland.</p></div>
<div id="faq"><h2>Common questions</h2>
${faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${linkPhone(esc(a))}</p></details>`).join('')}</div></div></div></section>
</div>
</main>
<a class="c-bar" id="bar" href="/home-value/" tabindex="-1" aria-hidden="true">Get my free valuation</a>
${footer.replace('</p></footer>', ` The city views on this page are computer-made pictures, not photographs, and the lit neighborhood shapes are approximate. Buildings and streets &copy; <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap contributors</a> and <a href="https://overturemaps.org" rel="noopener">Overture Maps Foundation</a>, ground heights from Terrain Tiles on AWS.</p></footer>`)}
<script type="application/json" id="views">${data}</script>
<script>
{
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('in'); }), { threshold: .12 });
document.querySelectorAll('.panel,.c-band .c-in,.c-quote blockquote,.c-cap').forEach(p => io.observe(p));
const top = document.querySelector('header.top'), bar = document.getElementById('bar'), at = { hero: true, end: false };
const set = () => { const on = !at.hero && !at.end; bar.classList.toggle('on', on); bar.tabIndex = on ? 0 : -1; bar.setAttribute('aria-hidden', !on); };
new IntersectionObserver(es => { at.hero = es[es.length - 1].isIntersecting; set(); }, { rootMargin: '-40% 0px 0px' }).observe(document.getElementById('city'));
new IntersectionObserver(es => { at.end = es[es.length - 1].isIntersecting || es[es.length - 1].boundingClientRect.top < 0; set(); }).observe(document.getElementById('contact'));
addEventListener('scroll', () => top.classList.toggle('solid', scrollY > 80), { passive: true });
}
</script>
<script src="/assets/city.js" defer></script><script src="/assets/ride.js" defer></script>
${formScript}
<noscript><style>.panel,.c-in,.c-quote blockquote,.c-cap{opacity:1!important;transform:none!important}#rail,#pick,#all,#facts{display:none!important}</style></noscript>
</body></html>`;
}
