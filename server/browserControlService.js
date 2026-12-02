import { chromium } from 'playwright-core';

let browser = null;
let context = null;
let page = null;

async function ensurePage() {
  if (page && !page.isClosed()) {
    return page;
  }
  if (!browser || !browser.isConnected()) {
    try {
      browser = await chromium.launch({
        channel: 'chrome',
        headless: false,
        args: ['--start-maximized'],
      });
    } catch {
      browser = await chromium.launch({
        channel: 'msedge',
        headless: false,
        args: ['--start-maximized'],
      });
    }
    browser.on('disconnected', () => {
      browser = null;
      context = null;
      page = null;
    });
  }

  if (!context) {
    context = await browser.newContext({ viewport: null });
  }
  const existing = context.pages();
  page = existing.length > 0 ? existing[0] : await context.newPage();
  return page;
}

function normalizeUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) throw new Error('URL is required');
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

export async function browserOpen(rawUrl) {
  const targetUrl = normalizeUrl(rawUrl);
  const p = await ensurePage();
  await p.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 25000 });
  const title = await p.title().catch(() => '');
  const textSnippet = await p
    .evaluate(() => (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 600))
    .catch(() => '');
  return {
    url: p.url(),
    title,
    textSnippet,
  };
}

export async function browserClick({ selector, text }) {
  const p = await ensurePage();
  if (selector) {
    await p.locator(selector).first().click({ timeout: 8000 });
  } else if (text) {
    await p.getByText(text, { exact: false }).first().click({ timeout: 8000 });
  } else {
    throw new Error('Either selector or text is required to click');
  }
  await p.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
  return {
    clicked: selector || text,
    url: p.url(),
    title: await p.title().catch(() => ''),
  };
}

export async function browserType({ selector, text, pressEnter = true }) {
  const p = await ensurePage();
  const value = String(text ?? '');
  if (selector) {
    await p.locator(selector).first().fill(value, { timeout: 8000 });
    if (pressEnter) await p.locator(selector).first().press('Enter');
  } else {
    const searchSel =
      'input[type="search"], input[name="q"], textarea[name="q"], input[type="text"], input:not([type])';
    const loc = p.locator(searchSel).first();
    await loc.fill(value, { timeout: 8000 });
    if (pressEnter) await loc.press('Enter');
  }
  await p.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
  return {
    typed: value,
    url: p.url(),
    title: await p.title().catch(() => ''),
  };
}

export async function browserReadPage(maxChars = 3500) {
  const p = await ensurePage();
  const title = await p.title().catch(() => '');
  const data = await p
    .evaluate((limit) => {
      const text = (document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, limit);
      const links = Array.from(document.querySelectorAll('a[href]'))
        .slice(0, 15)
        .map((a) => ({
          text: (a.innerText || '').trim().slice(0, 60),
          href: a.href,
        }))
        .filter((l) => l.text);
      return { text, links };
    }, maxChars)
    .catch(() => ({ text: '', links: [] }));

  return {
    url: p.url(),
    title,
    ...data,
  };
}

export async function browserScroll({ direction = 'down', amount = 650 }) {
  const p = await ensurePage();
  const delta = direction === 'up' ? -Math.abs(Number(amount) || 650) : Math.abs(Number(amount) || 650);
  await p.evaluate((y) => window.scrollBy(0, y), delta);
  return { scrolled: delta, url: p.url() };
}

export async function browserClose() {
  try {
    if (browser && browser.isConnected()) {
      await browser.close();
    }
  } catch {}
  browser = null;
  context = null;
  page = null;
  return { closed: true };
}
