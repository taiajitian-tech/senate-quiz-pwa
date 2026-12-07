import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cheerio from 'cheerio';

export const INDEX_URL = 'https://www.sangiin.go.jp/jpn/gikai/kon_kokkai/iin.html';
export const RELATED_URL = 'https://www.sangiin.go.jp/jpn/gikai/kon_kokkai/tiinkai.html';
const OUT = new URL('../public/data/senate-committees.json', import.meta.url);
const clean = value => value.replace(/[\s\u3000]+/gu, ' ').trim();

export function parseCommitteeIndex(html, relatedHtml = '') {
  const committees = [];
  for (const [source, related] of [[html, false], [relatedHtml, true]]) {
    const $ = cheerio.load(source);
    $('main a[href*="/current/list/l"]').each((_, element) => {
      const link = $(element);
      const card = link.closest(related ? 'section' : 'details');
      const id = link.attr('href').match(/\/l(\d+)\.htm$/u)?.[1];
      const name = clean(card.find(related ? 'h3' : 'summary').first().text());
      const category = clean(card.parent().prevAll('h2').first().text());
      // 委員会は委員会トップを正本とし、所管事項ページからは調査会・審査会のみ補う。
      if (related && ['常任委員会', '特別委員会'].includes(category)) return;
      if (!id || !name || !category) throw new Error('委員会の索引形式が変わっています');
      if (!committees.some(item => item.id === id)) committees.push({ id, name, category, sourceUrl: new URL(link.attr('href'), INDEX_URL).href });
    });
  }
  if (committees.filter(item => item.category === '常任委員会').length !== 17) throw new Error('常任委員会17件を確認できません');
  return committees;
}

export function parseCommitteeRoster(html, committee) {
  const $ = cheerio.load(html);
  $('img[alt]').each((_, element) => $(element).replaceWith($(element).attr('alt')));
  const heading = clean($('h3').first().text()).replace(/^参議院/u, '');
  if (heading.replace(/\s/gu, '') !== committee.name.replace(/\s/gu, '')) throw new Error(`${committee.name}: 名簿名が一致しません（${heading}）`);
  const date = $.root().text().match(/令和(\d+)年(\d+)月(\d+)日現在/u);
  if (!date) throw new Error(`${committee.name}: 基準日を確認できません`);
  const asOf = `${2018 + Number(date[1])}-${date[2].padStart(2, '0')}-${date[3].padStart(2, '0')}`;
  const members = [];
  $('table tr').each((_, row) => {
    const cells = $(row).children('td');
    const link = cells.find('a[href*="/profile/"]').first();
    if (!link.length) return;
    const id = Number(link.attr('href').match(/\/profile\/(\d+)\.htm/u)?.[1]);
    const name = clean(link.text());
    const role = clean(cells.eq(0).text()) || '委員';
    const party = clean(cells.eq(2).text()).replace(/^[（(]|[）)]$/gu, '');
    if (!id || !name || !party || members.some(member => member.id === id)) throw new Error(`${committee.name}: 委員名簿が不正です`);
    members.push({ id, name, role, party, profileUrl: new URL(link.attr('href'), committee.sourceUrl).href });
  });
  if (!members.length) throw new Error(`${committee.name}: 委員を取得できません`);
  return { ...committee, asOf, members };
}

export function validateCommittees(data) {
  if (!Array.isArray(data?.committees) || data.committees.length < 17) throw new Error('委員会名簿が不足しています');
  const ids = new Set();
  for (const committee of data.committees) {
    if (!committee.id || ids.has(committee.id) || !committee.name || !committee.category || !/^\d{4}-\d{2}-\d{2}$/u.test(committee.asOf) || !committee.sourceUrl?.startsWith('https://www.sangiin.go.jp/') || !committee.members?.length) throw new Error('委員会データが不正です');
    ids.add(committee.id);
    const memberIds = new Set();
    for (const member of committee.members) {
      if (!member.id || memberIds.has(member.id) || !member.name || !member.role || !member.party) throw new Error(`${committee.name}: 委員データが不正です`);
      memberIds.add(member.id);
    }
  }
}

async function fetchHtml(url) {
  const response = await fetch(url, { headers: { 'User-Agent': 'senate-quiz-pwa/1.0' }, signal: AbortSignal.timeout(25000) });
  if (!response.ok) throw new Error(`${response.status}: ${url}`);
  return response.text();
}

async function main() {
  if (process.argv.includes('--validate')) {
    validateCommittees(JSON.parse(fs.readFileSync(OUT, 'utf8')));
    console.log('委員会名簿: OK');
    return;
  }
  const [html, related] = await Promise.all([fetchHtml(INDEX_URL), fetchHtml(RELATED_URL)]);
  const index = parseCommitteeIndex(html, related);
  const committees = new Array(index.length);
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < index.length) {
      const i = next++;
      committees[i] = parseCommitteeRoster(await fetchHtml(index[i].sourceUrl), index[i]);
    }
  }));
  const data = { sourceUrl: INDEX_URL, committees };
  validateCommittees(data);
  // 全名簿の取得・検証後にのみ置換する。失敗時は公開済みの名簿を維持する。
  const temporary = fileURLToPath(OUT) + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(temporary, OUT);
  console.log(`参議院委員会: ${committees.length}件 / 延べ${committees.reduce((sum, c) => sum + c.members.length, 0)}人`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
