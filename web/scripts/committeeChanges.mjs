// 名簿の基準日だけの更新では通知せず、所属・役職・会派の実際の変更を通知する。
export function compareCommitteeRecords(previous, current) {
  if (!previous?.committees) return []; // 初回導入は基準名簿として扱う。
  const before = new Map(previous.committees.map(committee => [committee.id, committee]));
  const after = new Map(current.committees.map(committee => [committee.id, committee]));
  const items = [];
  for (const id of new Set([...after.keys(), ...before.keys()])) {
    const old = before.get(id);
    const next = after.get(id);
    const committee = next || old;
    const oldMembers = new Map((old?.members || []).map(member => [member.id, member]));
    const newMembers = new Map((next?.members || []).map(member => [member.id, member]));
    for (const memberId of new Set([...newMembers.keys(), ...oldMembers.keys()])) {
      const prev = oldMembers.get(memberId);
      const member = newMembers.get(memberId);
      const person = member || prev;
      const changes = [];
      if (prev?.role !== member?.role) changes.push({ field: 'membership', label: '委員会での役職', before: prev?.role || '所属なし', after: member?.role || '所属なし' });
      if (prev && member && prev.party !== member.party) changes.push({ field: 'party', label: '会派', before: prev.party, after: member.party });
      if (!changes.length) continue;
      const action = !prev ? '委員に追加' : !member ? '委員名簿から削除' : `${changes.map(change => change.label === '会派' ? '会派' : '役職').join('・')}を変更`;
      const headline = `${committee.name}：${person.name}氏${prev && member ? 'の' : 'を'}${action}`;
      items.push({ target: 'senateCommittees', committeeId: committee.id, committeeName: committee.name, targetLabel: '参議院の委員会', name: person.name, type: !prev ? 'added' : !member ? 'removed' : 'changed', headline, summary: `${headline}（${changes.map(change => `${change.before} → ${change.after}`).join('、')}）`, changes, sourceUrl: committee.sourceUrl });
    }
  }
  return items;
}
