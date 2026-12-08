import { useEffect, useMemo, useState } from "react";
import AutoPlaySelection from "./AutoPlaySelection";
import { AUTO_PLAY_LABELS, autoPlaySelectionKey, loadAutoPlayPeople, applyAutoPlayPortraits, playbackPeopleKeys, validPlaybackSequence, type PlaybackPerson } from "./autoplayRoster";
import HelpModal from "./HelpModal";
import SafeImage from "./SafeImage";
import { formatLearningHeading, getAvailableTargets, getLearningAnswerLines, loadPersonsForTarget, shouldShowLearningHeadingKana, type AppMode, type Target } from "./data";

type Props = {
  appMode: AppMode;
  target: Target;
  onBack: () => void;
};

type Phase = "face" | "answer";

type SavedState = {
  sequence: number[];
  peopleKeys?: string[];
  position: number;
  phase: Phase;
  paused: boolean;
  random: boolean;
};

const storageKey = (mode: AppMode, target: string) => `autoplay-state:${mode}:${target}`;
const faceSecondsKey = (mode: AppMode, target: string) => `autoplay-face-seconds:${mode}:${target}:v1`;
const answerSecondsKey = (mode: AppMode, target: string) => `autoplay-answer-seconds:${mode}:${target}:v1`;

function readSeconds(storageKeyName: string, fallback: number) {
  try {
    const raw = localStorage.getItem(storageKeyName);
    const value = raw ? Number(raw) : fallback;
    return Number.isFinite(value) ? Math.max(1, Math.min(10, Math.round(value))) : fallback;
  } catch {
    return fallback;
  }
}

function writeSeconds(storageKeyName: string, value: number) {
  try {
    localStorage.setItem(storageKeyName, String(value));
  } catch {
    // ignore
  }
}

