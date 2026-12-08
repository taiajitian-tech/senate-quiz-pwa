import type { CSSProperties } from 'react';
import { formatEntranceViceMinisterName, formatLearningHeading, getLearningAnswerLines, shouldShowLearningHeadingKana, type AppMode } from './data';
import type { PlaybackPerson } from './autoplayRoster';

export default function AutoPlayAnswer({ person, appMode, items }: { person: PlaybackPerson; appMode: AppMode; items: PlaybackPerson[] }) {
  const target = person.playbackTarget;
  const displayMode = target === 'viceMinisters' || target === 'councilorsOfficersList' ? 'entrance' : appMode;
  const peers = items.filter(item => item.playbackTarget === target);
  const heading = target === 'viceMinisters' ? formatEntranceViceMinisterName(person) : formatLearningHeading(person, target, displayMode, peers);
  const lines = getLearningAnswerLines(person, target, displayMode);
  return <div style={styles.answerBox}>
    <div style={styles.nameLine}>
      <span style={styles.name}>{heading}</span>
      {person.kana && shouldShowLearningHeadingKana(person, target, displayMode, peers) ? <span style={styles.kana}>{person.kana}</span> : null}
    </div>
    <div style={styles.group}>{lines.map(line => <div key={line}>{line}</div>)}</div>
  </div>;
}

const styles: Record<string, CSSProperties> = {
  answerBox: { display: 'flex', flexDirection: 'column', gap: 4, textAlign: 'center', flex: '0 0 auto' },
  nameLine: { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'baseline', gap: 6 },
  name: { fontSize: 'clamp(22px, 6vw, 24px)', fontWeight: 800, lineHeight: 1.2 },
  kana: { fontSize: 'clamp(13px, 3.6vw, 16px)', fontWeight: 700, lineHeight: 1.2, color: '#374151' },
  group: { fontSize: 13, color: '#555', lineHeight: 1.5, display: 'grid', gap: 2 },
};
