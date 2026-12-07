import { useEffect, useMemo, useState } from 'react';
import { loadPersonsForTarget, type Person } from './data';
import HelpModal from './HelpModal';
import SafeImage from './SafeImage';
import './CommitteesView.css';

type Member = { id: number; name: string; role: string; party: string; profileUrl: string };
type Committee = { id: string; name: string; category: string; asOf: string; sourceUrl: string; members: Member[] };
type ViewMode = 'list' | 'compact';
type Roster = { committees: Committee[] };
const normalize = (text: string) => text.normalize('NFKC').replace(/\s/gu, '').replace(/[ァ-ヶ]/gu, char => String.fromCharCode(char.charCodeAt(0) - 0x60)).toLowerCase();

export function CommitteePicker({ committees, selectedId, onSelect }: { committees: Committee[]; selectedId: string; onSelect: (id: string) => void }) {
  const categories = useMemo(() => [...new Set(committees.map(c => c.category))], [committees]);
  return <section className="committees-picker" id="committee-picker" aria-labelledby="committee-picker-title">
    <h2 id="committee-picker-title">委員会を選択</h2>
    {categories.map(category => <div key={category} className="committees-choice-group">
      <h3>{category}</h3>
      <div className="committees-choices">
        {committees.filter(c => c.category === category).map(c => <button key={c.id} type="button" className="committees-choice" aria-pressed={selectedId === c.id} onClick={() => onSelect(c.id)}>{c.name}（{c.members.length}人）</button>)}
      </div>
    </div>)}
  </section>;
}

export function CommitteeMembers({ committee, people, query, viewMode = 'list' }: { committee: Committee; people: Person[]; query: string; viewMode?: ViewMode }) {
  const [selected, setSelected] = useState<Member | null>(null);
  const byId = new Map(people.map(person => [person.id, person]));
  const members = committee.members.filter(member => {
    const person = byId.get(member.id);
    const text = normalize([member.name, member.role, member.party, person?.name, person?.kana, person?.party, person?.district].join(' '));
    return query.trim().split(/\s+/u).every(word => text.includes(normalize(word)));
  });
  const selectedPerson = selected ? byId.get(selected.id) : undefined;
  const compact = viewMode === 'compact';
  return <>
    <div className="committees-summary" role="status">{query.trim() ? `${members.length}人表示 ／ ` : ''}委員数 {committee.members.length}人</div>
    {members.length === 0 ? <p>該当する委員はいません。</p> : <ul className={`committees-members${compact ? ' committees-members-compact' : ''}`}>
      {members.map(member => {
        const person = byId.get(member.id);
        const photo = person?.images[0] || `https://www.sangiin.go.jp/japanese/joho1/kousei/giin/photo/g${member.id}.jpg`;
        if (compact) return <li key={member.id}>
          <button type="button" className="committees-compact-card" onClick={() => setSelected(member)} aria-label={`${person?.name || member.name}・${member.role}の詳細`}>
            <div className="committees-compact-photo"><SafeImage key={photo} src={photo} alt={`${person?.name || member.name}の顔写真`} style={{ width: '100%', height: '100%', objectFit: 'contain' }} fallbackStyle={{ fontSize: 12, color: '#777' }} /></div>
            <div className="committees-compact-name">{person?.name || member.name}</div>
            <div className="committees-compact-role">{member.role}</div>
            <div className="committees-compact-party">{member.party}</div>
          </button>
        </li>;
        return <li key={member.id} className="committees-member">
          <SafeImage key={photo} src={photo} alt={`${person?.name || member.name}の顔写真`} style={{ width: 92, height: 120, objectFit: 'contain', background: '#f3f5f7', borderRadius: 8 }} fallbackStyle={{ width: 92, height: 120, display: 'grid', placeItems: 'center', background: '#f3f5f7', borderRadius: 8 }} />
          <div className="committees-member-info">
            <span className={`committees-role${member.role === '委員' ? '' : ' committees-officer'}`}>{member.role}</span>
            <div className="committees-name">{person?.name || member.name}</div>
            {person?.kana && <div className="committees-kana">{person.kana}</div>}
            <div>会派：{member.party}</div>
            {person?.district && <div>選挙区：{person.district}</div>}
            <a href={member.profileUrl} target="_blank" rel="noreferrer">公式プロフィール</a>
          </div>
        </li>;
      })}
    </ul>}
    <HelpModal open={selected !== null} onClose={() => setSelected(null)} title={selectedPerson?.name || selected?.name || '委員の詳細'}>
      {selected && <div className="committees-detail">
        <SafeImage key={selected.id} src={selectedPerson?.images[0] || `https://www.sangiin.go.jp/japanese/joho1/kousei/giin/photo/g${selected.id}.jpg`} alt={selectedPerson?.name || selected.name} style={{ width: '100%', maxHeight: '38vh', objectFit: 'contain' }} />
        <h2>{selectedPerson?.name || selected.name}</h2>
        {selectedPerson?.kana && <p>{selectedPerson.kana}</p>}
        <p>{committee.name}：{selected.role}</p>
        <p>会派：{selected.party}</p>
        {selectedPerson?.district && <p>選挙区：{selectedPerson.district}</p>}
        <a href={selected.profileUrl} target="_blank" rel="noopener noreferrer">公式プロフィール</a>
      </div>}
    </HelpModal>
  </>;
}

