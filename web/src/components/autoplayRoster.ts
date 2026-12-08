import type { AppMode, Person, Target } from './data';

export const AUTO_PLAY_LABELS: Record<Target, string> = {
  senators: '参議院議員', representatives: '衆議院議員', ministers: '大臣',
  viceMinisters: '副大臣', parliamentarySecretaries: '政務官（衆参）',
  councilorsOfficersList: '参議院役員', houseOfficersList: '衆議院役員',
};
// 兼務者は役職のある名簿を優先して一度だけ再生する。
const PRIORITY: Target[] = ['ministers', 'viceMinisters', 'parliamentarySecretaries', 'councilorsOfficersList', 'houseOfficersList', 'senators', 'representatives'];
export type PlaybackPerson = Person & { playbackTarget: Target };

export function autoPlaySelectionKey(targets: Target[]): string {
  return [...new Set(targets)].sort().join('+');
}

export function buildAutoPlayPeople(rosters: Partial<Record<Target, Person[]>>): PlaybackPerson[] {
  const people = new Map<string, PlaybackPerson>();
  for (const target of PRIORITY) for (const person of rosters[target] || []) {
    const key = person.name.normalize('NFKC').replace(/\s/gu, '');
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
  const compact = (name: string) => name.normalize('NFKC').replace(/\s/gu, '');
  const byName = new Map(members.map(member => [compact(member.name), member]));
  return people.map(person => {
    const portrait = byName.get(compact(person.name));
    return portrait?.images.length ? { ...person, images: [...new Set([...portrait.images, ...person.images])] } : person;
  });
}
