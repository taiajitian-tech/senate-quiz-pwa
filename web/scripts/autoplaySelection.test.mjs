import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { build } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const compile = file => ts.transpileModule(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const uri = code => `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const { autoPlaySelectionKey, buildAutoPlayPeople, playbackPeopleKeys, validPlaybackSequence, loadAutoPlayPeople, applyAutoPlayPortraits } = await import(uri(compile('../src/components/autoplayRoster.ts')));
const { parsePersonsJson, getAvailableTargets, formatEntranceViceMinisterName, formatLearningHeading, getLearningAnswerLines } = await import(uri(compile('../src/components/data.ts')));
const person = (id, name, extra = {}) => ({ id, name, images: [], ...extra });
const files = { senators: 'senators', representatives: 'representatives', ministers: 'ministers', viceMinisters: 'vice-ministers', parliamentarySecretaries: 'parliamentary-secretaries', councilorsOfficersList: 'councilors-officers' };

test('each requested category and their combined selection includes every member once', () => {
  const targets = ['ministers', 'viceMinisters', 'parliamentarySecretaries', 'councilorsOfficersList'];
  const rosters = Object.fromEntries(targets.map(target => [target, parsePersonsJson(JSON.parse(fs.readFileSync(new URL(`../public/data/${files[target]}.json`, import.meta.url))), target, 'basic')]));
  for (const target of targets) assert.equal(buildAutoPlayPeople({ [target]: rosters[target] }).length, rosters[target].length);
  const names = new Set(Object.values(rosters).flat().map(p => p.name.normalize('NFKC').replace(/\s/gu, '')));
  const all = buildAutoPlayPeople(rosters);
  assert.equal(all.length, names.size);
  assert.equal(new Set(all.map(p => p.name.normalize('NFKC').replace(/\s/gu, ''))).size, all.length);
  assert.ok(all.every(p => targets.includes(p.playbackTarget)));
});

test('overlapping role holders use their role record while identical numeric IDs remain distinct', () => {
  const result = buildAutoPlayPeople({ senators: [person(1, '山田 太郎', { group: 'テスト会派' })], ministers: [person(77, '山田太郎', { group: 'テスト大臣', chamber: '参議院' })], viceMinisters: [person(1, '青木 花子')] });
  assert.equal(result.length, 2);
  assert.equal(result.find(p => p.name === '山田太郎').playbackTarget, 'ministers');
  assert.equal(result.find(p => p.name === '山田太郎').group, 'テスト大臣');
  assert.equal(playbackPeopleKeys(result).length, new Set(playbackPeopleKeys(result)).size);
});

test('only selected rosters load; secretaries include both chambers in entrance mode', async () => {
  const calls = [];
  const secretaries = parsePersonsJson(JSON.parse(fs.readFileSync(new URL('../public/data/parliamentary-secretaries.json', import.meta.url))), 'parliamentarySecretaries', 'basic');
  const result = await loadAutoPlayPeople(['viceMinisters', 'parliamentarySecretaries'], 'entrance', async (target, mode) => {
    calls.push([target, mode]);
    return target === 'parliamentarySecretaries' ? secretaries : [person(999, '副大臣 太郎')];
  });
  assert.deepEqual(calls, [['viceMinisters', 'entrance'], ['parliamentarySecretaries', 'basic']]);
  assert.ok(secretaries.some(p => (p.group || '').includes('参議院')));
  assert.equal(result.length, secretaries.length + 1);
  await assert.rejects(loadAutoPlayPeople(['ministers', 'viceMinisters'], 'basic', async target => {
    if (target === 'viceMinisters') throw new Error('通信失敗');
    return [person(1, '太郎')];
  }), /通信失敗/u);
});

test('selection order shares one saved scope; corrupted or duplicate sequences cannot skip people', () => {
  assert.equal(autoPlaySelectionKey(['ministers']), 'ministers');
  assert.equal(autoPlaySelectionKey(['ministers', 'viceMinisters', 'ministers']), autoPlaySelectionKey(['viceMinisters', 'ministers']));
  assert.notEqual(autoPlaySelectionKey(['ministers']), autoPlaySelectionKey(['viceMinisters']));
  assert.ok(validPlaybackSequence([2, 0, 1], 3));
  for (const bad of [[0, 0, 2], [0, 1], [0, 1, 3], [-1, 0, 1]]) assert.equal(validPlaybackSequence(bad, 3), false);
  assert.notDeepEqual(playbackPeopleKeys([person(1, '太郎', { playbackTarget: 'senators' })]), playbackPeopleKeys([person(1, '花子', { playbackTarget: 'senators' })]));
});

await build({ entryPoints: [new URL('../src/components/AutoPlaySelection.tsx', import.meta.url).pathname], outfile: new URL('../.cache/autoplay-selection-test.mjs', import.meta.url).pathname, bundle: true, platform: 'node', format: 'esm', packages: 'external', jsx: 'automatic' });
const { default: AutoPlaySelection } = await import('../.cache/autoplay-selection-test.mjs');
test('selection screen offers requested role checkboxes in both modes and disables an empty start', () => {
  for (const appMode of ['basic', 'entrance']) {
    const render = selected => renderToStaticMarkup(createElement(AutoPlaySelection, { appMode, available: getAvailableTargets(appMode), selected, onChange() {}, onStart() {}, onBack() {} }));
    const html = render(['ministers', 'viceMinisters']);
    for (const label of ['大臣', '副大臣', '政務官（衆参）', '参議院役員']) assert.ok(html.includes(label));
    assert.equal((html.match(/checked=""/gu) || []).length, 2);
    assert.ok(html.includes('選択した対象を再生（2区分）'));
    assert.ok(render([]).includes('disabled=""'));
  }
});


test('role playback uses matching official member portraits without adding unselected people', () => {
  const selected = [person(77, '高市 早苗', { images: ['https://www.kantei.go.jp/old.jpg'], playbackTarget: 'ministers', group: '内閣総理大臣 / 衆議院' })];
  const members = [person(1, '高市早苗', { images: ['https://www.shugiin.go.jp/official.jpg'], chamber: '衆議院' }), person(2, '別の議員', { images: ['https://example.com/other.jpg'] })];
  const result = applyAutoPlayPortraits(selected, members);
  assert.equal(result.length, 1);
  assert.equal(result[0].images[0], members[0].images[0]);
  assert.equal(result[0].playbackTarget, 'ministers');
  assert.equal(result[0].group, selected[0].group);
  assert.deepEqual(selected[0].images, ['https://www.kantei.go.jp/old.jpg']);
  assert.deepEqual(applyAutoPlayPortraits(selected, []), selected);
});


await build({ entryPoints: [new URL('../src/components/AutoPlayAnswer.tsx', import.meta.url).pathname], outfile: new URL('../.cache/autoplay-answer-test.mjs', import.meta.url).pathname, bundle: true, platform: 'node', format: 'esm', packages: 'external', jsx: 'automatic' });
const { default: AutoPlayAnswer } = await import('../.cache/autoplay-answer-test.mjs');
test('autoplay vice ministers and Senate officers use entrance headings and preserve supplementary lines in both modes', () => {
  const rosters = Object.fromEntries(['viceMinisters', 'councilorsOfficersList'].map(target => [target, parsePersonsJson(JSON.parse(fs.readFileSync(new URL(`../public/data/${files[target]}.json`, import.meta.url))), target, 'basic')]));
  const items = buildAutoPlayPeople(rosters);
  const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  for (const appMode of ['basic', 'entrance']) for (const person of items) {
    const html = renderToStaticMarkup(createElement(AutoPlayAnswer, { person, appMode, items }));
    const peers = items.filter(item => item.playbackTarget === person.playbackTarget);
    const expected = person.playbackTarget === 'viceMinisters' ? formatEntranceViceMinisterName(person) : formatLearningHeading(person, person.playbackTarget, 'entrance', peers);
    assert.ok(html.includes(`>${escape(expected)}</span>`), `${appMode}: ${person.name}`);
    for (const line of getLearningAnswerLines(person, person.playbackTarget, 'entrance')) assert.ok(html.includes(escape(line)), line);
  }
});

test('unrelated surname matches in other categories do not alter officer headings', () => {
  const officer = person(1, '山田 太郎', { playbackTarget: 'councilorsOfficersList', subRole: '災害対策特別委員長', kana: 'やまだたろう' });
  const other = person(2, '山田 花子', { playbackTarget: 'ministers' });
  const html = renderToStaticMarkup(createElement(AutoPlayAnswer, { person: officer, appMode: 'basic', items: [officer, other] }));
  assert.ok(html.includes('>山田特別委員長</span>'));
  assert.ok(html.includes('山田 太郎（やまだたろう）'));
});

test('the real Senate and House members named 鬼木誠 remain separate with correct portraits', () => {
  const [senator, representative] = ['senators', 'representatives'].map(target => {
    const rows = JSON.parse(fs.readFileSync(new URL(`../public/data/${files[target]}.json`, import.meta.url)));
    return parsePersonsJson(rows, target).find(p => p.name.replace(/\s/gu, '') === '鬼木誠');
  });
  assert.ok(senator && representative);
  const senateRole = person(123, '鬼木 誠', { chamber: '参議院' });
  const selected = buildAutoPlayPeople({ senators: [senator], representatives: [representative], viceMinisters: [senateRole] });
  assert.deepEqual(selected.map(p => p.playbackTarget), ['viceMinisters', 'representatives']);
  const portraits = [{ ...senator, chamber: '参議院' }, { ...representative, chamber: '衆議院' }];
  assert.deepEqual(applyAutoPlayPortraits(selected, portraits).map(p => p.images), [senator.images, representative.images]);
  const senatorsOnly = buildAutoPlayPeople({ senators: [senator] });
  assert.deepEqual(applyAutoPlayPortraits(senatorsOnly, portraits)[0].images, senator.images);
  assert.deepEqual(applyAutoPlayPortraits(selected, [portraits[1]])[0].images, []);
});


test('entrance autoplay shares the Senate question surname rules, including Komeito Ito Takae', () => {
  const senators = parsePersonsJson([
    person(1, '山田 太郎', { kana: 'やまだたろう', party: 'テスト党' }),
    person(2, '佐藤 花子', { party: 'テスト党' }), person(3, '佐藤 次郎', { party: 'テスト党' }),
    person(4, '伊藤 孝恵', { kana: 'いとうたかえ', party: '国民民主党・新緑風会' }),
    person(5, '伊藤 孝江', { kana: 'いとうたかえ', party: '公明党' }),
  ], 'senators', 'entrance');
  // 組み合わせ再生で対象が狭くなっても、元の参議院名簿での同姓判定を使う。
  const items = buildAutoPlayPeople({ senators: senators.filter(p => p.id !== 3), representatives: [person(6, '山田 花子')] });
  for (const person of items.filter(p => p.playbackTarget === 'senators')) {
    const html = renderToStaticMarkup(createElement(AutoPlayAnswer, { person, appMode: 'entrance', items }));
    const expected = ({ 1: '山田', 2: '佐藤 花子', 4: '伊藤 孝恵', 5: '伊藤' })[person.id];
    assert.ok(html.includes(`>${expected}</span>`), person.name);
    if (person.id === 1 || person.id === 5) assert.ok(!html.includes(person.kana));
    const basicHtml = renderToStaticMarkup(createElement(AutoPlayAnswer, { person, appMode: 'basic', items }));
    assert.ok(basicHtml.includes(`>${person.name}</span>`));
  }
});