function shuffleIndices(length: number) {
  const arr = Array.from({ length }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function readSavedState(mode: AppMode, target: string): SavedState | null {
  try {
    const raw = localStorage.getItem(storageKey(mode, target));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedState>;
    if (!Array.isArray(parsed.sequence)) return null;
    return {
      sequence: parsed.sequence.filter((v): v is number => Number.isInteger(v) && v >= 0),
      peopleKeys: Array.isArray(parsed.peopleKeys) ? parsed.peopleKeys.filter((key): key is string => typeof key === "string") : undefined,
      position: Number.isInteger(parsed.position) ? Math.max(0, parsed.position as number) : 0,
      phase: parsed.phase === "answer" ? "answer" : "face",
      paused: Boolean(parsed.paused),
      random: Boolean(parsed.random),
    };
  } catch {
    return null;
  }
}

function writeSavedState(mode: AppMode, target: string, state: SavedState) {
  try {
    localStorage.setItem(storageKey(mode, target), JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export default function AutoPlayView(props: Props) {
  const available = getAvailableTargets(props.appMode);
  const [selected, setSelected] = useState<Target[]>(() => available.includes(props.target) ? [props.target] : [available[0]]);
  const [active, setActive] = useState<Target[] | null>(null);
  if (!active) return <AutoPlaySelection appMode={props.appMode} available={available} selected={selected} onChange={setSelected} onStart={() => { if (selected.length) setActive([...selected]); }} onBack={props.onBack} />;
  return <AutoPlayPlayer key={`${props.appMode}:${autoPlaySelectionKey(active)}`} appMode={props.appMode} targets={active} onBack={props.onBack} onChangeSelection={() => setActive(null)} />;
}

function AutoPlayPlayer(props: { appMode: AppMode; targets: Target[]; onBack: () => void; onChangeSelection: () => void }) {
  const selectionKey = autoPlaySelectionKey(props.targets);
  const [items, setItems] = useState<PlaybackPerson[]>([]);
  const [sequence, setSequence] = useState<number[]>([]);
  const [position, setPosition] = useState(0);
  const [phase, setPhase] = useState<Phase>("face");
  const [paused, setPaused] = useState(false);
  const [randomMode, setRandomMode] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [faceSeconds, setFaceSeconds] = useState(() => readSeconds(faceSecondsKey(props.appMode, selectionKey), 2));
  const [answerSeconds, setAnswerSeconds] = useState(() => readSeconds(answerSecondsKey(props.appMode, selectionKey), 2));
  const baseUrl = import.meta.env.BASE_URL ?? "/";


  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [selectedPeople, portraitResults] = await Promise.all([
          loadAutoPlayPeople(props.targets, props.appMode, (target, mode) => loadPersonsForTarget(baseUrl, target, mode)),
          // 再生対象には加えず、役職名簿のリンク切れ写真を公式議員名簿で補う。
          props.targets.some(target => !['senators', 'representatives'].includes(target))
            ? Promise.allSettled((['senators', 'representatives'] as const).map(target => loadPersonsForTarget(baseUrl, target, 'basic')))
            : Promise.resolve([]),
        ]);
        if (cancelled) return;
        const portraits = portraitResults.flatMap(result => result.status === 'fulfilled' ? result.value : []);
        const parsed = applyAutoPlayPortraits(selectedPeople, portraits);
        const saved = readSavedState(props.appMode, selectionKey);
        const keys = playbackPeopleKeys(parsed);
        const sameRoster = saved?.peopleKeys ? saved.peopleKeys.length === keys.length && saved.peopleKeys.every((key, index) => key === keys[index]) : props.targets.length === 1;
        const validSequence = saved && sameRoster && validPlaybackSequence(saved.sequence, parsed.length);
        const nextSequence = validSequence ? saved.sequence : (saved?.random ? shuffleIndices(parsed.length) : Array.from({ length: parsed.length }, (_, i) => i));
        setItems(parsed);
        setSequence(nextSequence);
        setPosition(validSequence ? Math.min(saved.position, Math.max(0, nextSequence.length - 1)) : 0);
        setPhase(validSequence ? saved.phase : 'face');
        setPaused(false);
        setRandomMode(saved?.random ?? false);
      } catch {
        if (!cancelled) setError('選択した名簿を読み込めませんでした。通信状況を確認して、もう一度お試しください。');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [baseUrl, props.appMode, props.targets, selectionKey, retry]);

  const compactLayout = typeof window !== "undefined" && (window.innerHeight <= 820 || window.innerWidth <= 480);

  const currentIndex = sequence[position] ?? 0;
  const current = useMemo(() => items[currentIndex] ?? null, [items, currentIndex]);

  useEffect(() => {
    if (items.length === 0 || sequence.length === 0) return;
    writeSavedState(props.appMode, selectionKey, {
      sequence,
      peopleKeys: playbackPeopleKeys(items),
      position,
      phase,
      paused,
      random: randomMode,
    });
  }, [items, sequence, position, phase, paused, randomMode, props.appMode, selectionKey]);

  useEffect(() => {
    if (!current || paused || loading || error) return;
    const ms = (phase === "face" ? faceSeconds : answerSeconds) * 1000;
    const timer = window.setTimeout(() => {
      if (phase === "face") {
        setPhase("answer");
        return;
      }
      setPhase("face");
      setPosition((prev) => {
        if (sequence.length === 0) return 0;
        return (prev + 1) % sequence.length;
      });
    }, ms);
    return () => window.clearTimeout(timer);
  }, [current, phase, paused, faceSeconds, answerSeconds, sequence.length, loading, error]);

  function move(delta: 1 | -1) {
    if (sequence.length === 0) return;
    setPhase("face");
    setPosition((prev) => {
      const next = prev + delta;
      if (next < 0) return sequence.length - 1;
      if (next >= sequence.length) return 0;
      return next;
    });
  }

  function restart() {
    setPhase("face");
    setPaused(false);
    setPosition(0);
  }

  function toggleRandomMode() {
    if (items.length === 0) return;
    const nextRandom = !randomMode;
    const nextSequence = nextRandom
      ? shuffleIndices(items.length)
      : Array.from({ length: items.length }, (_, i) => i);
    setRandomMode(nextRandom);
    setSequence(nextSequence);
    setPosition(0);
    setPhase("face");
  }

  function changeFaceSeconds(delta: 1 | -1) {
    setFaceSeconds((prev) => {
      const next = Math.max(1, Math.min(10, prev + delta));
      writeSeconds(faceSecondsKey(props.appMode, selectionKey), next);
      return next;
    });
  }

  function changeAnswerSeconds(delta: 1 | -1) {
    setAnswerSeconds((prev) => {
      const next = Math.max(1, Math.min(10, prev + delta));
      writeSeconds(answerSecondsKey(props.appMode, selectionKey), next);
      return next;
    });
  }

  const renderAnswerHeading = (person: PlaybackPerson) => (
    <div style={styles.nameLine}>
      <span style={styles.name}>{formatLearningHeading(person, person.playbackTarget, props.appMode, items)}</span>
      {person.kana && shouldShowLearningHeadingKana(person, person.playbackTarget, props.appMode, items) ? <span style={styles.kana}>{person.kana}</span> : null}
    </div>
  );

  const renderAnswerSubline = (person: PlaybackPerson) => {
    const lines = getLearningAnswerLines(person, person.playbackTarget, props.appMode);
    return <div style={styles.group}>{lines.map((line) => <div key={line}>{line}</div>)}</div>;
  };

  return (
    <div style={styles.wrap}>
      <div style={styles.header}>
        <button type="button" style={styles.backBtn} onClick={props.onBack}>タイトルへ戻る</button>
        <div style={styles.headerRow}>
          <div style={styles.h1}>自動再生</div>
          <button type="button" style={styles.helpBtn} onClick={() => setHelpOpen(true)}>？</button>
        </div>
        <div style={styles.selectionRow}>
          <span style={styles.sub}>対象：{props.targets.map(target => AUTO_PLAY_LABELS[target]).join('・')}</span>
          <button type="button" style={styles.backBtn} onClick={props.onChangeSelection}>対象を選び直す</button>
        </div>
        <div style={styles.inlineSecondsRow}>
          <span>顔 {faceSeconds}秒</span>
          <button type="button" style={styles.tinyBtn} onClick={() => changeFaceSeconds(-1)}>-</button>
          <button type="button" style={styles.tinyBtn} onClick={() => changeFaceSeconds(1)}>+</button>
          <span>名前 {answerSeconds}秒</span>
          <button type="button" style={styles.tinyBtn} onClick={() => changeAnswerSeconds(-1)}>-</button>
          <button type="button" style={styles.tinyBtn} onClick={() => changeAnswerSeconds(1)}>+</button>
        </div>
        <div style={styles.sub}>{compactLayout ? `再生順：${randomMode ? "ランダム" : "通常"} / ${sequence.length === 0 ? 0 : position + 1} / ${sequence.length}` : `再生順：${randomMode ? "ランダム" : "通常"} / 保存位置：${sequence.length === 0 ? 0 : position + 1} / ${sequence.length}`}</div>
        {error ? <div role="alert" style={{ ...styles.sub, color: "#cf222e" }}>{error}<button type="button" onClick={() => { setError(null); setLoading(true); setRetry(value => value + 1); }}>再読込</button></div> : null}
      </div>

      <div style={compactLayout ? styles.controlsCompact : styles.controls}>
        <button type="button" style={styles.ctrlBtn} onClick={() => move(-1)} disabled={sequence.length === 0}>前へ</button>
        <button type="button" style={styles.ctrlBtn} onClick={() => setPaused((prev) => !prev)} disabled={sequence.length === 0}>{paused ? "再開" : "一時停止"}</button>
        <button type="button" style={styles.ctrlBtn} onClick={() => move(1)} disabled={sequence.length === 0}>次へ</button>
        <button type="button" style={styles.ctrlBtn} onClick={restart} disabled={sequence.length === 0}>最初から</button>
        <button type="button" style={{ ...styles.ctrlBtn, ...(randomMode ? styles.ctrlBtnActive : null) }} onClick={toggleRandomMode} disabled={items.length === 0}>{randomMode ? "ランダム中" : "ランダム再生"}</button>
      </div>

      <div style={styles.card}>
        {!current ? <div role="status" style={styles.center}>{loading ? "読み込み中…" : error ? "名簿を読み込めませんでした" : "選択した対象に議員がいません"}</div> : (
          <>
            <div style={styles.imgBox}><SafeImage key={`${current.playbackTarget}:${current.id}`} src={current.images?.[0] ?? ""} alt={current.name} style={styles.img} fallbackStyle={styles.noImg} fallbackText="画像なし" /></div>
            {phase === "face" ? <div style={styles.faceOnly}>顔を見て、すぐ思い出してください</div> : (
              <div style={styles.answerBox}>
                {renderAnswerHeading(current)}
                {renderAnswerSubline(current)}
              </div>
            )}
          </>
        )}
      </div>

      <HelpModal open={helpOpen} onClose={() => setHelpOpen(false)} title="ヘルプ（自動再生）">
        <p>開始前に大臣・副大臣・政務官・参議院役員などを複数選択できます。対象を選び直すときは再生画面の「対象を選び直す」を押してください。</p>
        <p>顔→名前を自動で流します。覚えた後の思い出す速さを鍛えるためのモードです。</p>
        <p>一時停止・再開・前へ・次へ・最初からに対応しています。顔と名前の秒数はこの画面で変更できます。途中で閉じても保存位置から再開します。</p>
        <p>ランダム再生を押すと、現在の対象だけをランダム順で流します。ランダム順も保存されます。</p>
      </HelpModal>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { minHeight: "100dvh", padding: 8, display: "flex", flexDirection: "column", gap: 8, alignItems: "center", background: "#f7f8fa", overflow: "hidden" },
  header: { width: "min(720px, 100%)", display: "flex", flexDirection: "column", gap: 5, background: "#fff", border: "1px solid #ddd", borderRadius: 14, padding: 8 },
  headerRow: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 },
  backBtn: { alignSelf: "flex-start", padding: "8px 11px", borderRadius: 10, border: "1px solid #999", background: "#fff", fontSize: 12 },
  helpBtn: { padding: "8px 11px", borderRadius: 10, border: "1px solid #999", background: "#fff", fontWeight: 800, width: 40, fontSize: 14 },
  controls: { width: "min(720px, 100%)", display: "flex", flexWrap: "wrap", gap: 8 },
  controlsCompact: { width: "min(720px, 100%)", display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 },
  ctrlBtn: { padding: "9px 10px", borderRadius: 10, border: "1px solid #999", background: "#fff", fontSize: 12 },
  ctrlBtnActive: { background: "#e8f0fe", borderColor: "#8ab4f8" },
  h1: { fontSize: "clamp(17px, 4.8vw, 20px)", fontWeight: 800 },
  sub: { fontSize: 11, color: "#666", lineHeight: 1.4 },
  selectionRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, justifyContent: "space-between" },
  inlineSecondsRow: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: 5, fontSize: 11, color: "#555", lineHeight: 1.2 },
  tinyBtn: { padding: "2px 7px", borderRadius: 8, border: "1px solid #999", background: "#fff", fontSize: 11, lineHeight: 1.2 },
  card: { width: "min(720px, 100%)", flex: 1, minHeight: 0, border: "1px solid #ddd", borderRadius: 14, padding: 8, display: "flex", flexDirection: "column", gap: 8, background: "#fff", overflow: "hidden" },
  center: { margin: "auto", color: "#666", fontSize: 14 },
  imgBox: { flex: 1, minHeight: 0, display: "flex", justifyContent: "center", alignItems: "center" },
  img: { width: "100%", height: "100%", maxWidth: "min(420px, 88vw)", maxHeight: "min(44dvh, 380px)", objectFit: "contain", borderRadius: 12, background: "#f3f3f3" },
  noImg: { width: "100%", height: "100%", maxWidth: "min(420px, 88vw)", maxHeight: "min(44dvh, 380px)", display: "flex", alignItems: "center", justifyContent: "center", color: "#777", background: "#f3f3f3", borderRadius: 12 },
  faceOnly: { fontSize: "clamp(15px, 4.5vw, 18px)", fontWeight: 700, textAlign: "center", lineHeight: 1.4 },
  answerBox: { display: "flex", flexDirection: "column", gap: 4, textAlign: "center", flex: "0 0 auto" },
  nameLine: { display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "baseline", gap: 6 },
  name: { fontSize: "clamp(22px, 6vw, 24px)", fontWeight: 800, lineHeight: 1.2 },
  kana: { fontSize: "clamp(13px, 3.6vw, 16px)", fontWeight: 700, lineHeight: 1.2, color: "#374151" },
  group: { fontSize: 13, color: "#555", lineHeight: 1.5, display: "grid", gap: 2 },
};
