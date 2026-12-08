import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const source = fs.readFileSync(new URL('../src/components/updateNotices.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } }).outputText;
const { getNoticeKey, newestNoticesFirst, readNoticeKeys, markNoticesRead, noticePresentation, buildNoticeEntries, committeeChangeSections } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const item = (id, date) => ({ id, detectedAt: date, target: 'ministers', name: 'テスト太郎', type: 'changed', summary: id });
const memory = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
};

test('newest changes precede old manual announcements regardless of payload order', () => {
  const old = item('old', '2026-11-01T00:00:00Z');
  const latest = item('latest', '2026-11-15T00:00:00Z');
  const manual = { target: 'notice', name: '2026年10月27日：印刷機能', type: 'changed', summary: '案内' };
  const input = [manual, old, latest];
  assert.deepEqual(newestNoticesFirst(input), [latest, old, manual]);
  assert.deepEqual(input, [manual, old, latest]);
});

test('read notices stay read after reordering, regenerating, and adding another change', () => {
  const storage = memory();
  const first = item('one', '2026-11-01T00:00:00Z');
  const second = item('two', '2026-11-02T00:00:00Z');
  markNoticesRead([first], '2026-11-01T00:00:00Z', storage);
  const read = readNoticeKeys([second, first], '2026-11-15T00:00:00Z', storage);
  assert.ok(read.has(getNoticeKey(first)));
  assert.ok(!read.has(getNoticeKey(second)));
  assert.equal([second, first].filter(item => !read.has(getNoticeKey(item))).length, 1);
  markNoticesRead([second, first], '2026-11-15T00:00:00Z', storage);
  assert.equal(readNoticeKeys([first, second], '2026-11-16T00:00:00Z', storage).size, 2);
});

test('old confirmation dates migrate without hiding a newer event', () => {
  const storage = memory();
  storage.setItem('updates_last_seen_generated_at_v1', '2026-11-02T00:00:00Z');
  const old = item('old', '2026-11-01T00:00:00Z');
  const next = item('next', '2026-11-03T00:00:00Z');
  const read = readNoticeKeys([next, old], '2026-11-03T00:00:00Z', storage);
  assert.ok(read.has(getNoticeKey(old)));
  assert.ok(!read.has(getNoticeKey(next)));
});

test('undated announcements keep the same read key when only the file timestamp changes', () => {
  const storage = memory();
  const manual = { target: 'notice', name: 'お知らせ', type: 'changed', summary: '同じ内容' };
  markNoticesRead([manual], '2026-11-01T00:00:00Z', storage);
  assert.ok(readNoticeKeys([manual], '2026-11-15T00:00:00Z', storage).has(getNoticeKey(manual)));
  assert.ok(!readNoticeKeys([manual], '2026-11-15T00:00:00Z', storage).has(getNoticeKey({ ...manual, summary: '新しい内容' })));
});

test('comparison shows changed duties while full concurrent roles remain in details', () => {
  const notice = { ...item('one', '2026-11-15T00:00:00Z'), changes: [{ field: 'role', label: '役職', before: '兼務 / 旧役職', after: '兼務 / 新役職' }] };
  const view = noticePresentation(notice);
  assert.match(view.headline, /新役職/u);
  assert.equal(view.comparison.before, '旧役職');
  assert.equal(view.comparison.after, '新役職');
  assert.equal(notice.changes[0].after, '兼務 / 新役職');
  assert.equal(view.effectiveAt, '');
  assert.doesNotMatch(view.headline, /就任|退任/u);
});

test('verified headlines and effective dates do not change the stable read identity', () => {
  const notice = item('known', '2026-11-15T00:00:00Z');
  const enriched = { ...notice, headline: 'テスト太郎氏が新役職に就任', effectiveAt: '2026-11-02' };
  assert.equal(getNoticeKey(enriched), getNoticeKey(notice));
  assert.equal(noticePresentation(enriched).effectiveAt, '2026-11-02');
  assert.equal(noticePresentation(enriched).headline, enriched.headline);
});


const committeeItem = (id, name, type, committeeName, detectedAt, changes = []) => ({
  id, name, type, target: 'senateCommittees', targetLabel: '参議院の委員会',
  headline: `${committeeName}：${name}氏の変更`, summary: id, detectedAt, changes,
  sourceUrl: `https://www.sangiin.go.jp/japanese/joho1/kousei/konkokkai/current/list/l${committeeName === '内閣委員会' ? '0063' : '0064'}.htm`,
});

test('committee notices group interleaved additions and departures within one batch only', () => {
  const date = '2026-12-08T04:00:00Z';
  const add = committeeItem('add', '加入 太郎', 'added', '内閣委員会', date);
  const remove = committeeItem('remove', '離任 花子', 'removed', '内閣委員会', date);
  const other = committeeItem('other', '別の 太郎', 'added', '総務委員会', date);
  const older = committeeItem('older', '前日 花子', 'removed', '内閣委員会', '2026-12-07T04:00:00Z');
  const minister = item('minister', '2026-12-08T05:00:00Z');
  const input = [older, add, minister, other, remove];
  const before = JSON.stringify(input);
  const entries = buildNoticeEntries(input);
  assert.equal(entries.length, 4);
  assert.equal(entries[0].items[0].id, 'minister');
  assert.deepEqual(entries[1].items.map(item => item.id), ['add', 'remove']);
  assert.equal(entries.at(-1).items[0].id, 'older');
  assert.deepEqual(committeeChangeSections(entries[1].items).map(section => section.label), ['加入', '離任']);
  assert.equal(JSON.stringify(input), before);
  assert.equal(buildNoticeEntries([add, { ...add }])[0].items.length, 1);
});

test('regrouping preserves read identities and a later committee batch remains unread', () => {
  const storage = memory();
  const first = committeeItem('first', '太郎', 'added', '内閣委員会', '2026-12-07T04:00:00Z');
  const second = committeeItem('second', '花子', 'removed', '内閣委員会', first.detectedAt);
  markNoticesRead([first, second], first.detectedAt, storage);
  const later = committeeItem('later', '次郎', 'added', '内閣委員会', '2026-12-08T04:00:00Z');
  const items = [second, later, first];
  const seen = readNoticeKeys(items, later.detectedAt, storage);
  const unread = buildNoticeEntries(items).filter(entry => entry.items.some(item => !seen.has(getNoticeKey(item))));
  assert.equal(unread.length, 1);
  assert.deepEqual(unread[0].items.map(item => item.id), ['later']);
  markNoticesRead(unread[0].items, later.detectedAt, storage);
  assert.ok(buildNoticeEntries(items).every(entry => entry.items.every(item => readNoticeKeys(items, later.detectedAt, storage).has(getNoticeKey(item)))));
});

test('role and party changes are separated and unknown batches are never merged', () => {
  const role = { field: 'membership', label: '委員会での役職', before: '委員', after: '理事' };
  const party = { field: 'party', label: '会派', before: '旧会派', after: '新会派' };
  const change = committeeItem('role', '太郎', 'changed', '内閣委員会', '2026-12-08T04:00:00Z', [role, party]);
  assert.deepEqual(committeeChangeSections([change]).map(section => section.label), ['役職変更', '会派変更']);
  const missing = { ...change, detectedAt: undefined };
  assert.ok(buildNoticeEntries([missing, { ...missing, id: 'another' }]).every(entry => entry.kind === 'single'));
  assert.equal(buildNoticeEntries([{ ...change, headline: '別の表記', committeeName: '内閣委員会', committeeId: '0063' }])[0].committeeName, '内閣委員会');
});

test('current committee history retains every original event when grouped', () => {
  const payload = JSON.parse(fs.readFileSync(new URL('../public/data/updates.json', import.meta.url), 'utf8'));
  const entries = buildNoticeEntries(payload.items);
  assert.deepEqual(entries.flatMap(entry => entry.items).map(getNoticeKey).sort(), payload.items.map(getNoticeKey).sort());
  for (const entry of entries.filter(entry => entry.kind === 'committee')) {
    assert.ok(entry.items.every(item => Date.parse(item.detectedAt) === Date.parse(entry.detectedAt)));
  }
});
