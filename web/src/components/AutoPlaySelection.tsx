import type { AppMode, Target } from './data';
import { AUTO_PLAY_LABELS } from './autoplayRoster';

export default function AutoPlaySelection({ appMode, available, selected, onChange, onStart, onBack }: {
  appMode: AppMode; available: Target[]; selected: Target[];
  onChange: (targets: Target[]) => void; onStart: () => void; onBack: () => void;
}) {
  return <main style={{ maxWidth: 720, margin: '0 auto', padding: '20px 16px' }}>
    <button type="button" onClick={onBack} style={{ padding: '10px 14px' }}>タイトルへ戻る</button>
    <h1 style={{ fontSize: 26 }}>自動再生</h1>
    <p>再生したい対象にチェックを付けてください。複数まとめて再生できます。</p>
    <fieldset style={{ border: '1px solid #ccd5dc', borderRadius: 12, padding: 14, display: 'grid', gap: 10 }}>
      <legend>再生する対象</legend>
      {available.map(target => <label key={target} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, cursor: 'pointer' }}>
        <input type="checkbox" checked={selected.includes(target)} onChange={event => onChange(event.target.checked ? available.filter(item => item === target || selected.includes(item)) : selected.filter(item => item !== target))} style={{ width: 20, height: 20 }} />
        {target === 'senators' && appMode === 'entrance' ? '参議院一般議員' : AUTO_PLAY_LABELS[target]}
      </label>)}
    </fieldset>
    <p style={{ fontSize: 13, color: '#526273' }}>政務官は衆参両院を含みます。同じ議員が複数の対象に含まれる場合は、役職のある名簿を優先して1回だけ再生します。</p>
    {selected.length === 0 && <p role="status">再生する対象を1つ以上選んでください。</p>}
    <button type="button" disabled={selected.length === 0} onClick={onStart} style={{ width: '100%', minHeight: 48, borderRadius: 10, border: '1px solid #0969da', background: selected.length ? '#0969da' : '#e5e7eb', color: selected.length ? 'white' : '#555', fontWeight: 700 }}>選択した対象を再生（{selected.length}区分）</button>
  </main>;
}
