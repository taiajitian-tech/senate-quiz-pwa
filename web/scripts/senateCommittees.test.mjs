import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from 'esbuild';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { parseCommitteeIndex, parseCommitteeRoster, validateCommittees } from './fetchSenateCommittees.mjs';
import { compareCommitteeRecords } from './committeeChanges.mjs';
import { mergeUpdateHistory } from './generateUpdates.mjs';
const committee = { id: '0063', name: '内閣委員会', category: '常任委員会', sourceUrl: 'https://www.sangiin.go.jp/japanese/joho1/kousei/konkokkai/current/list/l0063.htm' };
const member = { id: 7010055, name: '渡辺 猛之', role: '委員長', party: '自民', profileUrl: 'https://www.sangiin.go.jp/japanese/joho1/kousei/giin/profile/7010055.htm' };
const data = members => ({ committees: [{ ...committee, asOf: '2026-12-06', members }] });

test('index ignores commented-out committees and supplements other bodies', () => {
  const cards = Array.from({ length: 17 }, (_, i) => `<details><summary>委員会${i}</summary><a href="/current/list/l${i}.htm">委員名簿</a></details>`).join('');
  const html = `<main><h2>常任委員会</h2><div>${cards}<!-- <details><summary>廃止委員会</summary><a href="/current/list/l99.htm">委員名簿</a></details> --></div></main>`;
  const related = '<main><h2>憲法審査会</h2><div><section><h3>憲法審査会</h3><a href="/current/list/l905.htm">委員名簿</a></section></div></main>';
  const index = parseCommitteeIndex(html, related);
  assert.equal(index.length, 18);
  assert.equal(index.at(-1).name, '憲法審査会');
  assert.throws(() => parseCommitteeIndex(html.replace(cards, '')), /17件/u);
});

test('roster preserves profile IDs, blank roles and glyph names; rejects wrong or empty rosters', () => {
  const html = '<h3>参議院内閣委員会</h3><p>令和8年12月6日現在</p><table><tr><td>&nbsp;</td><td><a href="../../../giin/profile/7010055.htm">渡辺　<img alt="猛" src="g.gif">之</a></td><td>（自民）</td></tr></table>';
  const result = parseCommitteeRoster(html, committee);
  assert.equal(result.asOf, '2026-12-06');
  assert.deepEqual(result.members[0], { ...member, role: '委員' });
  assert.throws(() => parseCommitteeRoster(html.replace('内閣', '予算'), committee), /名簿名/u);
  assert.throws(() => parseCommitteeRoster(html.replace('令和8年12月6日現在', ''), committee), /基準日/u);
  assert.throws(() => parseCommitteeRoster('<h3>参議院内閣委員会</h3><p>令和8年12月6日現在</p>', committee), /委員を取得/u);
});

test('notices report additions, departures and role changes, not dates or first import', () => {
  const old = data([member, { ...member, id: 2, name: '離任 太郎', role: '委員' }]);
  const next = data([{ ...member, role: '理事' }, { ...member, id: 3, name: '新任 花子', role: '委員' }]);
  const changes = compareCommitteeRecords(old, next);
  assert.deepEqual(changes.map(c => c.type).sort(), ['added', 'changed', 'removed']);
  assert.ok(changes.every(c => c.headline.includes('内閣委員会') && c.sourceUrl === committee.sourceUrl));
  assert.deepEqual(compareCommitteeRecords(null, next), []);
  assert.deepEqual(compareCommitteeRecords(old, { committees: old.committees.map(c => ({ ...c, asOf: '2026-12-07' })) }), []);
  const history = mergeUpdateHistory([], changes, '2026-12-07T00:00:00Z');
  assert.deepEqual(mergeUpdateHistory(history, [], '2026-12-08T00:00:00Z'), history);
});

test('all current members match the complete Senate roster, including role holders', () => {
  const current = JSON.parse(fs.readFileSync(new URL('../public/data/senate-committees.json', import.meta.url)));
  validateCommittees(current);
  assert.equal(current.committees.filter(c => c.category === '常任委員会').length, 17);
  const senators = JSON.parse(fs.readFileSync(new URL('../public/data/senators.json', import.meta.url)));
  const ids = new Set(senators.map(p => p.id));
  for (const c of current.committees) for (const m of c.members) assert.ok(ids.has(m.id), `${c.name}: ${m.name}`);
});

await build({ entryPoints: [new URL('../src/components/CommitteesView.tsx', import.meta.url).pathname], outfile: new URL('../.cache/committees-view-test.mjs', import.meta.url).pathname, bundle: true, platform: 'node', format: 'esm', packages: 'external', jsx: 'automatic', loader: { '.css': 'empty' }, define: { 'import.meta.env.BASE_URL': '"/"' } });
const { CommitteeMembers, CommitteePicker } = await import('../.cache/committees-view-test.mjs');
test('cards show every role and kana search, retaining unmatched members', () => {
  const c = data([member, { ...member, id: 2, name: '新任 花子', role: '委員', party: '立憲' }]).committees[0];
  const people = [{ ...member, kana: 'わたなべたけゆき', images: ['https://example.com/photo.jpg'], party: '自由民主党', district: '岐阜' }];
  const render = query => renderToStaticMarkup(createElement(CommitteeMembers, { committee: c, people, query }));
  const html = render('');
  assert.equal((html.match(/<li /gu) || []).length, 2);
  assert.ok(html.includes('委員長') && html.includes('新任 花子') && html.includes('会派：'));
  assert.ok(render('ワタナベ').includes('渡辺 猛之'));
  assert.ok(!render('ワタナベ').includes('新任 花子'));
  assert.ok(render('存在しない').includes('該当する委員はいません'));
});


test('compact view keeps the full filtered membership as tappable small cards', () => {
  const committee = data([member, { ...member, id: 2, name: '新任 花子', role: '理事' }]).committees[0];
  const render = query => renderToStaticMarkup(createElement(CommitteeMembers, { committee, people: [], query, viewMode: 'compact' }));
  const html = render('');
  assert.ok(html.includes('committees-members-compact'));
  assert.equal((html.match(/class="committees-compact-card"/gu) || []).length, 2);
  assert.ok(html.includes('新任 花子・理事の詳細'));
  assert.equal((render('新任').match(/class="committees-compact-card"/gu) || []).length, 1);
});


test('committee selection lists every committee as a grouped button with a selected state', () => {
  const current = JSON.parse(fs.readFileSync(new URL('../public/data/senate-committees.json', import.meta.url)));
  const html = renderToStaticMarkup(createElement(CommitteePicker, { committees: current.committees, selectedId: '0073', onSelect: () => {} }));
  assert.equal((html.match(/class="committees-choice"/gu) || []).length, current.committees.length);
  assert.equal((html.match(/aria-pressed="true"/gu) || []).length, 1);
  for (const committee of current.committees) assert.ok(html.includes(committee.name), committee.name);
  assert.ok(html.includes('常任委員会') && html.includes('特別委員会') && html.includes('憲法審査会'));
  assert.ok(!html.includes('<select'));
});
