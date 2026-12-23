import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { extractCommunity, isDeveloperGroup, mergeCommunityLinks } from './community.mjs';

// Validates the single-project ok-spa site published at https://yibotvt.github.io/.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'static');
const { site, projects, relatedProjects } = JSON.parse(await fs.readFile(path.join(root, '..', 'projects.json'), 'utf8'));
const manifest = JSON.parse(await fs.readFile(path.join(root, '.generated-manifest.json'), 'utf8'));
const failures = [];
const fail = message => { failures.push(message); };

const BASE = 'https://yibotvt.github.io';
const REPO = 'https://github.com/yiboTvT/ok-spa';
const LICENSE = `${REPO}/blob/main/LICENSE`;
const LOCALES = ['zh-CN', 'en', 'zh-TW'];
const LABELS = { 'zh-CN': '简体中文', en: 'English', 'zh-TW': '繁體中文' };
const prefix = locale => (locale === 'zh-CN' ? '' : `${locale}/`);
const landingRel = locale => `${prefix(locale)}index.html`;
const landingUrl = locale => `${BASE}/${prefix(locale)}`;
const docsRel = (locale, slug) => `${prefix(locale)}docs/${slug ? `${slug}/` : ''}index.html`;
const docsUrl = (locale, slug) => `${BASE}/${prefix(locale)}docs/${slug ? `${slug}/` : ''}`;
const docsSlugsFor = locale => {
  const root = `/${prefix(locale)}docs/`;
  const routes = projectEntry.docsPages?.[locale];
  if (!Array.isArray(routes) || routes.length === 0) {
    fail(`Manifest is missing documentation routes for ${locale}.`);
    return [];
  }
  const slugs = routes.map(route => {
    if (typeof route !== 'string' || !route.startsWith(root) || !route.endsWith('/')) {
      fail(`Manifest has an invalid ${locale} documentation route: ${route}`);
      return null;
    }
    const slug = route.slice(root.length, -1);
    if (slug && !slug.split('/').every(part => /^[a-z0-9][a-z0-9-]*$/i.test(part))) {
      fail(`Manifest has an invalid ${locale} documentation slug: ${slug}`);
      return null;
    }
    return slug;
  });
  if (new Set(slugs).size !== slugs.length) fail(`Manifest has duplicate ${locale} documentation routes.`);
  return slugs.filter(slug => slug !== null);
};

async function walk(dir) {
  const files = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full)); else files.push(full);
  }
  return files;
}

