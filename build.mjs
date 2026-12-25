// Build: node build.mjs  ->  dist/
// Add a blog post: drop a Markdown file in posts/ with front matter (title, description, date, slug, tags).
// Set "draft: true" in front matter to keep a post out of the build.
import fs from 'node:fs';
import cityHome from './home-city.mjs';
import path from 'node:path';
import crypto from 'node:crypto';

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
// James's number in page and post text becomes a tap-to-call link (not inside an existing link).
const linkPhone = h => h.split(esc(cfg.phone)).join(`<a href="tel:${cfg.phoneHref}">${esc(cfg.phone)}</a>`);
function inline(s) {
  return linkPhone(esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, t, u) => {
      const ext = /^https?:/.test(u);
      return `<a href="${u}"${ext ? ' rel="noopener" target="_blank"' : ''}>${t}</a>`;
    }));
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
    if ((m = l.match(/^(#{1,4})\s+(.*)/))) { flushP(); flushL(); const n = Math.max(2, m[1].length); html += `<h${n}>${inline(m[2])}</h${n}>\n`; continue; }
    if ((m = l.match(/^[-*]\s+(.*)/))) { flushP(); if (!list || list.t !== 'ul') { flushL(); list = { t: 'ul', items: [] }; } list.items.push(m[1]); continue; }
    if ((m = l.match(/^\d+\.\s+(.*)/))) { flushP(); if (!list || list.t !== 'ol') { flushL(); list = { t: 'ol', items: [] }; } list.items.push(m[1]); continue; }
    flushL(); para.push(l.trim());
  }
  flushP(); flushL();
  return html;
}
// {{name}} in page or post text is replaced with vars[name] (team totals and contact details), so figures stay in step with the data.
const vars = {};
function parse(file) {
  const txt = fs.readFileSync(file, 'utf8').replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
  const m = txt.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta = {};
  if (m) m[1].split('\n').forEach(l => { const i = l.indexOf(':'); if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
  return { meta, body: m ? m[2] : txt, html: md(m ? m[2] : txt) };
}

// ---------- data used on many pages ----------
// PREVIEW=1 rewrites site-root links to relative file links, for hosts that serve files only (private preview pages).
const PREVIEW = process.env.PREVIEW === '1';
// Minchen Team sales (data/minchen-team-sales.tsv). Always credited to the team, never to James alone.
// Photos left out because they show an empty room, a park, a bridge or heavy clutter instead of the home; the sale stays, as text.
const WEAK_THUMBS = new Set(['403-main-street-unit-411', '601-van-ness-avenue-unit-201', '75-zampa-lane-unit-3', '50-jerrold-avenue-unit-412', '545-silver-lake-drive', '848-55th-street', '551-oakshire-place']);
const teamSales = fs.readFileSync(path.join(root, 'data', 'minchen-team-sales.tsv'), 'utf8').trim().split('\n').map(l => {
  const [price, addr] = l.split('\t');
  const m = addr.match(/^(.*),\s*([^,]+),\s*CA\s*(\d{5})$/);
  const street = m ? m[1] : addr;
  const slug = street.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const thumb = !WEAK_THUMBS.has(slug) && fs.existsSync(path.join(root, 'assets', 'sales', 'thumbs', slug + '.jpg')) ? `/assets/sales/thumbs/${slug}.jpg` : '';
  return { price: +price, street, city: m ? m[2].trim() : 'Other', zip: m ? m[3] : '', slug, thumb };
});
const teamTotal = teamSales.reduce((a, r) => a + r.price, 0);
const sfSales = teamSales.filter(r => r.city === 'San Francisco').sort((a, b) => b.price - a.price);
// San Francisco photos shown first on the home page, the seller ad page and the team sales page: clean pictures of the home itself.
const SF_PICKS = ['1446-francisco-street', '2615-2623-pacific-avenue-unit-2617', '3623-buchanan-street', '2021-webster-street', '1190-sacramento-street-unit-10', '221-benton-avenue', '1150-lombard-street-unit-8', '284-mallorca-way', '838-church-street'];
if (PREVIEW) for (const r of teamSales) r.photo = r.thumb; // the map keeps them all
if (PREVIEW) for (const r of teamSales) if (!SF_PICKS.includes(r.slug)) r.thumb = ''; // the private preview carries only these photos
const sfPicks = SF_PICKS.map(k => sfSales.find(r => r.slug === k && r.thumb)).filter(Boolean);
const saleGrid = (list, link = true) => `<div class="sale-grid">${list.map(r => { const t = `<img src="${r.thumb}" alt="${esc(r.street)}, ${esc(r.city)}" width="480" height="320" loading="lazy" decoding="async"><b>$${r.price.toLocaleString('en-US')}</b><span>${esc(r.street)}</span>`; return link ? `<a href="/minchen-team-sales/">${t}</a>` : `<figure>${t}</figure>`; }).join('')}</div>`;
const sfTotal = sfSales.reduce((a, r) => a + r.price, 0);
const shortUsd = n => n >= 1e6 ? '$' + (n / 1e6).toFixed(n >= 1e8 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : '$' + n.toLocaleString('en-US');
Object.assign(vars, {
  teamCount: String(teamSales.length), teamTotal: shortUsd(teamTotal),
  teamCountPlus: Math.floor(teamSales.length / 100) * 100 + '+', // 202 -> "200+"
  teamTotalPlus: '$' + Math.floor(teamTotal / 1e6) + 'M+',        // $265.7M -> "$265M+"
  sfCount: String(sfSales.length), sfTotal: shortUsd(sfTotal),    // the team's San Francisco sales
  phone: cfg.phone, email: cfg.email, dre: cfg.dre
});
// Neighborhood guides (neighborhoods/*.md) and featured properties (features/*.md). Files starting with _ are templates.
// "draft: true" keeps a file out of the live build; the private preview shows it with a draft banner so James can review it.
const readMd = dir => fs.existsSync(path.join(root, dir)) ? fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith('.md') && !f.startsWith('_')).map(f => { const p = parse(path.join(root, dir, f)); p.meta.slug = p.meta.slug || f.replace(/\.md$/, ''); return p; }) : [];
const hoods = readMd('neighborhoods').filter(p => p.meta.draft !== 'true' || PREVIEW).sort((a, b) => (+a.meta.order || 99) - (+b.meta.order || 99));
const features = readMd('features').filter(p => p.meta.draft !== 'true' || PREVIEW).sort((a, b) => (b.meta.date || '').localeCompare(a.meta.date || ''));
vars.hoodsNote = hoods.length ? 'The [neighborhood guides](/neighborhoods/) are a good place to start.' : '';
const featureHub = features.length > 0 || PREVIEW; // the hub goes live once the first real property is published
const draftBanner = m => m.draft === 'true' ? '<p class="draft-banner">Draft for James to review. Not on the live site.</p>' : '';

// ---------- shared pieces ----------
const dre = cfg.dre ? `CA DRE #${esc(cfg.dre)}` : '<span class="pending">CA DRE # needed</span>';
const officePhone = cfg.officePhone ? `<br>Office: ${esc(cfg.officePhone)}` : ''; // James: no office line on the site (Dec 17)
// Main menu: San Francisco buying and selling first; the specialties (views, investors, boaters) sit in the phone menu and footer.
// Home lookup (pages/whats-that-home-worth.md) sits right after Sell once it's built (James, Dec 22: "Put a link to it in the menu").
const homeScanBuilt = (() => { const f = path.join(root, 'pages', 'whats-that-home-worth.md'); return fs.existsSync(f) && (parse(f).meta.draft !== 'true' || PREVIEW); })();
const navLinks = [['/sell/', 'Sell'], ...(homeScanBuilt ? [['/whats-that-home-worth/', "What's It Worth?"]] : []), ['/buy/', 'Buy'], ['/minchen-team-sales/', 'Team Sales'], ['/about/', 'About'], ['/#contact', 'Contact']];
// Second tier: phone menu (under the main links) and footer only, so the main menu stays short (review of Dec 23, James: "Build all four").
const moreLinks = [...(hoods.length ? [['/neighborhoods/', 'Neighborhood guides']] : []), ...(featureHub ? [['/featured-properties/', 'Featured properties']] : []), ['/blog/', 'Journal']];
// Compass Sports and Entertainment hub (pages/sports-and-entertainment.md) joins the Specialties links once it's built.
const seHubBuilt = (() => { const f = path.join(root, 'pages', 'sports-and-entertainment.md'); return fs.existsSync(f) && (parse(f).meta.draft !== 'true' || PREVIEW); })();
const specialtyLinks = [['/water-view-homes/', 'Bay-view homes'], ['/rental-property-investors/', 'Rental investors'], ['/boaters-and-marinas/', 'Boat owners'], ...(seHubBuilt ? [['/sports-and-entertainment/', 'Sports and entertainment']] : [])];
const aLinks = (list, here) => list.map(([h, t]) => `<a href="${h}"${h === here ? ' aria-current="page"' : ''}>${t}</a>`).join('');
const nav = here => `<a class="skip" href="#content">Skip to content</a><header class="top"><a class="brand" href="/">James Rasmussen<small><img class="cmp-logo" src="/assets/brand/compass-wordmark.png" alt="Compass" width="458" height="69"><span>San Francisco real estate</span></small></a>
<nav class="main" aria-label="Main">${aLinks(navLinks, here)}</nav>
<details class="mnav"><summary>Menu</summary><nav aria-label="Main menu" onclick="if(event.target.closest('a'))this.parentNode.open=false">${aLinks(navLinks, here)}<div class="more">${aLinks(moreLinks, here)}${aLinks(specialtyLinks, here)}</div></nav></details></header>`;
// Equal Housing Opportunity mark, drawn from the standard public symbol (house outline with an equals sign).
const eho = '<svg class="eho" viewBox="0 0 48 44" role="img" aria-label="Equal Housing Opportunity"><path fill="currentColor" fill-rule="evenodd" d="M24 1 1 13v7h4v23h38V20h4v-7L24 1Zm13 36H11V16.6L24 9.7l13 6.9V37Z"/><path fill="currentColor" d="M16.5 19.5h15v5h-15zM16.5 27.5h15v5h-15z"/></svg>';
const legal = `James Rasmussen, ${dre}, is a real estate salesperson affiliated with ${esc(cfg.brokerage)}, a licensed real estate broker, and abides by Equal Housing Opportunity laws. Minchen Team sales figures are the team's combined past sales, not James's alone.`;
const footer = `<footer class="site"><div class="cols">
<div><strong>James Rasmussen</strong><br>Real estate agent, ${esc(cfg.brokerage)}<br>Member of the Minchen Team<br>${dre}<br>${esc(cfg.licensedStates)}<br><img class="cmp-logo foot" src="/assets/brand/compass-wordmark.png" alt="Compass" width="458" height="69"></div>
<div><strong>${esc(cfg.brokerage)}, Beach Street office</strong><br>${esc(cfg.officeStreet)}, ${esc(cfg.officeCity)}, ${esc(cfg.officeRegion)} ${esc(cfg.officePostal)}${officePhone}<br><br><strong>Contact</strong><br><a href="tel:${cfg.phoneHref}">${esc(cfg.phone)}</a><br><a href="mailto:${esc(cfg.email)}">${esc(cfg.email)}</a>${cfg.compassProfileUrl ? `<br><a href="${esc(cfg.compassProfileUrl)}" rel="noopener" target="_blank">Compass profile</a>` : ''}</div>
<div><strong>Buy and sell</strong><br><a href="/home-value/">Free home valuation</a><br><a href="/sell/">Selling your home</a>${homeScanBuilt ? '<br><a href="/whats-that-home-worth/">What\'s that home worth?</a>' : ''}<br><a href="/buy/">Buying in San Francisco</a>${hoods.length ? '<br><a href="/neighborhoods/">Neighborhood guides</a>' : ''}${featureHub ? '<br><a href="/featured-properties/">Featured properties</a>' : ''}<br><a href="/minchen-team-sales/">Minchen Team sales</a><br><a href="/#contact">Schedule a conversation</a></div>
<div><strong>Specialties</strong><br>${specialtyLinks.map(([h, t]) => `<a href="${h}">${t}</a>`).join('<br>')}<br><a href="/about/">About James</a><br><a href="/blog/">Journal</a><br><a href="/privacy/">Privacy policy</a></div>
</div>
<p class="legal">${eho}${legal} Information is deemed reliable but not guaranteed. Articles are general information, not legal, tax or financial advice. &copy; ${year} James Rasmussen.</p></footer>`;
// Seller ad page (/home-value/): no menu, so the page has one job. Name, brokerage, license and a call button stay in view.
const slimHeader = `<a class="skip" href="#content">Skip to content</a><header class="top"><a class="brand" href="/">James Rasmussen<small><img class="cmp-logo" src="/assets/brand/compass-wordmark.png" alt="Compass" width="458" height="69"><span>San Francisco real estate</span></small></a><a class="btn callbtn" href="tel:${cfg.phoneHref}">Call or text<span> ${esc(cfg.phone.replace(/^\+1 /, ''))}</span></a></header>`;
const slimFooter = `<footer class="site slim"><p class="legal">${eho}${legal} ${esc(cfg.licensedStates)} ${esc(cfg.brokerage)}, ${esc(cfg.officeStreet)}, ${esc(cfg.officeCity)}, ${esc(cfg.officeRegion)} ${esc(cfg.officePostal)}. <a href="/privacy/">Privacy policy</a>. <a href="/">Full site</a>. &copy; ${year} James Rasmussen.</p></footer>`;

const teamBand = `<a class="team-band" href="/minchen-team-sales/"><span><strong>${vars.sfCount}</strong> San Francisco homes sold</span><span><strong>${vars.sfTotal}</strong> in SF sales</span><span class="who">Minchen Team at ${esc(cfg.brokerage)}<small>Team's combined past sales. James is a member.</small></span></a>`;

// ---------- lead forms ----------
// Three ways to reach James: free home valuation, schedule a conversation, ask about a featured property.
// With cfg.netlifyForms on, forms post to Netlify Forms (free and unlimited on Netlify's credit plans since April 2026;
// James turns on form detection and an email notification to his Compass address in Netlify). If that post fails
// (detection off, offline, or the private preview), assets/forms.js opens the visitor's email app addressed to James
// with everything they typed. No CRM: every inquiry lands in James's Compass email, where his Compass workflow takes over.
const opt = (name, label, list, sel = '') => `<label>${label}<select name="${name}"><option value="">Choose one</option>${list.map(o => `<option${o === sel ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
const field = (name, label, type = 'text', extra = '') => `<label>${label}<input type="${type}" name="${name}" ${extra}></label>`;
const TIMING = ['Within 3 months', 'In 3 to 6 months', 'In 6 to 12 months', 'Just curious for now'];
const leadForms = {
  valuation: { title: 'Free home valuation request', button: 'Request my free valuation', fields: () => `
<div class="row">${field('address', 'Property address', 'text', 'autocomplete="street-address" required')}</div>
<div class="row">${opt('home_type', 'Type of home', ['Single-family home', 'Condo', 'TIC', '2 to 4 units', '5+ units', 'Other'])}${opt('timing', 'Thinking of selling', TIMING)}</div>` },
  conversation: { title: 'Request to schedule a conversation', button: 'Request a conversation', fields: o => `
<div class="row">${opt('topic', 'I am', ['Buying', 'Selling', 'Buying and selling', 'Investing', 'Something else'], o.topic)}${field('best_time', 'Best days or times to talk', 'text', 'placeholder="e.g. weekday evenings"')}</div>` },
  // Seller net sheet (/seller-net-sheet/): assets/net-sheet.js fills the hidden "estimate" field with the visitor's numbers.
  netsheet: { title: 'Seller net sheet request', button: 'Email me the full estimate', fields: () => `
<div class="row">${field('address', 'Property address', 'text', 'autocomplete="street-address" required')}</div>
<input type="hidden" name="estimate" value="">` },
  property: { title: 'Question about a featured property', button: 'Send my question', fields: o => `<input type="hidden" name="property" value="${esc(o.property || '')}">` }
};
function leadForm(kind, o = {}) {
  const f = leadForms[kind];
  if (o.steps) return `<form class="lead steps" name="${kind}" method="POST" action="/thanks/"${cfg.netlifyForms ? ' data-netlify="true" netlify-honeypot="bot-field" data-mode="netlify"' : ''} data-to="${esc(cfg.email)}" data-subject="${esc(f.title)}"${cfg.googleAdsTag && cfg.googleAdsContactLabel ? ` data-conv="${esc(cfg.googleAdsTag)}/${esc(cfg.googleAdsContactLabel)}"` : ''}>
<input type="hidden" name="form-name" value="${kind}"><p class="hp" aria-hidden="true"><label>Leave this empty<input name="bot-field" tabindex="-1" autocomplete="off"></label></p>
<div class="step step-1">${field('address', 'Your home\'s address', 'text', 'autocomplete="street-address" placeholder="Street address, San Francisco" required')}
<button class="btn next" type="button" hidden>Get my free valuation</button></div>
<div class="step step-2"><p class="step-for" hidden>Valuation for <strong></strong> <button type="button" class="linkbtn">Change</button></p>
<div class="row">${field('name', 'Name', 'text', 'autocomplete="name" required')}${field('email', 'Email', 'email', 'autocomplete="email" required')}</div>
<div class="row">${field('phone', 'Phone <small>(optional)</small>', 'tel', 'autocomplete="tel"')}${opt('timing', 'Thinking of selling <small>(optional)</small>', TIMING)}</div>
<button class="btn" type="submit">Send my request</button></div>
<p class="form-note">Free, with no obligation. Goes straight to James, never to a mailing list.</p>
<p class="form-done" role="status" hidden></p></form>`;
  return `<form class="lead" name="${kind}" method="POST" action="/thanks/"${cfg.netlifyForms ? ' data-netlify="true" netlify-honeypot="bot-field" data-mode="netlify"' : ''} data-to="${esc(cfg.email)}" data-subject="${esc(f.title)}"${cfg.googleAdsTag && cfg.googleAdsContactLabel ? ` data-conv="${esc(cfg.googleAdsTag)}/${esc(cfg.googleAdsContactLabel)}"` : ''}>
<input type="hidden" name="form-name" value="${kind}"><p class="hp" aria-hidden="true"><label>Leave this empty<input name="bot-field" tabindex="-1" autocomplete="off"></label></p>
<div class="row">${field('name', 'Name', 'text', 'autocomplete="name" required')}${field('email', 'Email', 'email', 'autocomplete="email" required')}</div>
<div class="row">${field('phone', 'Phone <small>(optional)</small>', 'tel', 'autocomplete="tel"')}</div>${f.fields(o)}
<label>${kind === 'property' ? 'Your question' : 'Anything else I should know? <small>(optional)</small>'}<textarea name="message" rows="3"${kind === 'property' ? ' required' : ''}></textarea></label>
<button class="btn" type="submit">${f.button}</button>
<p class="form-note">Goes straight to James. No mailing lists. Prefer to talk? Call or text <a href="tel:${cfg.phoneHref}">${esc(cfg.phone)}</a>.</p>
<p class="form-done" role="status" hidden></p></form>`;
}
// Address box that starts the valuation: the address is handed to /home-value/ inside the visitor's own browser (never in the link).
const addrStart = `<form class="addr-start" action="/home-value/"><label class="sr" for="addr-start">Your home's address</label><input id="addr-start" autocomplete="street-address" placeholder="Your San Francisco address"><button class="btn" type="submit">Get my free valuation</button><a href="/home-value/" hidden>Free home valuation</a></form>`;
const formScript = '<script src="/assets/forms.js" defer></script>';
const bookingLink = cfg.bookingUrl ? `<a class="btn ghost" href="${esc(cfg.bookingUrl)}" rel="noopener" target="_blank">Pick a time on my calendar</a>` : '';
// A "Schedule a conversation" block for pages that have no form of their own (posts, team sales, guide hub).
const talkBlock = (heading, topic = '') => `<section class="form-block" id="talk"><h2>${esc(heading)}</h2>${leadForm('conversation', { topic })}${bookingLink}</section>`;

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

// Link previews: each page's own 1200x630 picture from assets/share/ (made by tools/share-cards.py), else the portrait.
function shareMeta(pathName) {
  const key = pathName === '/' ? 'home' : pathName.replace(/^\/|\/$/g, '').replace(/\//g, '--');
  if (fs.existsSync(path.join(root, 'assets', 'share', key + '.jpg'))) {
    const img = abs(`/assets/share/${key}.jpg`);
    return `<meta property="og:image" content="${img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="James Rasmussen, Compass real estate agent, San Francisco"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${img}">`;
  }
  return `<meta property="og:image" content="${abs('/assets/james-rasmussen.jpg')}"><meta property="og:image:width" content="613"><meta property="og:image:height" content="656"><meta property="og:image:alt" content="James Rasmussen, Compass real estate agent, San Francisco"><meta name="twitter:card" content="summary"><meta name="twitter:image" content="${abs('/assets/james-rasmussen.jpg')}">`;
}
// Search results cut a description near 160 characters: end it at the last full sentence that fits, else at a comma or word.
function metaDesc(d) {
  if (d.length <= 160) return d;
  const t = d.slice(0, 160), end = Math.max(t.lastIndexOf('. '), t.lastIndexOf('? '));
  if (end > 70) return t.slice(0, end + 1);
  const comma = t.lastIndexOf(',');
  return (comma > 90 ? t.slice(0, comma) : t.slice(0, t.lastIndexOf(' ')).replace(/\s+(and|or|the|a|an|to|of|for|in|with|what|how|from|by|on)$/i, '')).replace(/[,:;]$/, '') + '.';
}
function head({ title, description, pathName, jsonld = [], extra = '', noindex = false }) {
  description = metaDesc(description);
  const canon = (cfg.siteUrl && !noindex) ? `<link rel="canonical" href="${abs(pathName)}">` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">${canon}${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:type" content="${pathName.startsWith('/blog/') && pathName !== '/blog/' ? 'article' : 'website'}"><meta property="og:site_name" content="James Rasmussen, San Francisco real estate">${cfg.siteUrl ? `<meta property="og:url" content="${abs(pathName)}">` : ''}<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">${shareMeta(pathName)}<meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}">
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
  memberOf: { '@type': 'Organization', name: 'Minchen Team at Compass' },
  knowsAbout: ['San Francisco residential real estate', 'Home valuation and pricing strategy', 'Buying a home in San Francisco', 'Water-view and bay-view homes', 'Waterfront homes in Tiburon and Belvedere', 'San Francisco Bay', 'Short-term rental regulations', 'Vacation rental investing', 'Marinas and boat slips', 'Sailing'],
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
  .filter(p => p.meta.draft !== 'true' || PREVIEW) // drafts show only in the private preview, with a banner
  .sort((a, b) => (b.meta.date || '').localeCompare(a.meta.date || ''));
const fmtDate = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
const card = p => `<a class="post-card" href="/blog/${p.meta.slug}/"><time datetime="${p.meta.date}">${p.meta.draft === 'true' ? 'Draft - ' : ''}${fmtDate(p.meta.date)}</time><strong>${esc(p.meta.title)}</strong><span>${esc(p.meta.description)}</span></a>`;

function relLink(fromRel, target) {
  let [p, hash] = target.split('#');
  if (p === '' || p.endsWith('/')) p += 'index.html';
  const r = path.posix.relative(path.posix.dirname('/' + fromRel), p) || 'index.html';
  return r + (hash !== undefined ? '#' + hash : '');
}
// Phones can hold on to an old copy. Scripts and styles carry a stamp in their address, so a new page always brings its own; and a page
// asks once, on opening and on coming back to it, whether a newer build is out (/build.txt), and loads that one if nothing has been typed
const stamp = b => crypto.createHash('sha256').update(b).digest('hex').slice(0, 10), stamps = {};
const stamped = html => html.replace(/(href|src)="(\/assets\/[\w-]+\.(?:js|css))"/g, (m, a, u) => { const f = path.join(root, u); if (!fs.existsSync(f)) return m; return `${a}="${u}?v=${stamps[u] ||= stamp(fs.readFileSync(f))}"`; });
const BUILD = (() => { const h = crypto.createHash('sha256'), walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.(js|css|mjs|json|md|tsv|webp)$/.test(e.name)) h.update(e.name).update(fs.readFileSync(f)); } };
  for (const d of ['assets', 'data', 'neighborhoods', 'pages', 'posts', 'features']) if (fs.existsSync(path.join(root, d))) walk(path.join(root, d)); for (const f of ['build.mjs', 'home-city.mjs', 'config.json']) h.update(fs.readFileSync(path.join(root, f))); return h.digest('hex').slice(0, 12); })();
const newest = `<script>(function(v){var at=0;function ask(){if(Date.now()-at<6e4)return;at=Date.now();fetch('/build.txt',{cache:'no-store'}).then(function(r){return r.ok?r.text():''}).then(function(t){t=t.trim();if(!/^[0-9a-f]{12}$/.test(t)||t===v)return;try{if(sessionStorage.build===t)return;sessionStorage.build=t}catch(e){return}var f=document.querySelectorAll('input,textarea');for(var i=0;i<f.length;i++)if(!/hidden|checkbox|radio|submit|button/.test(f[i].type)&&f[i].value!==f[i].defaultValue)return;location.reload()}).catch(function(){})}ask();addEventListener('pageshow',function(e){if(e.persisted)ask()});document.addEventListener('visibilitychange',function(){if(!document.hidden)ask()})})('${BUILD}')</script>`;
function write(rel, html) {
  const f = path.join(out, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (PREVIEW && rel.endsWith('.html')) {
    html = html.replace(/(href|src)="(\/[^"]*)"/g, (m, a, u) => `${a}="${relLink(rel, u)}"`);
    if (rel === 'index.html') html = html.replace('</title>', '</title><meta name="claude:search" content="A private preview of a San Francisco real estate agent website with a cinematic 3D scrolling scene of San Francisco Bay, from golden hour into night. It leads with buying and selling San Francisco homes, the agent team&#39;s past sales, a free home valuation request, neighborhood guides and a weekly featured property, with view homes, rental investing and boating as specialties.">');
  }
  if (!PREVIEW && rel.endsWith('.html')) html = stamped(html).replace('</head>', newest + '</head>');
  fs.writeFileSync(f, html);
}
// Search titles: keep them near 60 characters and never repeat the name.
function pageTitle(m) {
  if (m.seoTitle) return m.seoTitle;
  if (m.title.includes('James Rasmussen')) return `${m.title} | Compass, San Francisco`;
  return m.title.length > 52 ? m.title : `${m.title} | James Rasmussen`;
}
function articlePage({ title, description, pathName, crumbs, body, jsonld, noindex, wide = false, slim = false, bodyClass = '' }) {
  return `${head({ title, description, pathName, jsonld, noindex })}<body class="page${bodyClass ? ' ' + bodyClass : ''}">${slim ? slimHeader : nav(pathName)}<main id="content" tabindex="-1" class="article${wide ? ' wide' : ''}">${crumbs}${body}</main>${slim ? slimFooter : footer}${body.includes('id="net-sheet"') ? '<script src="/assets/net-sheet.js" defer></script>' : ''}${body.includes('id="home-scan"') ? (PREVIEW ? '<script src="/assets/home-scan-sample.js"></script>' : '') + '<script src="/assets/home-scan.js" defer></script>' : ''}${/class="lead[" ]/.test(body) ? formScript : ''}</body></html>`;
}
const urls = ['/'];
// Seller posts (tags include "sellers") point to the net sheet once its page is built (published, or any page in the preview).
const netSheetBuilt = (() => { const f = path.join(root, 'pages', 'seller-net-sheet.md'); return fs.existsSync(f) && (parse(f).meta.draft !== 'true' || PREVIEW); })();
const postSellerCta = p => netSheetBuilt && /\bsellers\b/.test(p.meta.tags || '') ? `<aside class="tool-cta"><strong>Run your own numbers</strong><span>The seller net sheet works out transfer tax, commission and closing costs for your price.</span><a class="btn ghost" href="/seller-net-sheet/">Estimate my net proceeds</a></aside>` : '';

for (const p of posts) {
  const pathName = `/blog/${p.meta.slug}/`;
  urls.push(pathName);
  const ld = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.meta.title, description: p.meta.description, datePublished: p.meta.date, dateModified: p.meta.date, author: { '@id': abs('/#person'), '@type': 'Person', name: 'James Rasmussen' }, mainEntityOfPage: abs(pathName), keywords: p.meta.tags || '' };
  write(`blog/${p.meta.slug}/index.html`, articlePage({
    title: pageTitle(p.meta), description: p.meta.description, pathName, jsonld: [ld], noindex: p.meta.draft === 'true',
    crumbs: `<div class="crumbs"><a href="/">Home</a> / <a href="/blog/">Journal</a></div>`,
    body: `${draftBanner(p.meta)}<article><h1>${esc(p.meta.title)}</h1><p class="meta">By James Rasmussen, ${esc(cfg.brokerage)} - <time datetime="${p.meta.date}">${fmtDate(p.meta.date)}</time></p>${p.html}</article>${postSellerCta(p)}${talkBlock('Questions about buying or selling?', /\bsellers\b/.test(p.meta.tags || '') ? 'Selling' : '')}`
  }));
}
urls.push('/blog/');
write('blog/index.html', articlePage({
  title: 'Journal | James Rasmussen, Bay Area real estate', description: 'Articles for San Francisco and Bay Area home buyers and owners: buying and selling, running a home well, smart home technology, rental investing, view homes and life on the bay.', pathName: '/blog/',
  jsonld: [{ '@context': 'https://schema.org', '@type': 'Blog', name: 'James Rasmussen - Journal', author: { '@id': abs('/#person') } }],
  crumbs: `<div class="crumbs"><a href="/">Home</a></div>`,
  body: `<h1>Journal</h1><p>Notes for San Francisco buyers and owners: buying and selling, running a home well, smart home technology, rental investing, view homes and life on the bay.</p><div class="posts">${posts.map(card).join('')}</div>`
}));

// ---------- niche pages ----------
const pages = fs.readdirSync(path.join(root, 'pages')).filter(f => f.endsWith('.md')).map(f => parse(path.join(root, 'pages', f)))
  .filter(p => p.meta.draft !== 'true' || PREVIEW);
// Optional seller pages (drafts until James OKs them). Links to them appear only where the page itself is built.
const pageOn = slug => pages.some(p => p.meta.slug === slug);
const netSheetCta = () => pageOn('seller-net-sheet') ? `<aside class="tool-cta"><strong>What would you walk away with?</strong><span>Enter a price and your loan payoff to see San Francisco transfer tax, commission and closing costs in one place.</span><a class="btn ghost" href="/seller-net-sheet/">Estimate my net proceeds</a></aside>` : '';
const sellPlanCta = () => pageOn('how-id-sell-your-home') ? `<aside class="tool-cta"><strong>How I'd sell your home</strong><span>Preparation, pricing, a staged launch through Compass and the offer strategy, step by step.</span><a class="btn ghost" href="/how-id-sell-your-home/">See the plan</a></aside>` : '';
// "tool: faq": each "## Question" heading and the text under it (up to the next heading) become FAQPage schema.
function faqSchema(src) {
  const plain = t => t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*?([^*]+)\*\*?/g, '$1').replace(/^[-*]\s+|^\d+\.\s+/gm, '').replace(/\s+/g, ' ').trim();
  const items = src.split(/^## /m).slice(1).map(b => { const i = b.indexOf('\n'); return [b.slice(0, i).trim(), plain(b.slice(i + 1))]; }).filter(([q, a]) => q.endsWith('?') && a);
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
}
const sellerMore = () => { const l = [['seller-prep-checklist', 'Seller prep checklist'], ['seller-faq', 'Seller FAQ']].filter(([slug]) => pageOn(slug)); return l.length ? `<p class="small">More for sellers: ${l.map(([slug, t]) => `<a href="/${slug}/">${t}</a>`).join(' and ')}.</p>` : ''; };
// Client reviews (data/reviews.json): copied word for word from James's own past client reviews, with the reviewer's
// name as it was shown ("Client" where only an account number was shown). James: no dates or locations shown on the site,
// so date and context in the JSON are a record only. Shown only once the client-reviews page is built.
const reviews = JSON.parse(fs.readFileSync(path.join(root, 'data', 'reviews.json'), 'utf8'));
const reviewHtml = r => `<blockquote class="review"><p class="stars" aria-label="5 out of 5 stars">&#9733;&#9733;&#9733;&#9733;&#9733;</p><p>${esc(r.text)}</p><footer>${esc(r.name)}</footer></blockquote>`;
const reviewsAll = () => `<div class="reviews">${reviews.map(reviewHtml).join('')}</div>`;
const reviewQuote = (i = 0) => pageOn('client-reviews') ? `<aside class="review-aside"><p class="eyebrow">From a past client</p>${reviewHtml(reviews[i])}<a href="/client-reviews/">Read all ${reviews.length} reviews</a></aside>` : '';
const QUOTE = "He is an incredible planner, thinking of all the details - well beyond the extensive lists I thought I had made. While selling our first home, James brought in a staging expert to provide advice on how to best stage my home for selling. After implementing the changes, I almost decided to stay!";
if (!reviews[0].text.includes(QUOTE)) throw new Error('The short quote no longer matches the first review word for word.');
const shortQuote = () => pageOn('client-reviews') ? `<blockquote class="review short"><p class="stars" aria-label="5 out of 5 stars">&#9733;&#9733;&#9733;&#9733;&#9733;</p><p>${esc(QUOTE)}</p><footer>${esc(reviews[0].name)}<span>From a longer review. <a href="/client-reviews/">Read all ${reviews.length} reviews</a></span></footer></blockquote>` : '';
// "[[se-articles]]" on a page lists every post tagged "sports and entertainment", newest first, so the hub updates itself.
const seArticles = () => { const l = posts.filter(x => /sports and entertainment/i.test(x.meta.tags || '')); return l.length ? `<div class="posts">${l.map(card).join('')}</div>` : '<p>New articles are on the way.</p>'; };
// "tool: net-sheet" adds the seller net sheet calculator; "tool: team-results" adds Minchen Team results by area.
const netSheetHtml = `<section class="net-sheet" id="net-sheet" aria-label="Seller net sheet calculator">
<div class="row"><label>Expected sale price<input id="ns-price" inputmode="numeric" data-money placeholder="e.g. 1,500,000" autocomplete="off"></label>
<label>Mortgage and line of credit payoff<input id="ns-payoff" inputmode="numeric" data-money placeholder="e.g. 600,000" autocomplete="off"></label></div>
<div class="row"><label>Commission <small>(total %, set in your listing agreement)</small><input id="ns-commission" inputmode="decimal" value="5" autocomplete="off"></label>
<label>Title and escrow fees <small>(ask your escrow officer)</small><input id="ns-escrow" inputmode="numeric" data-money placeholder="Enter a quote" autocomplete="off"></label></div>
<div class="row"><label>Prorated property tax <small>(optional)</small><input id="ns-proptax" inputmode="numeric" data-money placeholder="0" autocomplete="off"></label>
<label>Repairs, credits and other costs <small>(optional)</small><input id="ns-other" inputmode="numeric" data-money placeholder="0" autocomplete="off"></label></div>
<label class="check"><input type="checkbox" id="ns-seller-tt" checked> I'm paying the San Francisco transfer tax (the usual local custom; it can be negotiated)</label>
<div id="ns-result" hidden><table class="ns-table"><tbody id="ns-table"></tbody></table><p class="ns-line" id="ns-line" hidden></p></div>
<p class="small">This is an estimate for planning, not legal, tax or financial advice, and not an offer or a guarantee. Transfer tax rates are from sf.gov as of December 2026 and can change. Your escrow officer prepares the final figures. Nothing you type here is saved or sent unless you use the form below.</p>
</section>`;
// "tool: home-scan" adds the point-your-phone home lookup (assets/home-scan.js). It reads the San Francisco Assessor-Recorder
// roll on DataSF straight from the visitor's browser; the private preview uses data/home-scan-sample.json instead.
const homeScanHtml = () => `<section class="home-scan" id="home-scan" aria-label="Point your phone at a home"${cfg.homeScanWorld === false ? ' data-world="off"' : ''}>
<p class="hs-preview-note" id="hs-preview-note" hidden>Private preview: the preview can't use GPS or live city data, so it stands you on Pierce Street at Avila Street in the Marina with 60 real parcels from the city's 2025 roll. Use the slider to turn. On the live site your phone's location and compass do this.</p>
<div class="hs-start"><button class="btn" type="button" id="hs-go">Point my phone at a home</button><button class="btn ghost" type="button" id="hs-type">Type an address instead</button></div>
<p class="small">Your phone will ask to use your camera, location and motion sensors. The camera picture stays on your phone and is never recorded or sent. To find the property, your approximate location (or an address you type) goes to the City of San Francisco's open data portal (DataSF) in San Francisco, or to OpenStreetMap's address service elsewhere. Nothing goes to James unless you send the form.</p>
<div class="hs-view" id="hs-view" hidden>
<div class="hs-finder"><video id="hs-video" playsinline muted autoplay hidden></video><div class="hs-reticle" aria-hidden="true"></div><div class="hs-hud"><span id="hs-heading"></span><span id="hs-acc"></span></div></div>
<label class="hs-turn" hidden>Turn to look around<input type="range" id="hs-turn" min="0" max="359" value="285"></label>
<div class="hs-far" id="hs-far" hidden role="group" aria-label="How far away is the building?"><span>How far away?</span><button type="button" data-m="12" aria-pressed="false">Next door</button><button type="button" data-m="25" aria-pressed="true">Across the street</button><button type="button" data-m="50" aria-pressed="false">Farther</button></div>
<p class="hs-hint" id="hs-hint" role="status"></p>
<ul class="hs-picks" id="hs-picks"></ul>
<svg class="hs-radar" id="hs-radar" viewBox="-115 -115 230 230" role="img" aria-label="Map of the homes around you; the champagne wedge is the direction your phone faces"></svg>
</div>
<form class="hs-search" id="hs-search" hidden><label>San Francisco street address<input id="hs-q" autocomplete="street-address" placeholder="e.g. 224 Avila St"></label><button class="btn ghost" type="submit">Look it up</button><ul class="hs-picks" id="hs-found"></ul></form>
<div class="hs-result" id="hs-result" aria-live="polite" hidden></div>
<p class="small hs-legal">Outside San Francisco, addresses come from OpenStreetMap (&copy; OpenStreetMap contributors, ODbL). Public tax record values come from Alameda County's parcel records and, in Washington, the Washington State Parcels Project (WaTech and Washington counties); they are the values property is taxed on, not market values. Elsewhere no value is shown. In San Francisco, property details and assessed values come from the San Francisco Assessor-Recorder's secured property tax roll, published on DataSF, with values as of January 1 of the roll year. The roll can be out of date or wrong, and it does not list sale prices. The rough range is an automated figure from the assessed values of nearby homes that changed hands in the two years before that date, when the city resets a home's assessed value to market value. It is not an appraisal, a comparative market analysis or an offer, and it doesn't account for a home's condition, view or updates. James Rasmussen, ${dre}, is a real estate salesperson affiliated with ${esc(cfg.brokerage)}. Equal Housing Opportunity.</p>
</section>`;
const homeScanCta = () => pageOn('whats-that-home-worth') ? `<aside class="tool-cta"><strong>Walking past a home you're curious about?</strong><span>Point your phone at a home or building to find it and ask about its value. In San Francisco you also see its public record and recent sales nearby.</span><a class="btn ghost" href="/whats-that-home-worth/">Try it on your phone</a></aside>` : '';
function teamResultsHtml() {
  const usd = n => '$' + n.toLocaleString('en-US');
  const sum = list => ({ n: list.length, total: list.reduce((a, r) => a + r.price, 0), top: Math.max(...list.map(r => r.price)) });
  const sf = teamSales.filter(r => r.city === 'San Francisco');
  const byZip = {};
  for (const r of sf) (byZip[r.zip] ||= []).push(r);
  const zips = Object.entries(byZip).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const bigZips = zips.filter(([, l]) => l.length >= 3), smallZips = zips.filter(([, l]) => l.length < 3);
  const rest = teamSales.filter(r => r.city !== 'San Francisco');
  const byCity = {};
  for (const r of rest) (byCity[r.city] ||= []).push(r);
  const cities = Object.entries(byCity).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  const bigCities = cities.filter(([, l]) => l.length >= 5), smallCities = cities.filter(([, l]) => l.length < 5);
  const row = (label, list) => { const s = sum(list); return `<tr><th scope="row">${esc(label)}</th><td>${s.n}</td><td>${shortUsd(s.total)}</td><td>${usd(s.top)}</td></tr>`; };
  const table = (rows) => `<table class="results"><thead><tr><th scope="col">Area</th><th scope="col">Homes sold</th><th scope="col">Total</th><th scope="col">Top sale</th></tr></thead><tbody>${rows}</tbody></table>`;
  return `<h3>San Francisco, by ZIP code</h3>
${table(bigZips.map(([z, l]) => row(z, l)).join('') + (smallZips.length ? row(`Other San Francisco ZIP codes (${smallZips.length})`, smallZips.flatMap(([, l]) => l)) : '') + row('All of San Francisco', sf))}
<h3>Outside San Francisco</h3>
${table(bigCities.map(([c, l]) => row(c, l)).join('') + (smallCities.length ? row(`Other cities (${smallCities.length})`, smallCities.flatMap(([, l]) => l)) : ''))}
<p class="small">These are the Minchen Team's combined past sales (Steven Minchen, CA DRE #01367542, and Kelly Minchen, CA DRE #01811086), from the past-sales lists on their Compass profiles. James Rasmussen is a member of the team. They are not James's own sales, and some closed while team members were at earlier brokerages. See every sale on the <a href="/minchen-team-sales/">Minchen Team sales</a> page.</p>`;
}
// "tool: seller-landing" (/home-value/): one job, no menu. Address first, James beside it, then what they get, proof and the steps.
const landingHtml = p => `<section class="land-top" id="valuation"><div><h1>${esc(p.meta.title)}</h1>
<p class="land-lede">${esc(p.meta.lede)}</p>${leadForm('valuation', { steps: true })}</div>
<aside class="land-james"><img class="portrait" src="/assets/james-rasmussen-240.jpg" alt="James Rasmussen, Compass real estate agent, San Francisco" width="240" height="257" fetchpriority="high"><p><strong>James Rasmussen</strong><br>${esc(cfg.brokerage)}, Minchen Team<br>${dre}</p><a class="btn ghost" href="tel:${cfg.phoneHref}">Call or text ${esc(cfg.phone.replace(/^\+1 /, ''))}</a></aside></section>
<section class="land-get">${p.html}</section>
<section><h2>${sfSales.length} San Francisco homes sold. ${shortUsd(sfTotal)} in sales.</h2><p>These are the Minchen Team's combined past sales in San Francisco. I'm a member of the team, led by Steven Minchen and Kelly Minchen.</p>${saleGrid(sfPicks.slice(0, 6), false)}</section>
${shortQuote()}
<p class="land-again"><a class="btn" href="#valuation">Get my free valuation</a></p>`;
// "form: valuation" or "form: conversation" (optional "formTopic: Buying") in a page's front matter adds that form at the end,
// under the heading in "formHeading".
for (const p of pages) {
  const pathName = `/${p.meta.slug}/`;
  urls.push(pathName);
  write(`${p.meta.slug}/index.html`, articlePage({
    title: pageTitle(p.meta), description: p.meta.description, pathName,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: p.meta.title, description: p.meta.description, about: { '@id': abs('/#agent') } }, p.meta.slug === 'about' ? person : agent,
      ...(p.meta.tool === 'faq' ? [faqSchema(p.body)] : []),
      ...(p.meta.form === 'valuation' ? [{ '@context': 'https://schema.org', '@type': 'Service', name: 'Free home valuation and selling strategy', serviceType: 'Home valuation', url: abs(pathName + '#valuation'), provider: { '@id': abs('/#agent') }, areaServed: cfg.areasServed, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD', description: 'Free, no obligation' } }] : [])],
    crumbs: p.meta.tool === 'seller-landing' ? '' : `<div class="crumbs"><a href="/">Home</a></div>`,
    noindex: p.meta.draft === 'true', slim: p.meta.tool === 'seller-landing', wide: p.meta.tool === 'seller-landing', bodyClass: p.meta.tool === 'seller-landing' ? 'landing' : '',
    body: p.meta.tool === 'seller-landing' ? draftBanner(p.meta) + landingHtml(p) : `${draftBanner(p.meta)}<h1>${esc(p.meta.title)}</h1>${p.html.replace('<p>[[team-results]]</p>', p.meta.tool === 'team-results' ? teamResultsHtml() : '').replace('<p>[[se-articles]]</p>', seArticles()).replace('<p>[[reviews]]</p>', reviewsAll())}${p.meta.tool === 'net-sheet' ? netSheetHtml : ''}${p.meta.tool === 'home-scan' ? homeScanHtml() : ''}${p.meta.slug === 'sell' ? reviewQuote(0) + netSheetCta() + sellPlanCta() + homeScanCta() + sellerMore() : ''}${p.meta.slug === 'how-id-sell-your-home' ? netSheetCta() : ''}${p.meta.form ? `<section class="form-block" id="${p.meta.form === 'valuation' ? 'valuation' : 'talk'}"><h2>${esc(p.meta.formHeading || 'Get in touch')}</h2>${leadForm(p.meta.form, { topic: p.meta.formTopic })}${p.meta.form === 'conversation' ? bookingLink : ''}</section>` : ''}`
  }));
}

// ---------- Minchen Team sales ----------
// Data: data/minchen-team-sales.tsv (price TAB full address), taken from the past-sales lists on
// Steven Minchen's and Kelly Minchen's Compass profiles, with duplicates removed (Dec 17, 2026).
// These are TEAM sales. Never present them as James's own sales, and don't say which side the team represented.
// Photos go in assets/sales/ (hosted here, never hotlinked). Thumbnails: assets/sales/thumbs/<slug>.jpg, 480x320, slug = street
// lowercased with non-letters/digits as hyphens. James (Dec 17): use the Compass listing photo for sales listed by Compass,
// Coldwell Banker or Sotheby's International Realty. Sales listed by other brokerages stay text only.
{
  const rows = teamSales;
  const th = r => r.thumb ? `<img src="${r.thumb}" alt="${esc(r.street)}, ${esc(r.city)}" width="96" height="64" loading="lazy" decoding="async">` : '';
  const usd = n => '$' + n.toLocaleString('en-US');
  const short = shortUsd;
  const total = rows.reduce((a, r) => a + r.price, 0);
  const top = rows.reduce((a, r) => (r.price > a.price ? r : a), rows[0]);
  const byCity = {};
  for (const r of rows) (byCity[r.city] ||= []).push(r);
  const cities = Object.entries(byCity).map(([city, list]) => ({ city, list: list.sort((a, b) => b.price - a.price), sum: list.reduce((a, r) => a + r.price, 0) }))
    .sort((a, b) => b.list.length - a.list.length || b.sum - a.sum);
  const featured = [
    { img: '/assets/sales/morgan-territory-livermore.jpg', alt: 'Hillside estate at 7031-7033 Morgan Territory Road, Livermore', street: '7031-7033 Morgan Territory Road', city: 'Livermore', price: 6750000, note: 'Closed July 2026' }
  ];
  const pathName = '/minchen-team-sales/';
  urls.push(pathName);
  pages.push({ meta: { title: 'Minchen Team sales', slug: 'minchen-team-sales', description: 'Past home sales of the Minchen Team, Steven Minchen and Kelly Minchen, across San Francisco and the East Bay. James Rasmussen is a member of the team.' } });
  const sfCity = cities.find(c => c.city === 'San Francisco'), others = cities.filter(c => c !== sfCity);
  const cityList = c => `<ul class="sale-list">${c.list.map(r => `<li>${th(r)}<span>${esc(r.street)}</span><b>${usd(r.price)}</b></li>`).join('')}</ul>`;
  const body = `<h1>Past Minchen Team sales</h1>
<div class="stats"><div><strong>${sfCity.list.length}</strong><span>San Francisco homes sold</span></div><div><strong>${short(sfCity.sum)}</strong><span>in San Francisco</span></div><div><strong>${rows.length}</strong><span>sold across the Bay Area</span></div><div><strong>${short(total)}</strong><span>in total sales</span></div></div>
<h2>In San Francisco</h2>
${saleGrid(sfPicks, false)}
<details class="sale-city"><summary>All San Francisco sales <small>${sfCity.list.length} sales - ${short(sfCity.sum)}</small></summary>${cityList(sfCity)}</details>
<aside class="tool-cta"><strong>Thinking of selling yours?</strong><span>Start with a free valuation and a plan. No cost and no obligation.</span><a class="btn" href="/home-value/">Get a free home valuation</a></aside>
<h2>Around the Bay</h2>
<div class="sale-feature">${featured.map(f => `<figure><img src="${f.img}" alt="${esc(f.alt)}" width="900" height="412" loading="lazy"><figcaption><strong>${esc(f.street)}, ${esc(f.city)}</strong><span>${usd(f.price)} - ${esc(f.note)}</span></figcaption></figure>`).join('')}</div>
${others.map(c => `<details class="sale-city"><summary>${esc(c.city)} <small>${c.list.length} ${c.list.length === 1 ? 'sale' : 'sales'} - ${short(c.sum)}</small></summary>${cityList(c)}</details>`).join('\n')}
<p class="small">These are the Minchen Team's combined past sales (Steven Minchen, CA DRE #01367542, and Kelly Minchen, CA DRE #01811086). James Rasmussen is a member of the team. Some sales closed while team members were at earlier brokerages.</p>
${talkBlock('Work with the team', 'Selling')}`;
  write('minchen-team-sales/index.html', articlePage({
    title: 'Minchen Team sales | James Rasmussen, Compass', description: pages[pages.length - 1].meta.description, pathName,
    jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: 'Minchen Team sales', description: pages[pages.length - 1].meta.description, about: { '@id': abs('/#agent') } }],
    crumbs: `<div class="crumbs"><a href="/">Home</a></div>`, body
  }));
}

// ---------- neighborhood guides ----------
// neighborhoods/*.md: title, description, slug, area (e.g. San Francisco, Marin), order, intro (one line for the hub card), draft.
// Every guide ends with a Sources list. Keep them accurate and specific; no prices or market stats that go stale.
// After each guide: the team's verified sales (credited to the team), a few other guides, and a direct contact line.
// The same schools and weather as on the home page's neighborhoods (data/city-info.json, texts also in assets/city.js), right under a guide's first paragraph
const hoodInfo = JSON.parse(fs.readFileSync(path.join(root, 'data/city-info.json'), 'utf8'));
function hoodFacts(p) {
  const f = hoodInfo[p.meta.slug]; if (!f) return '';
  const out = (u, t) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`;
  const rate = f.schools.map(([n, code, mi, gr, e, m]) => `<tr><th scope="row">${e ? out(`https://www.caschooldashboard.org/reports/3868478${code}/2026`, esc(n)) : esc(n)}<small>${gr}, ${mi < .1 ? 'under 0.1' : mi} mi</small></th>${e ? `<td><i class="${e}"></i>${e}</td><td><i class="${m}"></i>${m}</td>` : '<td colspan="2">Opened August 2026, not rated yet</td>'}</tr>`).join('');
  return `<section class="hood-facts" aria-label="Schools and weather">
<div><h2>Schools close by</h2><table><thead><tr><th scope="col">Public elementary</th><th scope="col">English</th><th scope="col">Math</th></tr></thead><tbody>${rate}</tbody></table>
<p>State ratings for 2026, from red (lowest) through orange, yellow and green to blue (highest). They count this year's test results and the change from last year. Living nearby doesn't guarantee a seat. ${out('https://www.sfusd.edu/schools/enroll/apply', 'How enrollment works')}</p></div>
<div><h2>Weather</h2><dl><div><dt>Average summer high</dt><dd>${f.hi[0]}&deg;F</dd></div><div><dt>Average fall high</dt><dd>${f.hi[1]}&deg;F</dd></div><div><dt>Winter high / low</dt><dd>${f.hi[2]}&deg;F / ${f.lo}&deg;F</dd></div><div><dt>Summer fog, low cloud</dt><dd>about ${f.fog} hours a day</dd></div></dl></div>
<p class="src">The three schools are the closest to the middle of the neighborhood, chosen the same way for every guide. Charter and private schools aren't included. Ratings: ${out('https://www.caschooldashboard.org/reports/38684780000000/2026', 'California School Dashboard')}, October 2026. Temperatures: 1991-2020 averages, ${out('https://prism.oregonstate.edu', 'PRISM Group, Oregon State University, prism.oregonstate.edu')}, accessed December 24, 2026. Fog: June to September 1999-2009, read from a map by the ${out('https://www.usgs.gov/media/images/fog-and-low-cloud-cover-flcc-map-san-francisco-bay-area', 'U.S. Geological Survey')}. A single block can differ.</p></section>`;
}
function guideNext(p) {
  const others = hoods.filter(h => h !== p).sort((a, b) => ((b.meta.area || '') === (p.meta.area || '')) - ((a.meta.area || '') === (p.meta.area || ''))).slice(0, 4);
  return `<section class="guide-next">${teamBand}
<p class="contact-strip">Questions about ${esc(p.meta.short || p.meta.title)}? Call or text <a href="tel:${cfg.phone.replace(/[^+\d]/g, '')}">${esc(cfg.phone)}</a> or email <a href="mailto:${esc(cfg.email)}">${esc(cfg.email)}</a>. Selling? <a href="/home-value/">Get a free home valuation</a>.</p>
${others.length ? `<h2>More neighborhood guides</h2><ul class="guide-links">${others.map(h => `<li><a href="/neighborhoods/${h.meta.slug}/">${esc(h.meta.title)}</a></li>`).join('')}<li><a href="/neighborhoods/">All guides</a></li></ul>` : ''}</section>`;
}
if (hoods.length) {
  for (const p of hoods) {
    const pathName = `/neighborhoods/${p.meta.slug}/`;
    if (p.meta.draft !== 'true') urls.push(pathName);
    write(`neighborhoods/${p.meta.slug}/index.html`, articlePage({
      title: pageTitle(p.meta), description: p.meta.description, pathName, noindex: p.meta.draft === 'true',
      jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: p.meta.title, description: p.meta.description, about: { '@type': 'Place', name: p.meta.place || p.meta.title }, author: { '@id': abs('/#person') } },
        { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [['Home', '/'], ['Neighborhoods', '/neighborhoods/'], [p.meta.title, pathName]].map(([name, u], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(u) })) }],
      crumbs: `<div class="crumbs"><a href="/">Home</a> / <a href="/neighborhoods/">Neighborhoods</a></div>`,
      body: `${draftBanner(p.meta)}<p class="eyebrow">${esc(p.meta.area || 'San Francisco')}</p><h1>${esc(p.meta.title)}</h1>${hoodFacts(p) ? p.html.replace(/<h2/, m => hoodFacts(p) + '\n' + m) : p.html}
${guideNext(p)}
<section class="form-block" id="talk"><h2>Thinking about ${esc(p.meta.short || p.meta.title)}?</h2><p>Tell me what you're looking for, or what your home here might be worth.</p>${leadForm('conversation')}<p class="small">Selling here? <a href="/sell/">Request a free home valuation</a>.</p></section>`
    }));
  }
  urls.push('/neighborhoods/');
  const groups = {};
  for (const p of hoods) (groups[p.meta.area || 'San Francisco'] ||= []).push(p);
  write('neighborhoods/index.html', articlePage({
    title: 'San Francisco neighborhood guides | James Rasmussen', description: 'Guides to San Francisco neighborhoods and nearby communities for home buyers and sellers: housing, streets, parks, getting around and what to check before you buy.', pathName: '/neighborhoods/',
    crumbs: `<div class="crumbs"><a href="/">Home</a></div>`,
    body: `<h1>Neighborhood guides</h1><p>Written for buyers and sellers: what the homes are like, what's nearby, and what to check before you make an offer. I add guides one at a time, so each one is worth reading.</p>
${Object.entries(groups).map(([area, list]) => `<h2>${esc(area)}</h2><div class="posts">${list.map(p => `<a class="post-card" href="/neighborhoods/${p.meta.slug}/">${p.meta.draft === 'true' ? '<time>Draft</time>' : ''}<strong>${esc(p.meta.title)}</strong><span>${esc(p.meta.intro || p.meta.description)}</span></a>`).join('')}</div>`).join('\n')}
${talkBlock('Buying or selling in one of these neighborhoods?')}`
  }));
}

