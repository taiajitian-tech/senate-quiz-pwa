import type { AppMode, Person, Target } from './data';

export const AUTO_PLAY_LABELS: Record<Target, string> = {
  senators: '参議院議員', representatives: '衆議院議員', ministers: '大臣',
  viceMinisters: '副大臣', parliamentarySecretaries: '政務官（衆参）',
  councilorsOfficersList: '参議院役員', houseOfficersList: '衆議院役員',
};
// 兼務者は役職のある名簿を優先して一度だけ再生する。
const PRIORITY: Target[] = ['ministers', 'viceMinisters', 'parliamentarySecretaries', 'councilorsOfficersList', 'houseOfficersList', 'senators', 'representatives'];
export type PlaybackPerson = Person & { playbackTarget: Target };

type Chamber = '参議院' | '衆議院';

function playbackChamber(person: Person, target?: Target): Chamber | undefined {
  if (target === 'senators' || target === 'councilorsOfficersList') return '参議院';
  if (target === 'representatives' || target === 'houseOfficersList') return '衆議院';
  if (person.chamber === '参議院' || person.chamber === '衆議院') return person.chamber;
  const chamber = person.group?.split('/').map(part => part.trim()).find(part => part === '参議院' || part === '衆議院');
  return chamber === '参議院' || chamber === '衆議院' ? chamber : undefined;
}

const compact = (name: string) => name.normalize('NFKC').replace(/\s/gu, '');
const identity = (name: string, chamber: Chamber | undefined) => `${chamber ?? ''}:${compact(name)}`;

export function autoPlaySelectionKey(targets: Target[]): string {
  return [...new Set(targets)].sort().join('+');
}

export function buildAutoPlayPeople(rosters: Partial<Record<Target, Person[]>>): PlaybackPerson[] {
  const people = new Map<string, PlaybackPerson>();
  for (const target of PRIORITY) for (const person of rosters[target] || []) {
    const key = identity(person.name, playbackChamber(person, target));
    if (!people.has(key)) people.set(key, { ...person, playbackTarget: target });
  }
  return [...people.values()];
}

export function playbackPeopleKeys(people: PlaybackPerson[]): string[] {
  return people.map(person => `${person.playbackTarget}:${person.id}:${person.name}`);
}

export function validPlaybackSequence(sequence: number[], size: number): boolean {
  return sequence.length === size && new Set(sequence).size === size && sequence.every(index => Number.isInteger(index) && index >= 0 && index < size);
}


export async function loadAutoPlayPeople(targets: Target[], mode: AppMode, load: (target: Target, mode: AppMode) => Promise<Person[]>): Promise<PlaybackPerson[]> {
  const rosters = await Promise.all([...new Set(targets)].map(async target => [target, await load(target, target === 'parliamentarySecretaries' ? 'basic' : mode)] as const));
  return buildAutoPlayPeople(Object.fromEntries(rosters));
}


export function applyAutoPlayPortraits(people: PlaybackPerson[], members: Person[]): PlaybackPerson[] {
  const byIdentity = new Map<string, Person | null>();
  for (const member of members) {
    const chamber = playbackChamber(member);
    if (!chamber) continue;
    const key = identity(member.name, chamber);
    byIdentity.set(key, byIdentity.has(key) ? null : member);
  }
  return people.map(person => {
    // 議員名簿の写真はそのまま使う。役職名簿は院まで一致するときだけ補完する。
    if (person.playbackTarget === 'senators' || person.playbackTarget === 'representatives') return person;
    const chamber = playbackChamber(person, person.playbackTarget);
    if (!chamber) return person;
    const portrait = byIdentity.get(identity(person.name, chamber));
    return portrait?.images.length ? { ...person, images: [...new Set([...portrait.images, ...person.images])] } : person;
  });
}