export default function CommitteesView({ onBack }: { onBack: () => void }) {
  const [roster, setRoster] = useState<Roster | null>(null);
  const [people, setPeople] = useState<Person[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('compact');
  const [query, setQuery] = useState('');
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env.BASE_URL ?? '/';
    (async () => {
      try {
        const [data, senators] = await Promise.all([
          fetch(`${base}data/senate-committees.json`, { cache: 'no-store' }).then(async response => {
            if (!response.ok) throw new Error('名簿を読み込めません');
            const json = await response.json() as Roster;
            if (!json.committees?.length) throw new Error('名簿がありません');
            return json;
          }),
          // 玄関モードの除外を適用せず、役職者を含む参議院全員を照合する。
          loadPersonsForTarget(base, 'senators', 'basic').catch(() => [] as Person[]),
        ]);
        if (!cancelled) { setRoster(data); setPeople(senators); }
      } catch { if (!cancelled) setError(true); }
    })();
    return () => { cancelled = true; };
  }, [retry]);
  const committee = roster?.committees.find(c => c.id === selectedId) || roster?.committees[0];
  return <main className="committees-page">
    <button type="button" onClick={onBack}>戻る</button>
    <h1>参議院の委員会</h1>
    <p>委員会を選ぶと、委員長・理事を含む全委員を確認できます。</p>
    {error ? <div role="alert"><p>名簿を読み込めませんでした。通信状況を確認してください。</p><button type="button" onClick={() => { setError(false); setRetry(value => value + 1); }}>もう一度読み込む</button></div>
      : !committee ? <p role="status">名簿を読み込み中…</p>
      : <>
        <CommitteePicker committees={roster?.committees || []} selectedId={committee.id} onSelect={id => {
          setSelectedId(id);
          setQuery('');
          requestAnimationFrame(() => {
            const heading = document.getElementById('committee-members-heading');
            heading?.focus({ preventScroll: true });
            heading?.scrollIntoView({ block: 'start' });
          });
        }} />
        <h2 id="committee-members-heading" tabIndex={-1}>{committee.name}</h2>
        <button type="button" className="committees-reselect" onClick={() => {
          const picker = document.getElementById('committee-picker');
          picker?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus({ preventScroll: true });
          picker?.scrollIntoView({ block: 'start' });
        }}>委員会を選び直す</button>
        <p className="committees-date">{committee.asOf.replace(/-/gu, '/')} 現在 · <a href={committee.sourceUrl} target="_blank" rel="noreferrer">参議院公式名簿</a></p>
        <p className="committees-note">大臣・副大臣などの役職者も、所属していれば表示します。</p>
        <label htmlFor="committee-search">この委員会の中を検索</label>
        <input id="committee-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="名前・ふりがな・会派・役職" />
        <div className="committees-view-switch" role="group" aria-label="表示方法">
          <button type="button" aria-pressed={viewMode === 'list'} onClick={() => setViewMode('list')}>通常</button>
          <button type="button" aria-pressed={viewMode === 'compact'} onClick={() => setViewMode('compact')}>小アイコン</button>
        </div>
        {viewMode === 'compact' && <p className="committees-note">写真をタップすると、詳細と公式プロフィールを確認できます。</p>}
        <CommitteeMembers key={committee.id} committee={committee} people={people} query={query} viewMode={viewMode} />
      </>}
  </main>;
}