// ---------- featured properties (weekly) ----------
// features/*.md, one file per featured home (see features/_template.md). Only real homes James or the Minchen Team
// has permission to market. Walkthrough and clips are YouTube video ids (Netlify bandwidth costs credits, YouTube doesn't);
// photos go in assets/features/<slug>/ at 1600px wide or less.
const yt = id => `<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${esc(id)}" title="Video" loading="lazy" allow="accelerometer; encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`;
const list = v => (v || '').split('|').map(x => x.trim()).filter(Boolean);
if (featureHub) {
  for (const p of features) {
    const m = p.meta, pathName = `/featured-properties/${m.slug}/`;
    if (m.draft !== 'true') urls.push(pathName);
    const photos = list(m.photos), clips = list(m.clips), highlights = list(m.highlights);
    write(`featured-properties/${m.slug}/index.html`, articlePage({
      title: `${m.title} | Featured property`, description: m.description, pathName, noindex: m.draft === 'true', wide: true,
      jsonld: [{ '@context': 'https://schema.org', '@type': 'WebPage', name: m.title, description: m.description, about: { '@type': 'Residence', name: m.title, address: m.address || undefined } }],
      crumbs: `<div class="crumbs"><a href="/">Home</a> / <a href="/featured-properties/">Featured properties</a></div>`,
      body: `${draftBanner(m)}<p class="eyebrow">${esc([m.neighborhood, m.city].filter(Boolean).join(', '))}${m.status ? ` - ${esc(m.status)}` : ''}</p><h1>${esc(m.title)}</h1>
${m.price ? `<p class="feature-price">${esc(m.price)}</p>` : ''}${m.facts ? `<p class="feature-facts">${list(m.facts).map(esc).join(' <span>/</span> ')}</p>` : ''}
${m.walkthrough ? `<h2>Full walkthrough</h2>${yt(m.walkthrough)}` : ''}
${clips.length ? `<h2>Short clips</h2><div class="clips">${clips.map(yt).join('')}</div>` : ''}
${highlights.length ? `<h2>Highlights</h2><ul>${highlights.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
${photos.length ? `<h2>Photos</h2><div class="gallery">${photos.map((src, i) => `<img src="/assets/features/${esc(m.slug)}/${esc(src)}" alt="${esc(m.title)}, photo ${i + 1}" loading="lazy" decoding="async">`).join('')}</div>` : ''}
<h2>About this home</h2>${p.html}
${m.credit ? `<p class="small">${esc(m.credit)}</p>` : ''}
<section class="form-block" id="ask"><h2>Ask about this property</h2>${leadForm('property', { property: [m.title, m.address].filter(Boolean).join(', ') })}</section>`
    }));
  }
  urls.push('/featured-properties/');
  const live = features.filter(f => f.meta.draft !== 'true');
  const sample = PREVIEW && !features.length ? `<p class="draft-banner">Preview only: no properties are featured yet, so this is the layout each weekly feature will use. Nothing below is a real listing.</p>
<div class="feature-card sample"><div class="ph">Cover photo</div><div><time>Week of ...</time><strong>Property name</strong><span>Neighborhood, status and a one-line summary</span><span class="tags">Full walkthrough / Short clips / Photos / Written summary</span></div></div>` : '';
  write('featured-properties/index.html', articlePage({
    title: 'Featured properties | James Rasmussen, Compass', description: 'A San Francisco Bay Area home featured each week with a full video walkthrough, short clips, photos and a written summary.', pathName: '/featured-properties/', noindex: !live.length, wide: true,
    crumbs: `<div class="crumbs"><a href="/">Home</a></div>`,
    body: `<h1>Featured properties</h1><p>Each week I feature one home in depth: a full video walkthrough, short clips, photos and a written summary of what makes it work and what to know.</p>${sample}
<div class="feature-list">${features.map(p => { const m = p.meta, cover = list(m.photos)[0]; return `<a class="feature-card" href="/featured-properties/${m.slug}/">${cover ? `<img src="/assets/features/${esc(m.slug)}/${esc(cover)}" alt="${esc(m.title)}" loading="lazy">` : '<div class="ph"></div>'}<div><time datetime="${esc(m.date || '')}">${m.draft === 'true' ? 'Draft - ' : ''}Week of ${m.date ? fmtDate(m.date) : ''}</time><strong>${esc(m.title)}</strong><span>${esc([m.neighborhood, m.city, m.status].filter(Boolean).join(', '))}</span><span>${esc(m.description || '')}</span></div></a>`; }).join('')}</div>
<section class="form-block" id="ask"><h2>Ask about a featured property</h2>${leadForm('property', { property: 'Featured properties page' })}</section>`
  }));
}

// ---------- form thank-you (for visitors without JavaScript) ----------
write('thanks/index.html', articlePage({ title: 'Thank you | James Rasmussen', description: 'Message received.', pathName: '/thanks/', noindex: true, crumbs: '', body: `<h1>Thank you</h1><p>James has your message and will get back to you soon. If it's urgent, call or text <a href="tel:${cfg.phoneHref}">${esc(cfg.phone)}</a>.</p><p><a class="btn ghost" href="/">Back to the home page</a></p>` }));

// ---------- privacy ----------
urls.push('/privacy/');
write('privacy/index.html', articlePage({
  title: 'Privacy policy | James Rasmussen', description: 'How this website handles your information.', pathName: '/privacy/',
  crumbs: `<div class="crumbs"><a href="/">Home</a></div>`,
  body: `<h1>Privacy policy</h1><p class="meta">Last updated ${fmtDate(new Date().toISOString().slice(0, 10))}</p>
<p>This website is run by James Rasmussen, a real estate salesperson affiliated with ${esc(cfg.brokerage)}.${cfg.googleAdsTag ? '' : ' It sets no advertising or tracking cookies.'}</p>${cfg.googleAdsTag ? `
<h2>Google Ads measurement</h2><p>We run Google search ads. When you arrive from one of our ads, Google sets a cookie so we can count whether you then tapped to call or email, or sent one of our forms. We turned off ad personalization for this tag, so we don't use it to show you ads elsewhere. You can manage Google's ad settings at <a href="https://adssettings.google.com">adssettings.google.com</a>.</p>` : ''}
<h2>Contact forms</h2><p>The forms on this site (home valuation, scheduling a conversation, questions about a property) send what you type to James by email. ${cfg.netlifyForms ? 'Our hosting provider, Netlify, receives and stores each form submission so it can deliver it to James.' : ''} If the form can't send, your own email app opens with your message so you can send it yourself. We use what you send only to reply to you and help with your real estate needs, and we don't add you to any mailing list.</p>
<h2>What we collect</h2><p>If you call, email or send a form, we receive the information you choose to send, such as your name, phone number, email address, a property address and what you're looking for.</p>
${pageOn('whats-that-home-worth') ? `<h2>Home lookup</h2><p>The "What's that home worth?" page asks your browser for your camera, location and motion sensors, and only after you tap its button. The camera picture is shown on your screen only; it is never recorded, saved or sent. Your approximate location and the direction you're facing are used on your phone to work out which homes are in front of you; to look up the property, your phone sends those coordinates (or an address you type) to the City of San Francisco's open data portal, DataSF, which returns public property records, or, outside San Francisco, to OpenStreetMap's Nominatim address service, run by the OpenStreetMap Foundation, which returns the nearest address, and in Alameda County or Washington to the county's or state's public parcel map service, which returns the tax record for that parcel. That lookup doesn't go to James or our hosting provider. If you then send the valuation form, the address you chose goes to James with the rest of the form.</p>` : ''}
<p>Our hosting provider keeps standard server logs (such as IP address, browser type and pages requested) to run and protect the site. Fonts and scripts may load from a public content delivery network, which can see your IP address. Property videos play from YouTube in privacy-enhanced mode, which doesn't set YouTube cookies until you play a video.</p>
<h2>What we don't do</h2><p>We don't sell or share your personal information for advertising.</p>
<h2>Your choices</h2><p>California residents can ask what personal information we hold about them and ask us to delete it. Email <a href="mailto:${esc(cfg.email)}">${esc(cfg.email)}</a> or call <a href="tel:${cfg.phoneHref}">${esc(cfg.phone)}</a>.</p>
<h2>Changes</h2><p>We'll post any changes to this policy on this page.</p>`
}));

// ---------- home ----------
const faqs = [
  ['Who is James Rasmussen?', `James Rasmussen is a San Francisco real estate agent with Compass and a member of the Minchen Team, based at Compass's Beach Street office at Ghirardelli Square. He helps people buy and sell homes in San Francisco and nearby communities. He is also a U.S. Coast Guard licensed 100-ton master captain, a NauticEd sailing instructor and a vacation rental operator, which gives him extra depth with view homes, investment property and homes for boat owners.`],
  ['Is James Rasmussen part of a team?', `Yes. James is a member of the Minchen Team at Compass, led by Steven Minchen and Kelly Minchen. The team's combined past sales include ${vars.teamCountPlus} homes totaling more than ${vars.teamTotalPlus.replace('+', '')}.`],
  ['How does a free home valuation work?', `James prepares a comparative market analysis: how recent nearby sales and current competition compare to your home, plus a walk-through and a pricing and timing strategy. It's free, with no obligation. It is an agent's opinion of value, not a formal appraisal. Request one on the home valuation page or call ${cfg.phone}.`],
  ['Are there waterfront homes in San Francisco?', 'Very few homes in San Francisco sit right on the water, so most buyers who want to live by the bay look at homes with water or bay views. True waterfront homes, some with private docks, are found in places like Tiburon and Belvedere, with smaller pockets elsewhere around the bay.'],
  ['Can I buy a home in San Francisco to use as an Airbnb?', 'Usually not as a pure investment. San Francisco requires a short-term rental host to live in the unit as their permanent residence (the city describes this as at least 275 nights a year) and to register with the Office of Short-Term Rentals, with a limit of 90 unhosted nights a year. James checks the rules for each address with investors before an offer.'],
  ['Does James Rasmussen work with rental property investors?', 'Yes. James has close to 20 years of experience across real estate, vacation rentals and charter operations, and helps investors compare short-term, mid-term and long-term rental options that the local rules allow.'],
  ['What areas does James Rasmussen serve?', 'San Francisco, Oakland, Alameda, Sausalito, Tiburon, Belvedere, San Rafael and the Marin shoreline, and the wider San Francisco Bay Area.'],
  ['How do I contact James Rasmussen?', `Call or text ${cfg.phone}, email ${cfg.email}, or use the form on this site to schedule a conversation.`]
];
const faqLd = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) };
// Seller articles shown on the home page, in this order (only the ones that are built).
const sellerReads = ['what-a-free-home-valuation-covers', 'when-to-sell-your-san-francisco-home', 'pricing-near-san-francisco-transfer-tax-lines'].map(k => posts.find(p => p.meta.slug === k)).filter(Boolean);
// The home page's scroll ride: ready-made pictures in assets/ride3/ (kept for a year by browsers, so a new set needs a new folder name) played by assets/ride.js.
// The earlier live 3D (scene.js, bay-world.js) only comes back with a Google Maps key and ?classic.
const RIDE = PREVIEW ? 'assets/ride3/' : '/assets/ride3/';
const importMap = cfg.googleMapsKey ? `<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script><link rel="modulepreload" href="https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js" crossorigin><link rel="modulepreload" href="/assets/scene.js"><link rel="modulepreload" href="/assets/bay-world.js">` : `<link rel="preload" as="image" type="image/webp" href="${RIDE}l/000.webp" media="(orientation:landscape)"><link rel="preload" as="image" type="image/webp" href="${RIDE}p/000.webp" media="(orientation:portrait)"><style>#poster{position:fixed;left:0;right:0;top:0;height:100vh;height:100lvh;z-index:0;background:radial-gradient(farthest-corner,transparent,rgba(0,0,0,.05) 50%,rgba(0,0,0,.21)),url(${RIDE}l/000.webp) center/cover no-repeat #2a3550}@media(orientation:portrait){#poster{background-image:radial-gradient(farthest-corner,transparent,rgba(0,0,0,.05) 50%,rgba(0,0,0,.21)),url(${RIDE}p/000.webp)}}#scene{background:none;opacity:0;transition:opacity .5s}.webgl-ready #scene{opacity:1}.no-webgl #scene{display:none}#poster i{position:absolute;inset:0;background:center/cover no-repeat;opacity:0;transition:opacity .9s}#poster i.on{opacity:1}@media(prefers-reduced-motion:reduce){#scene,#poster i{transition:none}}</style><style>:root{color-scheme:only light}@media(max-width:820px){.mnav nav{max-height:calc(100dvh - 7rem)}}.progress{width:100%;transform:scaleX(0);transform-origin:0 0;will-change:transform}/* plain dark glass over the ride everywhere: frosted glass over a moving picture halved the frame rate on laptops */@media all{.panel,header.top.solid,.hero .btn.ghost,.mnav summary,.mnav nav,.team-band{-webkit-backdrop-filter:none;backdrop-filter:none}.panel{background:rgba(9,11,16,.76)}.hero .panel{background:none}header.top.solid{background:rgba(7,9,12,.82)}.hero .btn.ghost,.mnav summary{background:rgba(7,9,13,.5)}.team-band{background:rgba(7,9,13,.6)}}</style>`;
const home = `${head({ title: cfg.title, description: cfg.metaDescription || cfg.description, pathName: '/', jsonld: [agent, person, faqLd], extra: importMap })}
<body class="home"><script>${fs.readFileSync(path.join(root, 'data', 'season.js'), 'utf8').trim()}(new Date(),(location.search.match(/[?&]season=(?!today)([a-z]+)/)||[])[1]);</script><div class="progress" id="progress"></div>${cfg.googleMapsKey ? `<canvas id="scene" aria-hidden="true" data-gkey="${esc(cfg.googleMapsKey)}"></canvas><div class="loader" aria-hidden="true"></div>` : `<div id="poster" aria-hidden="true"></div><canvas id="scene" aria-hidden="true" data-ride="${RIDE}"></canvas>`}${nav('/')}
<main id="content" tabindex="-1">
<section class="chapter center hero" id="top"><div class="panel in">
<p class="who-line"><img class="portrait hero-portrait" src="/assets/james-rasmussen-240.jpg" alt="James Rasmussen, Compass real estate agent, San Francisco" width="240" height="257" fetchpriority="high"><span><strong>James Rasmussen</strong>${esc(cfg.brokerage)} real estate agent, San Francisco</span></p>
<h1>Your San Francisco home, <br><em>positioned to sell.</em></h1>
<p class="lede">Know your likely price range, what's worth fixing and what you'd net before you list, all in a written plan. I'm a ${esc(cfg.brokerage)} agent on the Minchen Team and a licensed USCG 100-ton master captain.</p>
${addrStart}
<p class="hero-alt"><a href="#contact">Schedule a conversation</a><a href="/buy/">Buying instead?</a></p>
${teamBand}
<p class="creds-line">${dre} <span>Minchen Team member</span> <span>NauticEd sailing instructor</span></p>
<p class="season-note" id="season-note" hidden></p><script>(function(){var t=document.documentElement.dataset.greeting,e=document.getElementById('season-note');if(t){e.textContent=t;e.hidden=false;}})();</script></div></section>

<div class="view" data-view="baybridge" aria-hidden="true"></div>

<section class="chapter" id="sell"><div class="panel wide">
<p class="eyebrow">Selling with me</p><h2>Know your number before you list.</h2>
<div class="paths">
<a href="/home-value/"><strong>Free valuation</strong><span>What your home is likely worth now, from recent sales near you and a walk-through.</span><em>Start with your address</em></a>
${pageOn('seller-net-sheet') ? `<a href="/seller-net-sheet/"><strong>Your net</strong><span>See what you'd walk away with after transfer tax, commission and closing costs.</span><em>Run the numbers</em></a>` : ''}
${pageOn('how-id-sell-your-home') ? `<a href="/how-id-sell-your-home/"><strong>The plan</strong><span>How I'd prepare, price and launch your home, step by step.</span><em>See the plan</em></a>` : ''}
</div>
${sellerReads.length ? `<ul class="reads">${sellerReads.map(p => `<li><a href="/blog/${p.meta.slug}/">${esc(p.meta.title)}</a></li>`).join('')}</ul>` : ''}</div></section>

<div class="view" data-view="skyline" aria-hidden="true"></div>

<section class="chapter center" id="team-sales"><div class="panel wide xl">
<p class="eyebrow">Minchen Team at ${esc(cfg.brokerage)}</p><h2>${sfSales.length} San Francisco homes sold. ${shortUsd(sfTotal)} in sales.</h2>
<p>I work on the Minchen Team, led by Steven Minchen and Kelly Minchen. These are the team's combined past sales in the city, part of ${vars.teamCount} sales and ${vars.teamTotal} across the Bay Area.</p>
${saleGrid(sfPicks.slice(0, 6))}
<a class="btn ghost" href="/minchen-team-sales/">See all team sales</a></div></section>

${pageOn('client-reviews') ? `<section class="chapter right" id="reviews"><div class="panel wide">
<p class="eyebrow">Client reviews</p><h2>In a client's words.</h2>
${shortQuote()}</div></section>

` : ''}<div class="view" data-view="alcatraz" aria-hidden="true"></div>

<section class="chapter" id="neighborhoods"><div class="panel wide">
<p class="eyebrow">Buying in San Francisco</p><h2>Know the neighborhood before you fall for the house.</h2>
<div class="posts two">${hoods.slice(0, 4).map(p => `<a class="post-card" href="/neighborhoods/${p.meta.slug}/">${p.meta.draft === 'true' ? '<time>Draft</time>' : ''}<strong>${esc(p.meta.title)}</strong><span>${esc(p.meta.intro || p.meta.description)}</span></a>`).join('')}</div>
<a class="btn ghost" href="/buy/">How I help buyers</a>${hoods.length ? `<a class="btn ghost" href="/neighborhoods/">All ${hoods.length} guides</a>` : ''}</div></section>

<div class="view" data-view="wheel" aria-hidden="true"></div>
<div class="view" data-view="ghirardelli" aria-hidden="true"></div>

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
</main>${footer}
<script>
{
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('in'); }), { threshold: .2 });
document.querySelectorAll('.panel').forEach(p => io.observe(p));
const bar = document.getElementById('progress'), head = document.querySelector('header.top');
let m = 1; const size = () => { m = Math.max(1, document.documentElement.scrollHeight - innerHeight); }; size(); addEventListener('load', size); new ResizeObserver(size).observe(document.body);
addEventListener('scroll', () => { bar.style.transform = \`scaleX(\${Math.min(1, scrollY / m)})\`; head.classList.toggle('solid', scrollY > 80); }, { passive: true });
setTimeout(() => document.documentElement.classList.add('webgl-ready'), 6000);
}
</script>
${cfg.googleMapsKey ? `<script type="module">import(location.search.includes('classic') ? '/assets/scene.js' : '/assets/scene-google.js');</script>` : '<script src="/assets/ride.js" defer></script>'}
${formScript}
<noscript><style>.panel{opacity:1;transform:none}.loader{display:none}</style></noscript>
</body></html>`;
// The home page is the city explorer (home-city.mjs). Set "home": "ride" in config.json to bring back the full scroll ride page above.
const rideMeta = k => JSON.parse(fs.readFileSync(path.join(root, 'assets', 'ride3', k + '.json'), 'utf8')).t, RIDE_FROM = 0.665; // where the ride joins the page: 0.665 just before the Ferris wheel, 0.52 brings Alcatraz back
const rideFirst = Object.fromEntries(['l', 'p'].map(k => { const t = rideMeta(k); return [k, String(t.reduce((a, v, i) => (Math.abs(v - RIDE_FROM) < Math.abs(t[a] - RIDE_FROM) ? i : a), 0)).padStart(3, '0')]; }));
const seasonScript = home.match(/<body class="home">(<script>[\s\S]*?<\/script>)/)[1], seasonNote = home.match(/<p class="season-note"[\s\S]*?<\/script>/)[0];
write('index.html', cfg.home === 'ride' ? home : cityHome({ cfg, root, esc, head, nav, footer, leadForm, formScript, bookingLink, saleGrid, sfPicks, sfSales, sfTotal, shortUsd, vars, pageOn, hoods, sellerReads, faqs, linkPhone, QUOTE, reviews, jsonld: [agent, person, faqLd], PREVIEW, link: p => PREVIEW ? relLink('index.html', p) : p, dre, rideDir: 'ride3', rideFrom: RIDE_FROM, rideFirst, seasonScript, seasonNote }));

// ---------- 404, assets, sitemap, robots, feed, llms.txt ----------
write('404.html', articlePage({ title: 'Page not found | James Rasmussen', description: 'Page not found.', pathName: '/404', crumbs: '', body: '<h1>Page not found</h1><p>Head back to the <a href="/">home page</a> or the <a href="/blog/">journal</a>.</p>', noindex: true }));
fs.cpSync(path.join(root, 'assets'), path.join(out, 'assets'), { recursive: true });
// Private preview only: the home lookup's 60-parcel DataSF sample (the preview page can't reach DataSF or use GPS).
if (PREVIEW && pageOn('whats-that-home-worth')) fs.writeFileSync(path.join(out, 'assets', 'home-scan-sample.js'), 'window.HOME_SCAN_SAMPLE=' + fs.readFileSync(path.join(root, 'data', 'home-scan-sample.json'), 'utf8').trim() + ';\n');
if (cfg.siteUrl) {
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${abs(u)}</loc></url>`).join('')}</urlset>`);
  write('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${abs('/sitemap.xml')}\n`);
} else {
  write('robots.txt', 'User-agent: *\nAllow: /\n');
}
write('feed.xml', `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>James Rasmussen - Journal</title><link>${abs('/blog/')}</link><description>San Francisco and Bay Area real estate notes for buyers, sellers, owners and investors.</description>${posts.map(p => `<item><title>${esc(p.meta.title)}</title><link>${abs('/blog/' + p.meta.slug + '/')}</link><guid>${abs('/blog/' + p.meta.slug + '/')}</guid><pubDate>${new Date(p.meta.date + 'T16:00:00Z').toUTCString()}</pubDate><description>${esc(p.meta.description)}</description></item>`).join('')}</channel></rss>`);
if (!PREVIEW) fs.writeFileSync(path.join(out, 'build.txt'), BUILD + '\n');
write('llms.txt', `# James Rasmussen - San Francisco Bay Area real estate\n\n> ${cfg.description}\n\n- Brokerage: ${cfg.brokerage}\n${cfg.dre ? `- California DRE license: #${cfg.dre}\n` : ''}- ${cfg.licensedStates}\n- Credentials: USCG 100-ton master captain; NauticEd sailing instructor; vacation rental operator\n- Areas: ${cfg.areasServed.join(', ')}\n- Contact: ${cfg.phone}, ${cfg.email}\n\n## Pages\n${pages.map(p => `- [${p.meta.title}](${abs('/' + p.meta.slug + '/')}): ${p.meta.description}`).join('\n')}${hoods.some(h => h.meta.draft !== 'true') ? `\n\n## Neighborhood guides\n${hoods.filter(h => h.meta.draft !== 'true').map(h => `- [${h.meta.title}](${abs('/neighborhoods/' + h.meta.slug + '/')}): ${h.meta.description}`).join('\n')}` : ''}\n\n## Services\n- [Free home valuation and selling strategy](${abs('/home-value/')}): a free, no-obligation valuation and strategy discussion for San Francisco sellers\n- [Schedule a conversation](${abs('/#contact')}): buyers and sellers\n\n## Journal\n${posts.map(p => `- [${p.meta.title}](${abs('/blog/' + p.meta.slug + '/')}): ${p.meta.description}`).join('\n')}\n`);
if (!cfg.dre) console.warn('WARNING: DRE license number missing in config.json - required before going live.');
console.log(`Built ${urls.length} pages, ${posts.length} posts -> dist/`);
