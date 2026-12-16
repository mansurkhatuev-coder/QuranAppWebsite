import type { PlaceBuildSpec } from './types.ts';

async function request(url: string) {
  let target = new URL(url);
  const signal = AbortSignal.timeout(15000);
  for (let hop = 0; hop < 6; hop++) {
    const response = await fetch(target, { signal, redirect: 'manual' });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      const next = new URL(location, target);
      if (next.origin !== target.origin && !(target.hostname.endsWith('.cloud.mail.ru') &&
          (next.hostname.endsWith('.cloud.mail.ru') || next.hostname.endsWith('.datacloudmail.ru')) && next.protocol === 'https:')) throw new Error('Unexpected publisher redirect');
      target = next;
      continue;
    }
    if (!response.ok) throw new Error('HTTP ' + response.status);
    return response;
  }
  throw new Error('Too many redirects');
}

export function yearLink(html: string, page: string, match: RegExp) {
  const urls = new Set<string>();
  for (const [, href] of html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    const url = new URL(href, page);
    if (url.origin === new URL(page).origin && match.test(url.pathname)) urls.add(url.href);
  }
  if (urls.size !== 1) throw new Error('Expected one dated source file, found ' + urls.size);
  return [...urls][0];
}

export async function discoverWorkbook(year: number) {
  const page = 'https://dumrt.ru/ru/help-info/prayertime/';
  return yearLink(await (await request(page)).text(), page,
    new RegExp('/vremena_namazov_RT_' + year + '(_[0-9]+)?[.]xlsx$', 'i'));
}

export async function fetchKbrPdf(year: number) {
  const page = await (await request('https://www.kbrdum.ru/')).text();
  const links = new Set<string>();
  for (const [paragraph] of page.matchAll(/<p\b[^>]*>[\s\S]*?<\/p>/gi)) {
    const text = paragraph.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ');
    if (!new RegExp('график\\s+намазов\\s+на\\s+' + year + '\\b', 'i').test(text)) continue;
    const link = paragraph.match(/href=["']https:\/\/cloud\.mail\.ru\/public\/([\w-]+\/[\w-]+)["']/i);
    if (link) links.add(link[1]);
  }
  if (links.size !== 1) throw new Error('KBR dated PDF link unavailable or ambiguous');
  const dispatcher = await (await request('https://cloud.mail.ru/api/v2/dispatcher')).json();
  const base = new URL(dispatcher.body.weblink_view[0].url);
  if (!base.hostname.endsWith('.cloud.mail.ru') || base.protocol !== 'https:') throw new Error('Unexpected public PDF host');
  const file = await request(new URL([...links][0], base).href);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > 10_000_000 || Buffer.from(bytes.slice(0, 5)).toString() !== '%PDF-') throw new Error('Unexpected KBR PDF');
  return bytes;
}

export async function checkOssetia(spec: PlaceBuildSpec, year: number): Promise<never> {
  const page = String(spec.params.index);
  const url = yearLink(await (await request(page)).text(), page,
    new RegExp('/Raspisanie_namazov_Vladikavkaz_' + year + '[.]pdf$', 'i'));
  throw new Error('Scanned calendar needs OCR and manual review before publication: ' + url);
}