function diskTarget(href, fromFile) {
  const clean = href.split('#')[0].split('?')[0];
  if (!clean || /^(?:https?:|mailto:|tel:|data:|#)/i.test(href)) return null;
  const target = clean.startsWith('/') ? path.join(root, clean.slice(1)) : path.resolve(path.dirname(fromFile), clean);
  return path.extname(target) ? target : path.join(target, 'index.html');
}

async function read(rel) {
  try { return await fs.readFile(path.join(root, rel), 'utf8'); } catch { fail(`Missing required output: ${rel}`); return ''; }
}

// ---- configuration and manifest -------------------------------------------------
if (projects.length !== 1 || projects[0].id !== 'ok-spa') fail('projects.json must contain only the ok-spa project.');
if (projects[0]?.github !== 'yiboTvT/ok-spa' || projects[0]?.outputFolder !== '' || projects[0]?.type !== 'application') fail('ok-spa must be a root-level application project for yiboTvT/ok-spa.');
if (site.url !== BASE || site.defaultLocale !== 'zh-CN') fail('The site must be served from https://yibotvt.github.io with zh-CN as default locale.');
if (relatedProjects?.length) fail('relatedProjects must be empty for the single-project site.');
if (manifest.projects.length !== 1 || manifest.projects[0].id !== 'ok-spa') fail('The generated manifest must describe exactly one project.');
const projectEntry = manifest.projects[0];
const DOC_SLUGS_BY_LOCALE = Object.fromEntries(LOCALES.map(locale => [locale, docsSlugsFor(locale)]));
if (!LOCALES.every(code => projectEntry.locales.includes(code))) fail('Manifest locales must include zh-CN, en and the automatic zh-TW translation.');
const meta = projectEntry.meta;
if (!/^v?\d/.test(meta.release || '')) fail('Manifest release version is missing.');
const setup = meta.releaseAssets?.find(asset => /Global-setup(?:-v?[\d.]+)?\.exe$/i.test(asset.name));
if (!setup || !setup.browser_download_url.startsWith(`${REPO}/releases/download/`)) fail('No Global setup installer found in the latest release assets.');

// ---- required files ---------------------------------------------------------------
const required = ['favicon.ico', 'assets/site.css', 'assets/site.js', 'assets/github-mark.svg', 'assets/qq.svg', 'assets/favicon.svg', 'assets/social/ok-spa.jpg', 'sitemap.xml', 'robots.txt', '.nojekyll'];
for (const locale of LOCALES) {
  required.push(landingRel(locale), `assets/social/ok-spa-${locale.toLowerCase()}.png`);
  for (const slug of DOC_SLUGS_BY_LOCALE[locale]) required.push(docsRel(locale, slug));
}
for (const rel of required) await fs.access(path.join(root, rel)).catch(() => fail(`Missing required output: ${rel}`));

// ---- generic page checks ----------------------------------------------------------
const files = await walk(root);
const htmlFiles = files.filter(file => file.endsWith('.html'));
const expectedPages = LOCALES.length + Object.values(DOC_SLUGS_BY_LOCALE).reduce((count, slugs) => count + slugs.length, 0);
if (htmlFiles.length !== expectedPages) fail(`Expected ${expectedPages} HTML pages, found ${htmlFiles.length}.`);
const socialSizes = {};
for (const locale of LOCALES) {
  const file = path.join(root, 'assets', 'social', `ok-spa-${locale.toLowerCase()}.png`);
  try {
    const info = await sharp(file).metadata();
    socialSizes[locale] = { format: info.format, width: info.width, height: info.height };
    if (info.format !== 'png' || info.width !== 1200 || info.height !== 630) fail(`Share image for ${locale} is not a 1200×630 PNG.`);
  } catch { fail(`Cannot read share image for ${locale}.`); }
}
try {
  const thumbnail = path.join(root, 'assets', 'social', 'ok-spa.jpg');
  const info = await sharp(thumbnail).metadata();
  if (info.format !== 'jpeg' || info.width !== 320 || info.height !== 320 || (await fs.stat(thumbnail)).size > 24 * 1024) fail('Chat thumbnail must be a 320×320 JPEG under 24 KiB.');
} catch { fail('Cannot read chat thumbnail assets/social/ok-spa.jpg.'); }

const forbidden = [
  ['ok-ww', /ok-ww/i], ['ok-nte', /ok-nte/i], ['ok-manager', /ok-manager/i], ['ok-end-field', /ok-end-field/i],
  ['ok-star-resonance', /ok-star-resonance/i], ['ok-kibo', /ok-kibo/i], ['ok-onmyoji', /ok-onmyoji/i], ['ok-gf2', /ok-gf2/i],
  ['ok-duet-night-abyss', /ok-duet-night-abyss/i], ['ok-bd2', /ok-bd2/i], ['old Els00Qan repository', /Els00Qan/i],
  ['old ok-script.com domain', /ok-script\.com/i], ['old ok-sp project id', /ok-sp(?!a)/i],
  ['framework projects anchor', /#projects"/],
  ['all-projects footer link', /all-projects/],
];
const titleSeen = new Map();
const descriptionSeen = new Map();
const cache = new Map();
for (const file of htmlFiles) {
  const rel = path.relative(root, file).split(path.sep).join('/');
  const html = await fs.readFile(file, 'utf8');
  cache.set(rel, html);
  const expectedLocale = rel.startsWith('en/') ? 'en' : rel.startsWith('zh-TW/') ? 'zh-TW' : 'zh-CN';
  const check = (condition, message) => { if (!condition) fail(`${rel}: ${message}`); };

  check(html.includes(`<html lang="${expectedLocale}"`), `expected lang="${expectedLocale}"`);
  check(/<meta charset="utf-8">/.test(html) && /<meta name="viewport"/.test(html), 'missing charset or viewport');
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1] || '';
  const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1] || '';
  check(title.includes('ok-spa'), 'title must include ok-spa');
  check(description.length > 20, 'description is missing');
  check(/<meta name="robots" content="index,follow/.test(html) && /<meta name="keywords"/.test(html), 'missing search metadata');
  check(/<meta property="og:site_name" content="ok-spa">/.test(html) && /<meta name="twitter:card" content="summary_large_image">/.test(html), 'missing social metadata');
  check(/<link rel="icon" href="[^"]+favicon\.svg" type="image\/svg\+xml">/.test(html), 'missing favicon link');

  const socialImage = html.match(/<meta property="og:image" content="https?:\/\/[^"/]+(\/assets\/social\/[^"?#]+\.png)"/)?.[1];
  check(socialImage === `/assets/social/ok-spa-${expectedLocale.toLowerCase()}.png`, 'wrong share image');
  if (socialImage) await fs.access(path.join(root, socialImage.replace(/^\//, ''))).catch(() => fail(`${rel}: missing share image ${socialImage}`));
  check(/og:image:width" content="1200"/.test(html) && /og:image:height" content="630"/.test(html) && /<meta name="twitter:image"/.test(html), 'missing share image dimensions');

  const thumbnail = new URL('/assets/social/ok-spa.jpg', site.url).href;
  const firstImage = html.match(/<img\b[^>]*>/i)?.[0] || '';
  const smallIcon = firstImage.match(/srcset="([^"]+) 1x"/)?.[1] || '';
  check(html.match(/property="og:image" content="([^"]+)"/)?.[1] === thumbnail, 'first og:image must be the chat thumbnail');
  check(html.includes(`itemprop="image" content="${thumbnail}"`) && html.includes(`rel="image_src" href="${thumbnail}"`), 'missing chat thumbnail metadata');
  check(html.includes('itemprop="name"') && html.includes('itemprop="description"'), 'missing microdata');
  check(firstImage.includes(`src="${thumbnail}"`), 'first image must be the chat thumbnail');
  check(smallIcon.includes('/assets/project-icons/ok-spa.webp'), 'missing lightweight header icon');
  if (smallIcon) await fs.access(diskTarget(smallIcon, file)).catch(() => fail(`${rel}: broken header icon ${smallIcon}`));

  const structuredData = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  check(Boolean(structuredData), 'missing structured data');
  if (structuredData) { try { JSON.parse(structuredData); } catch { fail(`${rel}: invalid structured data`); } }
  check(!/<select\b/i.test(html), 'native select found');

  const isLanding = rel === landingRel(expectedLocale);
  if (isLanding) {
    check(/<div class="custom-dropdown project-switcher" data-dropdown>[\s\S]*?<button[^>]*class="dropdown-trigger project-trigger"/.test(html), 'single-project header must keep the original project switcher');
    const parsed = structuredData ? JSON.parse(structuredData) : {};
    check(parsed['@type'] === 'SoftwareApplication' && parsed.softwareVersion === meta.release, 'landing structured data must be a SoftwareApplication with the latest version');
    check(parsed.license === LICENSE && parsed.codeRepository === REPO && parsed.operatingSystem === 'Windows', 'landing structured data metadata is incorrect');
    check(parsed.downloadUrl === setup?.browser_download_url, 'landing downloadUrl must point to the Global setup installer');
  } else {
    const parsed = structuredData ? JSON.parse(structuredData) : {};
    const types = (parsed['@graph'] || []).map(node => node['@type']);
    check(types.includes('TechArticle') && types.includes('BreadcrumbList'), 'docs structured data must contain TechArticle and BreadcrumbList');
    check(html.includes('class="breadcrumb"'), 'docs page is missing its breadcrumb');
    check(html.includes(`${REPO}/blob/`), 'docs page is missing its GitHub source link');
  }

  const footer = html.match(/<footer\b[\s\S]*?<\/footer>/)?.[0] || '';
  check(footer.includes(`href="${LICENSE}"`) && footer.includes('AGPL-3.0-or-later'), 'footer must link the AGPL-3.0-or-later license');
  check(footer.includes(`href="${REPO}"`), 'footer must link the GitHub repository');
  const footerLinks = footer.match(/<div class="footer-links">([\s\S]*?)<\/div>/)?.[1] || '';
  check((footerLinks.match(/<a\b/g) || []).length === 1, 'single-project footer should only contain the GitHub link');
  check(html.includes(`href="${REPO}"`), 'missing GitHub repository link');
  if (isLanding) {
    check(html.includes(`class="community-stars" href="${REPO}"`), 'GitHub stars must link to the repository');
    check(html.includes('class="community-updated"'), 'missing code-updated timestamp');
  }

  // Upstream credits in a documentation article are legitimate. Old project IDs
  // and external launcher names must not leak into the generated site chrome,
  // titles, or landing pages; documentation articles may name a supported launcher.
  const shell = html.replace(/<article\b[\s\S]*?<\/article>/i, '');
  const attributionAllowed = new Set(['old Els00Qan repository', 'old ok-sp project id', 'ok-manager']);
  for (const [name, pattern] of forbidden) if (pattern.test(attributionAllowed.has(name) ? shell : html)) fail(`${rel}: contains leftover ${name}`);

  for (const [, value] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const target = diskTarget(value, file);
    if (!target) continue;
    await fs.access(target).catch(() => fail(`${rel}: broken internal link ${value}`));
  }

  const cleanTitle = title.replace(/\s+/g, ' ');
  const cleanDescription = description.replace(/\s+/g, ' ');
  if (titleSeen.has(cleanTitle)) fail(`Duplicate title in ${rel} and ${titleSeen.get(cleanTitle)}.`); else titleSeen.set(cleanTitle, rel);
  if (descriptionSeen.has(cleanDescription)) fail(`Duplicate description in ${rel} and ${descriptionSeen.get(cleanDescription)}.`); else descriptionSeen.set(cleanDescription, rel);
}

// ---- landing pages ----------------------------------------------------------------
const zh = cache.get(landingRel('zh-CN')) || '';
const en = cache.get(landingRel('en')) || '';
const tw = cache.get(landingRel('zh-TW')) || '';

for (const [locale, html] of [['zh-CN', zh], ['en', en], ['zh-TW', tw]]) {
  if (!html) continue;
  const check = (condition, message) => { if (!condition) fail(`${locale} landing: ${message}`); };
  const prefixPath = prefix(locale);
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  check(canonical === landingUrl(locale), `canonical should be ${landingUrl(locale)}`);
  for (const other of LOCALES) check(html.includes(`<link rel="alternate" hreflang="${other}" href="${landingUrl(other)}">`), `missing hreflang ${other}`);
  check(html.includes(`<link rel="alternate" hreflang="x-default" href="${landingUrl('zh-CN')}">`), 'missing x-default hreflang');
  check((html.match(/class="feature-card"/g) || []).length === 4, 'expected four feature cards');
  check((html.match(/class="feature-icon"/g) || []).length === 4, 'expected four feature icons');
  const faqBlock = html.match(/<div class="faq-content markdown-body">([\s\S]*?)<\/div>/)?.[1] || '';
  check((faqBlock.match(/<h2\b/g) || []).length === 8, 'landing FAQ should answer eight questions');
  check(/<div class="cta">[\s\S]*?href="\.\/docs\/getting-started\/"/.test(html), 'landing is missing its localized quick-start CTA');
  check(html.includes(`href="./${prefixPath === '' ? '' : ''}docs/"`), 'landing should link to its localized docs');
  for (const other of LOCALES) check(html.includes(`data-language-code="${other}"`), `missing language switcher option ${other}`);
  check(html.includes(`<strong>${meta.release}</strong>`), 'download button must show the latest version');
  check(/data-language-routing/.test(html) === (locale === 'zh-CN'), 'only the default zh-CN landing should auto-route by browser language');
  if (locale === 'zh-CN') check(/data-language-routing[\s\S]*select\('zh-CN'\)/.test(html), 'zh-CN routing script should fall back to zh-CN');
  check(html.includes(`href="${REPO}"`), 'missing repository link');
}

if (zh) {
  const check = (condition, message) => { if (!condition) fail(`zh-CN landing: ${message}`); };
  check(zh.includes('<title>ok-spa — 白银之城 · Windows 桌面助手</title>'), 'unexpected title');
  check(/<h1 class="hero-title-single"><span>白银之城<\/span><span class="gradient-text">自动化助手<\/span><\/h1>/.test(zh), 'hero title is not the ok-spa copy');
  for (const phrase of ['辅助战斗', '六步日常任务', '历练 · 咖啡 · 卡牌', '常驻辅助与桌面体验']) check(zh.includes(`<h3>${phrase}</h3>`), `missing feature ${phrase}`);
  for (const phrase of ['仅支持简体中文游戏界面', '自动化可能违反游戏条款并导致封号', '辅助战斗可自动锁定目标', '六步日常任务', '默认只读预览', '目前仅有离线测试', '剧情仅在开启 Skip Story 后跳过', 'Windows 桌面应用', '面向 16∶9 游戏画面并保留 16∶10 历史兼容']) check(zh.includes(phrase), `missing copy phrase ${phrase}`);
  check(zh.includes('data-download-chooser-open') && /class="button primary download-open"[^>]*>下载最新版本<strong>v?[\d.]+<\/strong>/.test(zh), 'zh-CN should open the versioned download chooser');
  const dialog = zh.match(/<dialog class="download-dialog"[\s\S]*?<\/dialog>/)?.[0] || '';
  check(dialog.includes(`href="${setup?.browser_download_url}" data-download-source="github"`), 'zh-CN dialog is missing the GitHub Global installer');
  check(dialog.includes('GitHub · 国际版 Global') && dialog.includes(setup?.name || ''), 'zh-CN dialog should label the Global build and show the installer name');
  check(!dialog.includes('大陆版'), 'zh-CN dialog must not offer a Mainland build that does not exist');
  check(!zh.includes('data-download-warning'), 'ok-spa must not require the ok-ww risk confirmation dialog');
  const zhQQ = zh.match(/<a class="community-chip qq"[^>]*>[\s\S]*?<\/a>/g) || [];
  check(zhQQ.length === 1 && zhQQ[0].includes('href="https://qm.qq.com/q/gkZUCKG3x6"') && zhQQ[0].includes('<span>群230128311</span>'), 'zh-CN should expose exactly one clickable QQ group invite');
  check(!zh.includes('data-copy='), 'zh-CN must not render a second QQ copy button');
  check(zh.includes('class="button community-button"') === false, 'single project should not link to a framework community page');
  check(!zh.includes('ok-sp.exe'), 'old ok-sp executable name leaked into landing');
}
if (en) {
  const check = (condition, message) => { if (!condition) fail(`en landing: ${message}`); };
  check(en.includes('<title>ok-spa — Silver Palace · Windows desktop assistant</title>'), 'unexpected title');
  check(/<h1><span class="title-line">Silver Palace<\/span><span class="title-line gradient-text">automation assistant<\/span><\/h1>/.test(en), 'hero title is not the ok-spa copy');
  for (const phrase of ['Assisted combat', 'Six Daily Tasks', 'Training · Coffee · Cards', 'Always-on help & desktop']) check(en.includes(`<h3>${phrase}</h3>`), `missing feature ${phrase}`);
  for (const phrase of ['Requires the Simplified Chinese game interface', 'lead to account bans', 'Auto Lock is on by default', 'Six Daily Tasks', 'read-only previews', 'currently has offline tests only', 'Story is skipped only when Skip Story is enabled', '16∶9 game screens with legacy 16∶10 compatibility', 'experimental OCR steps, off by default']) check(en.includes(phrase), `missing copy phrase ${phrase}`);
  check(!en.includes('data-download-chooser') && en.includes('class="dropdown-menu download-menu"'), 'en should use the direct GitHub download split button');
  check(new RegExp(`class="button primary download-main"[^>]*href="${(setup?.browser_download_url || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(en), 'en download-main must point to the Global setup installer');
  check(en.includes('data-downloading-label="Downloading…"') && en.includes('<small>Global</small>'), 'en download control is missing its state label or Global tag');
  check((en.match(/data-download-link/g) || []).length === 2, 'en should expose exactly one Global download in the main button and one in the menu');
  check(!en.includes('data-copy=') && !en.includes('community-chip qq'), 'en must not render a QQ community button');
  check(!en.includes('China'), 'en must not offer a China build that does not exist');
}
if (tw) {
  const check = (condition, message) => { if (!condition) fail(`zh-TW landing: ${message}`); };
  check(tw.includes('<title>ok-spa — 白銀之城 · Windows 桌面助手</title>'), 'unexpected title');
  check(/<span>白銀之城<\/span><span class="gradient-text">自動化助手<\/span>/.test(tw), 'hero title is not translated to Traditional Chinese');
  for (const phrase of ['輔助戰鬥', '六步日常任務', '歷練 · 咖啡 · 卡牌', '常駐輔助與桌面體驗']) check(tw.includes(`<h3>${phrase}</h3>`), `missing feature ${phrase}`);
  for (const phrase of ['僅支援簡體中文遊戲介面', '自動化可能違反遊戲條款並導致封號', '目前僅有離線測試', 'Windows 桌面應用', '面向 16∶9 遊戲畫面並保留 16∶10 歷史相容']) check(tw.includes(phrase), `missing translated copy phrase ${phrase}`);
  const twQQ = tw.match(/<a class="community-chip qq"[^>]*>[\s\S]*?<\/a>/g) || [];
  check(twQQ.length === 1 && twQQ[0].includes('href="https://qm.qq.com/q/gkZUCKG3x6"') && twQQ[0].includes('<span>群230128311</span>'), 'zh-TW should expose exactly one clickable QQ group invite');
  check(!tw.includes('data-copy='), 'zh-TW must not render a second QQ copy button');
  check(new RegExp(`class="button primary download-main"[^>]*href="${(setup?.browser_download_url || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(tw), 'zh-TW download-main must point to the Global setup installer');
  check(!tw.includes('data-download-chooser') && tw.includes('class="dropdown-menu download-menu"'), 'zh-TW should use the direct download split button');
  check(!/自动化助手|辅助战斗|仅支持简体中文游戏界面/.test(tw), 'zh-TW still contains untranslated Simplified Chinese copy');
}

// ---- documentation pages ----------------------------------------------------------
for (const locale of LOCALES) {
  const index = cache.get(docsRel(locale, '')) || '';
  if (index) {
    for (const other of LOCALES) {
      if (!index.includes(`<link rel="alternate" hreflang="${other}" href="${docsUrl(other, '')}">`)) fail(`${locale} docs index: missing hreflang ${other}`);
    }
    for (const slug of DOC_SLUGS_BY_LOCALE[locale].filter(Boolean)) {
      if (!index.includes(`href="./${slug}/"`)) fail(`${locale} docs index: missing navigation link ./${slug}/`);
    }
    if (!index.includes('href="./getting-started/"') || !index.includes('href="./tasks/"')) fail(`${locale} docs index: missing task-oriented entry links`);
  }
  for (const slug of DOC_SLUGS_BY_LOCALE[locale]) {
    const rel = docsRel(locale, slug);
    const html = cache.get(rel);
    if (!html) continue;
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    if (canonical !== docsUrl(locale, slug)) fail(`${rel}: canonical should be ${docsUrl(locale, slug)}`);
    if (!html.includes(`<html lang="${locale}"`)) fail(`${rel}: wrong html lang`);
    if (!html.includes(`href="../../"`) && !html.includes(`href="../"`)) fail(`${rel}: missing relative back link to the landing page`);
    if (html.includes('!!!') || /\{#[\w-]+\}/.test(html)) fail(`${rel}: raw MkDocs-only syntax leaked into the page`);
  }
}
if (!(cache.get(docsRel('zh-CN', '')) || '').includes('把游戏里的重复操作整理成可以随时启动、暂停和停止的任务')) fail('zh-CN docs index lost its Chinese content.');
if (!(cache.get(docsRel('en', '')) || '').includes('turns repetitive in-game actions into tasks you can start, pause, and stop')) fail('en docs index lost its English content.');
if (!(cache.get(docsRel('zh-TW', '')) || '').includes('把遊戲裡的重複操作整理成可以隨時啟動、暫停和停止的任務')) fail('zh-TW docs index is not translated.');
if ((cache.get(docsRel('zh-TW', 'coffee')) || '').includes('自动完成')) fail('zh-TW docs subpages are not translated.');
if (!(cache.get(docsRel('zh-CN', 'coffee')) || '').includes('咖啡工坊')) fail('zh-CN coffee docs page is missing.');
if (!(cache.get(docsRel('en', 'coffee')) || '').includes('Coffee')) fail('en coffee docs page is missing.');
if ((cache.get(docsRel('zh-CN', 'coffee')) || '').includes('daily.webp') || (cache.get(docsRel('zh-CN', 'coffee')) || '').includes('src="images/')) fail('docs images should be rewritten to existing site assets.');
const zhFaq = cache.get(docsRel('zh-CN', 'faq')) || '';
const enFaq = cache.get(docsRel('en', 'faq')) || '';
if (!zhFaq.includes('只有开启任务设置中的') || zhFaq.includes('自动跳过剧情启用后')) fail('zh-CN FAQ does not describe opt-in story skipping.');
if (!enFaq.includes('Only when Skip Story is enabled') || enFaq.includes('When Auto Skip Story is enabled')) fail('en FAQ does not describe opt-in story skipping.');
if (!/自动历练[^。]{0,20}没有只读模式/.test(zhFaq) || !/Auto Training[^.]{0,80}no read-only mode/.test(enFaq)) fail('FAQ must distinguish Auto Training from read-only previews.');

// ---- sitemap, robots, assets ------------------------------------------------------
const sitemap = await read('sitemap.xml');
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
const expectedUrls = [];
for (const locale of LOCALES) {
  expectedUrls.push(landingUrl(locale));
  for (const slug of DOC_SLUGS_BY_LOCALE[locale]) expectedUrls.push(docsUrl(locale, slug));
}
for (const url of expectedUrls) if (!sitemapUrls.includes(url)) fail(`Sitemap is missing ${url}`);
if (sitemapUrls.length !== expectedUrls.length) fail(`Sitemap should list ${expectedUrls.length} URLs, found ${sitemapUrls.length}.`);
if (!/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(sitemap)) fail('Sitemap entries are missing last-modified dates.');
if (/<loc>[^<]*\s[^<]*<\/loc>/.test(sitemap)) fail('Sitemap contains unencoded whitespace in <loc>.');
const robots = await read('robots.txt');
if (!robots.includes('Sitemap: https://yibotvt.github.io/sitemap.xml') || !/Allow: \//.test(robots)) fail('robots.txt is missing its sitemap reference.');

const css = await read('assets/site.css');
const js = await read('assets/site.js');
if (/fonts\.(?:googleapis|gstatic)\.com|@import\s+url\(/i.test(css) || htmlFiles.some(file => /fonts\.(?:googleapis|gstatic)\.com/i.test(cache.get(path.relative(root, file).split(path.sep).join('/')) || ''))) fail('Site must not depend on remote font files.');
if (!/--font-sans:\s*system-ui/.test(css) || !/--font-mono:\s*ui-monospace/.test(css)) fail('System font stacks are missing.');
if (!/site\.css\?v=[a-f0-9]{10}"/.test(zh) || !/site\.js\?v=[a-f0-9]{10}"/.test(zh)) fail('Shared CSS/JS assets do not use stable content-hash versioning.');
if (!/localStorage\.setItem\('ok-language', link\.dataset\.languageCode\)/.test(js)) fail('Manual language preference is not persisted.');
if (!/control\.dataset\.downloading === 'true'/.test(js) || !/toggle\.disabled = true/.test(js)) fail('Download controls do not prevent repeated clicks.');
const projectIconFiles = (await fs.readdir(path.join(root, 'assets', 'project-icons'))).filter(file => /\.(?:png|webp|jpg|jpeg)$/i.test(file));
if (projectIconFiles.length !== 1 || projectIconFiles[0] !== 'ok-spa.webp') fail('Only the ok-spa project icon should be generated.');
for (const file of projectIconFiles) {
  if (file !== file.toLowerCase()) fail(`Project icon filename is not lowercase: ${file}`);
  const icon = await fs.stat(path.join(root, 'assets', 'project-icons', file));
  if (icon.size > 20 * 1024) fail(`Project icon is not compressed: ${file} (${icon.size} bytes).`);
}
if (!/\.hero[^}]*z-index:\s*2[^}]*overflow:\s*visible/.test(css)) fail('Hero dropdowns can be covered by the following section.');
if (!/\.feature-card[^}]*grid-template-columns:\s*45px/.test(css)) fail('Feature cards are not using the compact horizontal layout.');

// ---- workflow ---------------------------------------------------------------------
const workflow = await fs.readFile(path.join(root, '..', '.github', 'workflows', 'deploy.yml'), 'utf8');
if (/npm run deploy|DEPLOY_(?:HOST|USER|PASSWORD|PRIVATE_KEY|PATH)/.test(workflow)) fail('Workflow must stay GitHub Pages-only.');
if (!/push:\s*\n\s*branches:\s*\[main\]/.test(workflow) || !/workflow_dispatch:/.test(workflow) || !/schedule:\s*\n\s*-\s*cron:/.test(workflow)) fail('Workflow must run on push, manual dispatch and schedule.');
if (!/actions\/configure-pages@v6/.test(workflow) || !/actions\/deploy-pages@v5/.test(workflow)) fail('Workflow uses an outdated Pages configuration action.');
if (!/actions\/upload-pages-artifact@v5[\s\S]*?path:\s*static[\s\S]*?include-hidden-files:\s*true/.test(workflow)) fail('Workflow must upload the static directory including dotfiles.');
if (!/id:\s*deployment[\s\S]*?continue-on-error:\s*true[\s\S]*?id:\s*deployment_retry[\s\S]*?if:\s*steps\.deployment\.outcome == 'failure'/.test(workflow)) fail('GitHub Pages deployment does not retry after a transient failure.');
if (!/GITHUB_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}/.test(workflow) || !/npm test/.test(workflow)) fail('Workflow must generate with GITHUB_TOKEN and run the validation tests.');
if (!/pages:\s*write/.test(workflow) || !/id-token:\s*write/.test(workflow)) fail('Workflow is missing GitHub Pages permissions.');
if (!/TARGET_REPO_ISSUES_TOKEN is not configured; skipping/.test(workflow)) fail('Workflow must skip cross-repository issue reporting when its optional token is missing.');

// ---- community classification --------------------------------------------------------
// Maintainer invitations in README ("QQ 开发群 …") must never render as user QQ invites.
const discoveryCases = [
  ['**招募共同维护者：** 请通过 [QQ 开发群 1140933253](https://qm.qq.com/q/y2ywxNbINq) 联系我们。', '1140933253'],
  ['參與維護請聯繫 [QQ 開發群 1140933253](https://qm.qq.com/q/y2ywxNbINq)。', '1140933253'],
  ['Join the [QQ developer group 1140933253](https://qm.qq.com/q/y2ywxNbINq).', '1140933253'],
  ['开发者 QQ 群：1140933253', '1140933253'],
];
for (const [markdown, number] of discoveryCases) {
  const link = extractCommunity(markdown).find(item => item.type === 'qq' && item.value === number);
  if (!isDeveloperGroup(link)) fail(`Maintainer QQ group was not classified as a developer group: ${markdown}`);
}
const userQQ = { type: 'qq', value: '230128311', url: 'https://qm.qq.com/q/gkZUCKG3x6' };
const merged = mergeCommunityLinks([userQQ], extractCommunity(discoveryCases[0][0]));
if (!merged.some(link => link.value === '230128311' && !isDeveloperGroup(link) && link.url === userQQ.url) || !merged.some(link => link.value === '1140933253' && isDeveloperGroup(link))) fail('Merging a discovered maintainer group changed the configured user QQ invite.');
if (!extractCommunity('加入 [QQ 群 230128311](https://qm.qq.com/q/gkZUCKG3x6)').some(link => link.value === '230128311' && !isDeveloperGroup(link))) fail('A user QQ group was misclassified as a developer group.');
if (failures.length) {
  console.error([...new Set(failures)].slice(0, 60).join('\n'));
  process.exit(1);
}
console.log(`Validated ${htmlFiles.length} HTML pages, internal assets and workflow for the ok-spa site.`);
