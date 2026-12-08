export type NoticeIdentity = {
  id?: string;
  detectedAt?: string;
  target: string;
  name: string;
  type: string;
  summary: string;
  headline?: string;
  committeeId?: string;
  committeeName?: string;
  effectiveAt?: string;
  sourceUrl?: string;
  sourceLabel?: string;
  changes?: { field: string; label: string; before: string; after: string }[];
};

type NoticeStorage = Pick<Storage, 'getItem' | 'setItem'>;
const READ_KEY = 'updates_read_item_ids_v1';
const LEGACY_SEEN_KEY = 'updates_last_seen_generated_at_v1';

function browserStorage(): NoticeStorage | undefined {
  try { return window.localStorage; } catch { return undefined; }
}

export function getNoticeKey(item: NoticeIdentity): string {
  return item.id || JSON.stringify([item.target, item.name, item.type, item.summary]);
}

function noticeTime(item: NoticeIdentity): number {
  if (item.detectedAt) return Date.parse(item.detectedAt) || 0;
  const date = item.name.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/u);
  return date ? Date.UTC(Number(date[1]), Number(date[2]) - 1, Number(date[3])) : 0;
}

export function noticePresentation(item: NoticeIdentity) {
  const name = `${item.name.replace(/\s+/gu, '')}氏`;
  const changes = item.changes || [];
  const primary = changes.find(change => change.field === 'role') || changes[0];
  let headline = item.headline || '';
  if (!headline) {
    if (item.target === 'notice') headline = item.name.replace(/^\d{4}年\d{1,2}月\d{1,2}日[：:]\s*/u, '');
    else if (item.type === 'added') headline = primary?.field === 'role' ? `${name}：${primary.after.split(/\s*\/\s*/u)[0]}として掲載` : `${name}を一覧に追加`;
    else if (item.type === 'removed') headline = `${name}を一覧から除外`;
    else if (primary?.field === 'role') {
      const before = primary.before.split(/\s*\/\s*/u);
      const added = primary.after.split(/\s*\/\s*/u).filter(role => !before.includes(role) && !/^(参議院|衆議院)$/u.test(role));
      headline = added.length ? `${name}の役職に「${added[0]}」が追加` : `${name}の担当が変更`;
    } else headline = `${name}の${primary?.label || '情報'}が変更`;
  }
  let comparison = primary ? { ...primary } : undefined;
  if (comparison?.field === 'role' && item.type === 'added') comparison.after = comparison.after.split(/\s*\/\s*/u)[0];
  if (comparison?.field === 'role' && item.type === 'removed') comparison.before = comparison.before.split(/\s*\/\s*/u)[0];
  if (comparison?.field === 'role' && item.type === 'changed') {
    const before = comparison.before.split(/\s*\/\s*/u);
    const after = comparison.after.split(/\s*\/\s*/u);
    comparison = { ...comparison,
      before: before.filter(role => !after.includes(role)).join('・') || '担当なし',
      after: after.filter(role => !before.includes(role)).join('・') || '担当なし',
    };
  }
  return { headline, comparison, effectiveAt: item.effectiveAt || '' };
}

export function newestNoticesFirst<T extends NoticeIdentity>(items: T[]): T[] {
  return [...items].sort((a, b) => noticeTime(b) - noticeTime(a));
}

export function readNoticeKeys(items: NoticeIdentity[], generatedAt: string, storage = browserStorage()): Set<string> {
  try {
    if (!storage) return new Set();
    const raw = storage.getItem(READ_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      return new Set(Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === 'string') : []);
    }
    // 以前の「確認済み日時」も引き継ぎ、既読だった案内を新規に戻さない。
    const lastSeen = storage.getItem(LEGACY_SEEN_KEY) || '';
    const seenTime = Date.parse(lastSeen) || 0;
    const keys = new Set(items.filter(item => lastSeen && (
      lastSeen === generatedAt || (noticeTime(item) > 0 && noticeTime(item) <= seenTime) || !item.detectedAt
    )).map(getNoticeKey));
    storage.setItem(READ_KEY, JSON.stringify([...keys]));
    return keys;
  } catch { return new Set(); }
}

export function markNoticesRead(items: NoticeIdentity[], generatedAt: string, storage = browserStorage()): void {
  try {
    if (!storage) return;
    const keys = readNoticeKeys(items, generatedAt, storage);
    items.forEach(item => keys.add(getNoticeKey(item)));
    storage.setItem(READ_KEY, JSON.stringify([...keys]));
    if (generatedAt) storage.setItem(LEGACY_SEEN_KEY, generatedAt);
  } catch { /* 保存できない環境でも画面は開ける。 */ }
}

export type NoticeEntry<T extends NoticeIdentity = NoticeIdentity> =
  | { kind: 'single'; key: string; items: [T] }
  | { kind: 'committee'; key: string; committeeName: string; detectedAt: string; items: T[] };

// 元の通知と既読IDは維持し、同じ取得時刻の変更だけを委員会単位でまとめる。
export function buildNoticeEntries<T extends NoticeIdentity>(items: T[]): NoticeEntry<T>[] {
  const entries: NoticeEntry<T>[] = [];
  const committees = new Map<string, Extract<NoticeEntry<T>, { kind: 'committee' }>>();
  for (const item of newestNoticesFirst(items)) {
    const inferredName = (item.headline || item.summary).match(/^([^：:]+(?:委員会|調査会|審査会))[：:]/u)?.[1];
    const committeeName = item.committeeName || inferredName;
    const time = Date.parse(item.detectedAt || '');
    if (item.target !== 'senateCommittees' || !committeeName || !Number.isFinite(time)) {
      entries.push({ kind: 'single', key: getNoticeKey(item), items: [item] });
      continue;
    }
    const committeeId = item.committeeId || item.sourceUrl?.match(/\/list\/l(\d+)\.htm/u)?.[1] || committeeName;
    const detectedAt = new Date(time).toISOString();
    const key = `committee:${JSON.stringify([committeeId, detectedAt])}`;
    let group = committees.get(key);
    if (!group) {
      group = { kind: 'committee', key, committeeName, detectedAt, items: [] };
      committees.set(key, group);
      entries.push(group);
    }
    if (!group.items.some(previous => getNoticeKey(previous) === getNoticeKey(item))) group.items.push(item);
  }
  return entries;
}

export function committeeChangeSections(items: NoticeIdentity[]) {
  const changed = items.filter(item => item.type !== 'added' && item.type !== 'removed');
  const roleFields = new Set(['membership', 'role']);
  const hasRole = (item: NoticeIdentity) => item.changes?.some(change => roleFields.has(change.field) && change.before !== change.after);
  const hasParty = (item: NoticeIdentity) => item.changes?.some(change => change.field === 'party' && change.before !== change.after);
  return [
    { label: '加入', items: items.filter(item => item.type === 'added') },
    { label: '離任', items: items.filter(item => item.type === 'removed') },
    { label: '役職変更', items: changed.filter(hasRole) },
    { label: '会派変更', items: changed.filter(hasParty) },
    { label: 'その他の変更', items: changed.filter(item => !hasRole(item) && !hasParty(item)) },
  ].filter(section => section.items.length > 0);
}
