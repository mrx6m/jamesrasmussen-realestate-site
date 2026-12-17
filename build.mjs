// Build: node build.mjs  ->  dist/
// Add a blog post: drop a Markdown file in posts/ with front matter (title, description, date, slug, tags).
// Set "draft: true" in front matter to keep a post out of the build.
import fs from 'node:fs';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const cfg = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
if (process.env.SITE_URL) cfg.siteUrl = process.env.SITE_URL; // the live address, e.g. https://name.netlify.app
if (process.env.GOOGLE_MAPS_KEY) cfg.googleMapsKey = process.env.GOOGLE_MAPS_KEY; // set in the host's settings, never committed
const out = path.join(root, 'dist');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const year = new Date().getFullYear();
const abs = p => (cfg.siteUrl ? cfg.siteUrl.replace(/\/$/, '') + p : p);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- tiny markdown ----------
function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, t, u) => {
      const ext = /^https?:/.test(u);
      return `<a href="${u}"${ext ? ' rel="noopener" target="_blank"' : ''}>${t}</a>`;
    });
}
function md(src) {
  const lines = src.split('\n');
  let html = '', list = null, para = [];
  const flushP = () => { if (para.length) { html += `<p>${inline(para.join(' '))}</p>\n`; para = []; } };
  const flushL = () => { if (list) { html += `<${list.t}>${list.items.map(i => `<li>${inline(i)}</li>`).join('')}</${list.t}>\n`; list = null; } };
  for (const raw of lines) {
    const l = raw.trimEnd();
    let m;
    if (!l.trim()) { flushP(); flushL(); continue; }
    if ((m = l.match(/^(#{1,4})\s+(.*)/))) { flushP(); flushL(); const n = m[1].length + 1; html += `<h${n}>${inline(m[2])}</h${n}>\n`; continue; }
    if ((m = l.match(/^[-*]\s+(.*)/))) { flushP(); if (!list || list.t !== 'ul') { flushL(); list = { t: 'ul', items: [] }; } list.items.push(m[1]); continue; }
    if ((m = l.match(/^\d+\.\s+(.*)/))) { flushP(); if (!list || list.t !== 'ol') { flushL(); list = { t: 'ol', items: [] }; } list.items.push(m[1]); continue; }
    flushL(); para.push(l.trim());
  }
  flushP(); flushL();
  return html;
}
function parse(file) {
  const txt = fs.readFileSync(file, 'utf8');
  const m = txt.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta = {};
  if (m) m[1].split('\n').forEach(l => { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
  return { meta, body: m ? m[2] : txt, html: md(m ? m[2] : txt) };
}

// ---------- shared pieces ----------
const dre = cfg.dre ? `CA DRE #${esc(cfg.dre)}` : '<span class="pending">CA DRE # needed</span>';
const officePhone = cfg.officePhone ? `<br>Office: ${esc(cfg.officePhone)}` : ''; // James: no office line on the site (Dec 17)
const nav = `<header class="top"><a class="brand" href="/">James Rasmussen<small><img class="cmp-logo" src="/assets/brand/compass-wordmark.png" alt="Compass" width="458" height="69"><span>San Francisco Bay Area</span></small></a>
<nav class="main" aria-label="Main"><a href="/water-view-homes/">Bay Views</a><a href="/rental-property-investors/">Investors</a><a href="/boaters-and-marinas/">Boaters</a><a href="/minchen-team-sales/">Team Sales</a><a href="/about/">About</a><a href="/blog/">Journal</a><a href="/#contact">Contact</a></nav>
<details class="mnav"><summary>Menu</summary><nav aria-label="Main menu" onclick="if(event.target.closest('a'))this.parentNode.open=false"><a href="/water-view-homes/">Bay Views</a><a href="/rental-property-investors/">Investors</a><a href="/boaters-and-marinas/">Boaters</a><a href="/minchen-team-sales/">Team Sales</a><a href="/about/">About</a><a href="/blog/">Journal</a><a href="/#contact">Contact</a></nav></details></header>`;
const footer = `<footer class="site"><div class="cols">
<div><strong>James Rasmussen</strong><br>Real estate agent, ${esc(cfg.brokerage)}<br>${dre}<br>${esc(cfg.licensedStates)}<br><img class="cmp-logo foot" src="/assets/brand/compass-wordmark.png" alt="Compass" width="458" height="69"></div>
<div><strong>${esc(cfg.brokerage)}, Beach Street office</strong><br>${esc(cfg.officeStreet)}, ${esc(cfg.officeCity)}, ${esc(cfg.officeRegion)} ${esc(cfg.officePostal)}${officePhone}</div>
<div><strong>Contact</strong><br><a href="tel:${cfg.phoneHref}">${esc(cfg.phone)}</a><br><a href="mailto:${esc(cfg.email)}">${esc(cfg.email)}</a></div>
<div><strong>Explore</strong><br><a href="/water-view-homes/">Bay-view homes</a><br><a href="/rental-property-investors/">Rental investors</a><br><a href="/boaters-and-marinas/">Boaters</a><br><a href="/minchen-team-sales/">Minchen Team sales</a><br><a href="/blog/">Journal</a><br><a href="/privacy/">Privacy policy</a></div>
</div>
<p class="legal">James Rasmussen, ${dre}, is a real estate salesperson affiliated with ${esc(cfg.brokerage)}, a licensed real estate broker, and abides by Equal Housing Opportunity laws. Information is deemed reliable but not guaranteed. Articles are general information, not legal, tax or financial advice. &copy; ${year} James Rasmussen.</p></footer>`;

// Google Ads conversion tag: counts calls and emails from people who clicked an ad.
// Ad personalization signals are off, so the tag measures conversions only (no remarketing).
function adsTag() {
  const id = cfg.googleAdsTag, label = cfg.googleAdsContactLabel;
  if (!id || !label) return '';
  return `
<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(id)}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${esc(id)}',{allow_ad_personalization_signals:false});
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="tel:"],a[href^="mailto:"]');if(a){gtag('event','conversion',{send_to:'${esc(id)}/${esc(label)}',event_callback:function(){}});}},true);</script>`;
}

function head({ title, description, pathName, jsonld = [], extra = '', noindex = false }) {
  const canon = (cfg.siteUrl && !noindex) ? `<link rel="canonical" href="${abs(pathName)}">` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">${canon}${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="website"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${abs('/assets/james-rasmussen.jpg')}"><meta property="og:image:width" content="613"><meta property="og:image:height" content="656"><meta property="og:image:alt" content="James Rasmussen, Compass real estate agent, San Francisco"><meta name="twitter:card" content="summary"><meta name="twitter:image" content="${abs('/assets/james-rasmussen.jpg')}">
<meta name="theme-color" content="#101312"><link rel="icon" type="image/png" sizes="32x32" href="/assets/brand/favicon-32.png"><link rel="icon" type="image/png" sizes="64x64" href="/assets/brand/favicon-64.png"><link rel="apple-touch-icon" href="/assets/brand/apple-touch-icon.png">
<link rel="alternate" type="application/rss+xml" title="James Rasmussen - Journal" href="/feed.xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="preload" as="style" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Manrope:wght@400;500;600&display=swap"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Manrope:wght@400;500;600&display=swap" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Manrope:wght@400;500;600&display=swap"></noscript>
<link rel="stylesheet" href="/assets/style.css">
${jsonld.map(j => `<script type="application/ld+json">${JSON.stringify(j)}</script>`).join('\n')}${adsTag()}${extra}</head>`;
}

const agent = {
  '@context': 'https://schema.org', '@type': 'RealEstateAgent', '@id': abs('/#agent'),
  name: 'James Rasmussen', url: abs('/'), image: abs('/assets/james-rasmussen.jpg'), logo: abs('/assets/brand/compass-icon.png'), telephone: cfg.phone, email: cfg.email,
  description: cfg.description,
  address: { '@type': 'PostalAddress', streetAddress: cfg.officeStreet, addressLocality: cfg.officeCity, addressRegion: cfg.officeRegion, postalCode: cfg.officePostal, addressCountry: 'US' },
  areaServed: cfg.areasServed.map(n => ({ '@type': 'Place', name: n })),
  parentOrganization: { '@type': 'Organization', name: cfg.brokerage },
  knowsAbout: ['Water-view and bay-view homes', 'Waterfront homes in Tiburon and Belvedere', 'San Francisco Bay', 'Short-term rental regulations', 'Vacation rental investing', 'Marinas and boat slips', 'Sailing'],
  ...(cfg.dre ? { identifier: { '@type': 'PropertyValue', propertyID: 'California DRE license', value: cfg.dre } } : {})
};
const person = {
  '@context': 'https://schema.org', '@type': 'Person', '@id': abs('/#person'), name: 'James Rasmussen', image: abs('/assets/james-rasmussen.jpg'),
  jobTitle: 'Real estate agent', worksFor: { '@type': 'Organization', name: cfg.brokerage }, telephone: cfg.phone, email: cfg.email,
  homeLocation: { '@type': 'Place', name: 'San Francisco, CA' },
  hasCredential: [
    { '@type': 'EducationalOccupationalCredential', name: 'California real estate salesperson license', credentialCategory: 'license' },
    { '@type': 'EducationalOccupationalCredential', name: 'U.S. Coast Guard 100-ton master captain license', credentialCategory: 'license' },
    { '@type': 'EducationalOccupationalCredential', name: 'NauticEd sailing instructor', credentialCategory: 'certification' }
  ]
};

// ---------- posts ----------
const posts = fs.readdirSync(path.join(root, 'posts')).filter(f => f.endsWith('.md'))
  .map(f => parse(path.join(root, 'posts', f)))
  .filter(p => p.meta.draft !== 'true')
  .sort((a, b) => (b.meta.date || '').localeCompare(a.meta.date || ''));
const fmtDate = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
const card = p => `<a class="post-card" href="/blog/${p.meta.slug}/"><time datetime="${p.meta.date}">${fmtDate(p.meta.date)}</time><strong>${esc(p.meta.title)}</strong><span>${esc(p.meta.description)}</span></a>`;

// PREVIEW=1 rewrites site-root links to relative file links, for hosts that serve files only (private preview pages).
const PREVIEW = process.env.PREVIEW === '1';
function relLink(fromRel, target) {
  let [p, hash] = target.split('#');
  if (p === '' || p.endsWith('/')) p += 'index.html';
  const r = path.posix.relative(path.posix.dirname('/' + fromRel), p) || 'index.html';
  return r + (hash !== undefined ? '#' + hash : '');
}
function write(rel, html) {
  const f = path.join(out, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (PREVIEW && rel.endsWith('.html')) {
    html = html.replace(/(href|src)="(\/[^"]*)"/g, (m, a, u) => `${a}="${relLink(rel, u)}"`);
    if (rel === 'index.html') html = html.replace('</title>', '</title><meta name="claude:search" content="A private preview of a real estate agent website with a cinematic 3D scrolling scene of San Francisco Bay, from golden hour into night. Visitors glide past a suspension bridge, glassy homes along the shore, a lit skyline and sailboats on reflective water while reading about bay-view and waterfront homes, rental investing and homes for boat owners, with a journal and contact details.">');
  }
  fs.writeFileSync(f, html);
}
// Search titles: keep them near 60 characters and never repeat the name.
function pageTitle(m) {
  if (m.seoTitle) return m.seoTitle;
  if (m.title.includes('James Rasmussen')) return `${m.title} | Compass, San Francisco`;
  return m.title.length > 52 ? m.title : `${m.title} | James Rasmussen`;
}
function articlePage({ title, description, pathName, crumbs, body, jsonld, noindex }) {
  return `${head({ title, description, pathName, jsonld, noindex })}<body class="page">${nav}<main class="article">${crumbs}${body}</main>${footer}</body></html>`;
}
const urls = ['/'];

for (const p of posts) {
  const pathName = `/blog/${p.meta.slug}/`;
  urls.push(pathName);
  const ld = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.meta.title, description: p.meta.description, datePublished: p.meta.date, dateModified: p.meta.date, author: { '@id': abs('/#person'), '@type': 'Person', name: 'James Rasmussen' }, mainEntityOfPage: abs(pathName), keywords: p.meta.tags || '' };
  write(`blog/${p.meta.slug}/index.html`, articlePage({
    title: pageTitle(p.meta), description: p.meta.description, pathName, jsonld: [ld],
    crumbs: `<div class="crumbs"><a href="/">Home</a> / <a href="/blog/">Journal</a></div>`,
    body: `<article><h1>${esc(p.meta.title)}</h1><p class="meta">By James Rasmussen, ${esc(cfg.brokerage)} - <time datetime="${p.meta.date}">${fmtDate(p.meta.date)}</time></p>${p.html}</article>`
  }));
}
urls.push('/blog/');
write('blog/index.html', articlePage({
  title: 'Journal | James Rasmussen, Bay Area real estate', description: 'Articles on Bay Area water-view and waterfront homes, rental property investing and buying a home as a boat owner.', pathName: '/blog/',
  jsonld: [{ '@context': 'https://schema.org', '@type': 'Blog', name: 'James Rasmussen - Journal', author: { '@id': abs('/#person') } }],
  crumbs: `<div class="crumbs"><a href="/">Home</a></div>`,
  body: `<h1>Journal</h1><p>Notes on bay-view and waterfront homes, rental investing and life on San Francisco Bay.</p><div class="posts">${posts.map(card).join('')}</div>`
}));

// ---------- niche pages ----------
const pages = fs.readdirSync(path.join(root, 'pages')).filter(f => f.endsWith('.md')).map(f => parse(path.join(root, 'pages', f)));
for (const p of pages) {
  const pathName = `/${p.meta.slug}/`;
  urls.push(pathName);
  write(`${p.meta.slug}/index.html`, articlePage({
    title: pageTitle(p.meta), description: p.meta.description, pathName,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: p.meta.title, description: p.meta.description, about: { '@id': abs('/#agent') } }, p.meta.slug === 'about' ? person : agent],
    crumbs: `<div class="crumbs"><a href="/">Home</a></div>`,
    body: `<h1>${esc(p.meta.title)}</h1>${p.html}`
  }));
}

let teamSales = [];
// ---------- Minchen Team sales ----------
// Data: data/minchen-team-sales.tsv (price TAB full address), taken from the past-sales lists on
// Steven Minchen's and Kelly Minchen's Compass profiles, with duplicates removed (Dec 17, 2026).
// These are TEAM sales. Never present them as James's own sales, and don't say which side the team represented.
// Photos go in assets/sales/ (hosted here, never hotlinked). Thumbnails: assets/sales/thumbs/<slug>.jpg, 480x320, slug = street
// lowercased with non-letters/digits as hyphens. James (Dec 17): use the Compass listing photo for sales listed by Compass,
// Coldwell Banker or Sotheby's International Realty. Sales listed by other brokerages stay text only.
{
  const rows = fs.readFileSync(path.join(root, 'data', 'minchen-team-sales.tsv'), 'utf8').trim().split('\n').map(l => {
    const [price, addr] = l.split('\t');
    const m = addr.match(/^(.*),\s*([^,]+),\s*CA\s*\d{5}$/);
    const street = m ? m[1] : addr;
    const slug = street.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const thumb = fs.existsSync(path.join(root, 'assets', 'sales', 'thumbs', slug + '.jpg')) ? `/assets/sales/thumbs/${slug}.jpg` : '';
    return { price: +price, street, city: m ? m[2].trim() : 'Other', thumb };
  });
  teamSales = rows;
  const th = r => r.thumb ? `<img src="${r.thumb}" alt="${esc(r.street)}, ${esc(r.city)}" width="96" height="64" loading="lazy" decoding="async">` : '';
  const usd = n => '$' + n.toLocaleString('en-US');
  const short = n => n >= 1e6 ? '$' + (n / 1e6).toFixed(n >= 1e8 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : usd(n);
  const total = rows.reduce((a, r) => a + r.price, 0);
  const top = rows.reduce((a, r) => (r.price > a.price ? r : a), rows[0]);
  const byCity = {};
  for (const r of rows) (byCity[r.city] ||= []).push(r);
  const cities = Object.entries(byCity).map(([city, list]) => ({ city, list: list.sort((a, b) => b.price - a.price), sum: list.reduce((a, r) => a + r.price, 0) }))
    .sort((a, b) => b.list.length - a.list.length || b.sum - a.sum);
  const featured = [
    { img: '/assets/sales/morgan-territory-livermore.jpg', alt: 'Hillside estate at 7031-7033 Morgan Territory Road, Livermore', street: '7031-7033 Morgan Territory Road', city: 'Livermore', price: 6750000, note: 'Closed July 2026' }
  ];
  const topSales = [...rows].sort((a, b) => b.price - a.price).slice(0, 8);
  const pathName = '/minchen-team-sales/';
  urls.push(pathName);
  pages.push({ meta: { title: 'Minchen Team sales', slug: 'minchen-team-sales', description: 'Past home sales of the Minchen Team, Steven Minchen and Kelly Minchen, across San Francisco and the East Bay. James Rasmussen is a member of the team.' } });
  const body = `<h1>Past Minchen Team sales</h1>
<div class="stats"><div><strong>${rows.length}</strong><span>homes sold</span></div><div><strong>${short(total)}</strong><span>in total sales</span></div><div><strong>${short(top.price)}</strong><span>top sale</span></div><div><strong>${cities.length}</strong><span>cities</span></div></div>
<h2>Featured</h2>
<div class="sale-feature">${featured.map(f => `<figure><img src="${f.img}" alt="${esc(f.alt)}" width="900" height="412" loading="lazy"><figcaption><strong>${esc(f.street)}, ${esc(f.city)}</strong><span>${usd(f.price)} - ${esc(f.note)}</span></figcaption></figure>`).join('')}</div>
<h2>Top sales</h2>
<ol class="sale-top">${topSales.map(r => `<li>${th(r)}<span>${esc(r.street)}, ${esc(r.city)}</span><b>${usd(r.price)}</b></li>`).join('')}</ol>
<h2>All sales by area</h2>
${cities.map(c => `<details class="sale-city"${c.list.length >= 20 ? ' open' : ''}><summary>${esc(c.city)} <small>${c.list.length} ${c.list.length === 1 ? 'sale' : 'sales'} - ${short(c.sum)}</small></summary><ul class="sale-list">${c.list.map(r => `<li>${th(r)}<span>${esc(r.street)}</span><b>${usd(r.price)}</b></li>`).join('')}</ul></details>`).join('\n')}
<p class="small">Thinking about buying or selling? Call or text <a href="tel:${cfg.phoneHref}">${esc(cfg.phone)}</a> or email <a href="mailto:${esc(cfg.email)}">${esc(cfg.email)}</a>.</p>`;
  write('minchen-team-sales/index.html', articlePage({
    title: 'Minchen Team sales | James Rasmussen, Compass', description: pages[pages.length - 1].meta.description, pathName,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: 'Minchen Team sales', description: pages[pages.length - 1].meta.description, about: { '@id': abs('/#agent') } }],
    crumbs: `<div class="crumbs"><a href="/">Home</a></div>`, body
  }));
}

// ---------- privacy ----------
urls.push('/privacy/');
write('privacy/index.html', articlePage({
  title: 'Privacy policy | James Rasmussen', description: 'How this website handles your information.', pathName: '/privacy/',
  crumbs: `<div class="crumbs"><a href="/">Home</a></div>`,
  body: `<h1>Privacy policy</h1><p class="meta">Last updated ${fmtDate(new Date().toISOString().slice(0, 10))}</p>
<p>This website is run by James Rasmussen, a real estate salesperson affiliated with ${esc(cfg.brokerage)}. It has no sign-up forms.${cfg.googleAdsTag ? '' : ' It sets no advertising or tracking cookies.'}</p>${cfg.googleAdsTag ? `
<h2>Google Ads measurement</h2><p>We run Google search ads. When you arrive from one of our ads, Google sets a cookie so we can count whether you then tapped to call or email. We turned off ad personalization for this tag, so we don't use it to show you ads elsewhere. You can manage Google's ad settings at <a href="https://adssettings.google.com">adssettings.google.com</a>.</p>` : ''}
<h2>What we collect</h2><p>If you call or email, we receive the information you choose to send, such as your name, phone number, email address and what you're looking for. We use it only to respond to you and to help with your real estate needs.</p>
<p>Our hosting provider keeps standard server logs (such as IP address, browser type and pages requested) to run and protect the site. Fonts and scripts may load from a public content delivery network, which can see your IP address.</p>
<h2>What we don't do</h2><p>We don't sell or share your personal information for advertising.</p>
<h2>Your choices</h2><p>California residents can ask what personal information we hold about them and ask us to delete it. Email <a href="mailto:${esc(cfg.email)}">${esc(cfg.email)}</a> or call <a href="tel:${cfg.phoneHref}">${esc(cfg.phone)}</a>.</p>
<h2>Changes</h2><p>We'll post any changes to this policy on this page.</p>`
}));

// ---------- home ----------
const faqs = [
  ['Who is a San Francisco realtor who understands water-view homes and boats?', 'James Rasmussen is a real estate agent with Compass in San Francisco who is also a U.S. Coast Guard licensed 100-ton master captain and a NauticEd sailing instructor. He helps clients buy and sell homes with views of the water and the bay, true waterfront homes in places like Tiburon and Belvedere, and homes for boat owners around San Francisco Bay.'],
  ['Are there waterfront homes in San Francisco?', 'Very few homes in San Francisco sit right on the water, so most buyers who want to live by the bay look at homes with water or bay views. True waterfront homes, some with private docks, are found in places like Tiburon and Belvedere, with smaller pockets elsewhere around the bay.'],
  ['Can I buy a home in San Francisco to use as an Airbnb?', 'Usually not as a pure investment. San Francisco requires a short-term rental host to live in the unit as their permanent residence (the city describes this as at least 275 nights a year) and to register with the Office of Short-Term Rentals, with a limit of 90 unhosted nights a year. James checks the rules for each address with investors before an offer.'],
  ['Does James Rasmussen work with rental property investors?', 'Yes. James has close to 20 years of experience across real estate, vacation rentals and charter operations, and helps investors compare short-term, mid-term and long-term rental options that the local rules allow.'],
  ['What areas does James Rasmussen serve?', 'San Francisco, Oakland, Alameda, Sausalito, Tiburon, Belvedere, San Rafael and the Marin shoreline, and the wider San Francisco Bay Area.'],
  ['How do I contact James Rasmussen?', `Call or text ${cfg.phone} or email ${cfg.email}.`]
];
const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
const importMap = `<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script><link rel="modulepreload" href="https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js" crossorigin><link rel="modulepreload" href="/assets/scene.js"><link rel="modulepreload" href="/assets/bay-world.js">`;
const home = `${head({ title: cfg.title, description: cfg.metaDescription || cfg.description, pathName: '/', jsonld: [agent, person, faqLd], extra: importMap })}
<body class="home"><div class="progress" id="progress"></div><canvas id="scene" aria-hidden="true"${cfg.googleMapsKey ? ` data-gkey="${esc(cfg.googleMapsKey)}"` : ''}></canvas><div class="loader" aria-hidden="true"></div>${nav}
<main>
<section class="chapter center hero" id="top"><div class="panel in">
<img class="portrait hero-portrait" src="/assets/james-rasmussen-240.jpg" alt="James Rasmussen, Compass real estate agent, San Francisco" width="240" height="257" fetchpriority="high">
<p class="eyebrow">San Francisco Bay Area real estate</p>
<h1>Real estate,<br><em>from the water up.</em></h1>
<p class="lede">I'm James Rasmussen, a real estate agent with ${esc(cfg.brokerage)}'s San Francisco Beach Street office at Ghirardelli Square. I'm also a licensed USCG 100-Ton Master Captain and a vacation rental operator. I help people buy and sell homes in the Bay Area, and I have a passion for architecture with views of the water and the bay. From downtown to Tiburon, Belvedere and the East Bay, I can help with homes and rental properties built around life on the bay.</p>
<a class="btn" href="#contact">Speak with James</a><a class="btn ghost" href="/blog/">Read the journal</a>
<ul class="creds"><li>${esc(cfg.brokerage)} agent, San Francisco</li>${cfg.dre ? `<li>CA DRE #${esc(cfg.dre)}</li>` : ''}<li>USCG 100-ton master captain</li><li>NauticEd sailing instructor</li><li>Vacation rental operator</li></ul>
<p class="scroll-cue">Scroll to sail in</p></div></section>

<section class="chapter" id="views"><div class="panel">
<p class="eyebrow">Water-view and bay-view homes</p><h2>The view sells it. Know what you're buying.</h2>
<p>Around San Francisco, living by the water usually means living with a view of it. I look at a view home the way a captain reads the bay: which rooms see the water, what could block it later, and how fog, light and wind change it through the day.</p>
<ul><li>Which rooms see the water, and what protects that view</li><li>Fog, light and afternoon wind, seen at more than one time of day</li><li>True waterfront in Tiburon and Belvedere: docks, seawalls, flood risk and permits</li></ul>
<a class="btn ghost" href="/water-view-homes/">Bay-view homes</a></div></section>

<section class="chapter right" id="investors"><div class="panel">
<p class="eyebrow">Rental property investors</p><h2>Run the numbers like an operator.</h2>
<p>I've operated vacation rentals and charters for years, so I start with what the rules allow for an address, then what it really costs to run. In San Francisco, for example, short-term rental hosts must live in the unit and register with the city.</p>
<ul><li>Short-term, 30-day-plus or long-term: what the rules permit</li><li>Furnishing, turnover, insurance and platform costs</li><li>Honest calls when a property doesn't work as a rental</li></ul>
<a class="btn ghost" href="/rental-property-investors/">For investors</a></div></section>

<section class="chapter" id="boaters"><div class="panel">
<p class="eyebrow">Boat owners and sailors</p><h2>A home that fits your boat.</h2>
<p>I'm a U.S. Coast Guard licensed 100-ton master captain and a NauticEd sailing instructor. If the boat is part of how you live, I'll help you find a home that makes it easy to get on the water.</p>
<ul><li>Time from your door to past the breakwater</li><li>Slip availability, waitlists and marina conditions</li><li>Sheltered harbors versus windy ones</li></ul>
<a class="btn ghost" href="/boaters-and-marinas/">For boaters</a></div></section>

<section class="chapter right" id="about"><div class="panel">
<p class="eyebrow">About James</p><h2>Twenty years on land and water.</h2>
<p>I've worked for about 20 years across real estate, vacation rentals, charter operations and technology. I'm the founder and CEO of The Cool Views, and I sell homes in the Bay Area with ${esc(cfg.brokerage)}. ${esc(cfg.licensedStates)}</p>
<a class="btn ghost" href="/about/">More about James</a></div></section>

<section class="chapter center" id="team-sales"><div class="panel wide">
<p class="eyebrow">Minchen Team</p><h2>Past Minchen Team sales</h2>
<div class="sale-strip">${teamSales.filter(r => r.thumb).sort((a, b) => b.price - a.price).slice(0, 14).map(r => `<a href="/minchen-team-sales/"><img src="${r.thumb}" alt="${esc(r.street)}, ${esc(r.city)}" width="240" height="160" loading="lazy" decoding="async"><b>$${r.price.toLocaleString('en-US')}</b><span>${esc(r.street)}, ${esc(r.city)}</span></a>`).join('')}</div>
<a class="btn ghost" href="/minchen-team-sales/">See all team sales</a></div></section>

<section class="chapter center" id="journal"><div class="panel wide">
<p class="eyebrow">Journal</p><h2>Latest articles</h2>
<div class="posts">${posts.slice(0, 3).map(card).join('')}</div>
<a class="btn ghost" href="/blog/">All articles</a></div></section>

<section class="chapter" id="faq"><div class="panel wide">
<p class="eyebrow">Questions</p><h2>Common questions</h2>
${faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div></section>

<section class="chapter center" id="contact"><div class="panel">
<img class="portrait contact-portrait" src="/assets/james-rasmussen-240.jpg" alt="James Rasmussen, Compass real estate agent, San Francisco" width="240" height="257" loading="lazy" decoding="async">
<p class="eyebrow">Contact</p><h2>Let's talk about your move.</h2>
<p>Buying on the water, investing in a rental or looking for a home near your boat? Call, text or email me directly.</p>
<a class="btn" href="tel:${cfg.phoneHref}">Call ${esc(cfg.phone)}</a><a class="btn ghost" href="mailto:${esc(cfg.email)}">Email James</a>
<p class="small">${esc(cfg.brokerage)}, ${esc(cfg.officeStreet)}, ${esc(cfg.officeCity)}. Also meeting clients in Oakland.</p></div></section>
</main>${footer}
<script>
{
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('in'); }), { threshold: .2 });
document.querySelectorAll('.panel').forEach(p => io.observe(p));
const bar = document.getElementById('progress'), head = document.querySelector('header.top');
addEventListener('scroll', () => { const m = document.documentElement.scrollHeight - innerHeight; bar.style.width = (m > 0 ? scrollY / m * 100 : 0) + '%'; head.classList.toggle('solid', scrollY > 80); }, { passive: true });
setTimeout(() => document.documentElement.classList.add('webgl-ready'), 6000);
}
</script>
${cfg.googleMapsKey ? `<script type="module">import(location.search.includes('classic') ? '/assets/scene.js' : '/assets/scene-google.js');</script>` : '<script type="module" src="/assets/scene.js"></script>'}
<noscript><style>.panel{opacity:1;transform:none}.loader{display:none}</style></noscript>
</body></html>`;
write('index.html', home);

// ---------- 404, assets, sitemap, robots, feed, llms.txt ----------
write('404.html', articlePage({ title: 'Page not found | James Rasmussen', description: 'Page not found.', pathName: '/404', crumbs: '', body: '<h1>Page not found</h1><p>Head back to the <a href="/">home page</a> or the <a href="/blog/">journal</a>.</p>', noindex: true }));
fs.cpSync(path.join(root, 'assets'), path.join(out, 'assets'), { recursive: true });
if (cfg.siteUrl) {
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${abs(u)}</loc></url>`).join('')}</urlset>`);
  write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${abs('/sitemap.xml')}\n`);
} else {
  write('robots.txt', 'User-agent: *\nAllow: /\n');
}
write('feed.xml', `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>James Rasmussen - Journal</title><link>${abs('/blog/')}</link><description>Bay Area water-view and waterfront homes, investing and boating real estate notes.</description>${posts.map(p => `<item><title>${esc(p.meta.title)}</title><link>${abs('/blog/' + p.meta.slug + '/')}</link><guid>${abs('/blog/' + p.meta.slug + '/')}</guid><pubDate>${new Date(p.meta.date + 'T16:00:00Z').toUTCString()}</pubDate><description>${esc(p.meta.description)}</description></item>`).join('')}</channel></rss>`);
write('llms.txt', `# James Rasmussen - San Francisco Bay Area real estate\n\n> ${cfg.description}\n\n- Brokerage: ${cfg.brokerage}\n${cfg.dre ? `- California DRE license: #${cfg.dre}\n` : ''}- ${cfg.licensedStates}\n- Credentials: USCG 100-ton master captain; NauticEd sailing instructor; vacation rental operator\n- Areas: ${cfg.areasServed.join(', ')}\n- Contact: ${cfg.phone}, ${cfg.email}\n\n## Pages\n${pages.map(p => `- [${p.meta.title}](${abs('/' + p.meta.slug + '/')}): ${p.meta.description}`).join('\n')}\n\n## Journal\n${posts.map(p => `- [${p.meta.title}](${abs('/blog/' + p.meta.slug + '/')}): ${p.meta.description}`).join('\n')}\n`);
if (!cfg.dre) console.warn('WARNING: DRE license number missing in config.json - required before going live.');
console.log(`Built ${urls.length} pages, ${posts.length} posts -> dist/`);
