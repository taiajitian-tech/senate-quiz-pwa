export type AppMode = "basic" | "entrance";

export type Target = "senators" | "representatives" | "ministers" | "viceMinisters" | "parliamentarySecretaries" | "councilorsOfficersList" | "houseOfficersList";

export type Person = {
  id: number;
  name: string;
  kana?: string;
  group?: string;
  party?: string;
  district?: string;
  role?: string;
  subRole?: string;
  chamber?: string;
  terms?: number;
  nextElectionYear?: number;
  images: string[];
  aiGuess?: boolean;
  profileUrl?: string;
  senatorSurnameShared?: boolean;
};

// 名簿にある公式URLを優先する。参院の既存データは公式写真の識別子を利用する。
export function getOfficialProfileUrl(person: Pick<Person, 'images' | 'profileUrl'>): string | undefined {
  if (person.profileUrl) {
    try {
      const url = new URL(person.profileUrl);
      if (url.protocol === 'https:' && (
        (url.hostname === 'www.sangiin.go.jp' && /^\/japanese\/joho1\/kousei\/giin\/profile\/\d+\.htm$/u.test(url.pathname)) ||
        (url.hostname === 'www.shugiin.go.jp' && /^\/internet\/itdb_giinprof\.nsf\/html\/profile\/[^/]+\.html$/u.test(url.pathname))
      )) return url.href;
    } catch { /* 形式が不正なURLは表示しない。 */ }
  }
  for (const image of person.images) {
    const id = image.match(/^https:\/\/www\.sangiin\.go\.jp\/japanese\/joho1\/kousei\/giin\/photo\/g(\d+)\.jpg$/u)?.[1];
    if (id) return `https://www.sangiin.go.jp/japanese/joho1/kousei/giin/profile/${id}.htm`;
  }
  return undefined;
}

const BASIC_TARGET_LABELS: Record<Target, string> = {
  senators: "現職参議院議員",
  representatives: "現職衆議院議員",
  ministers: "現職大臣",
  viceMinisters: "副大臣",
  parliamentarySecretaries: "大臣政務官",
  councilorsOfficersList: "参議院役員一覧",
  houseOfficersList: "衆議院役員一覧",
};

const BASIC_TARGET_TABS: Record<Target, string> = {
  senators: "参議院",
  representatives: "衆議院",
  ministers: "現職大臣",
  viceMinisters: "副大臣",
  parliamentarySecretaries: "大臣政務官",
  councilorsOfficersList: "参議院役員一覧",
  houseOfficersList: "衆議院役員一覧",
};

const ENTRANCE_TARGETS: Target[] = [
  "senators",
  "councilorsOfficersList",
  "ministers",
  "viceMinisters",
  "parliamentarySecretaries",
  "representatives",
];

const ENTRANCE_TARGET_LABELS: Record<Target, string> = {
  senators: "参議院一般議員",
  representatives: "衆議院議員",
  ministers: "大臣",
  viceMinisters: "副大臣",
  parliamentarySecretaries: "衆議院政務官",
  councilorsOfficersList: "参議院役員",
  houseOfficersList: "衆議院役員一覧",
};

const ENTRANCE_TARGET_TABS: Record<Target, string> = {
  senators: "参議院一般議員",
  representatives: "衆議院議員",
  ministers: "大臣",
  viceMinisters: "副大臣",
  parliamentarySecretaries: "衆議院政務官",
  councilorsOfficersList: "参議院役員",
  houseOfficersList: "衆議院役員一覧",
};

export const targetLabels = BASIC_TARGET_LABELS;
export const targetTabs = BASIC_TARGET_TABS;

export function getTargetLabels(mode: AppMode): Record<Target, string> {
  return mode === "entrance" ? ENTRANCE_TARGET_LABELS : BASIC_TARGET_LABELS;
}

export function getTargetTabs(mode: AppMode): Record<Target, string> {
  return mode === "entrance" ? ENTRANCE_TARGET_TABS : BASIC_TARGET_TABS;
}

export function getAvailableTargets(mode: AppMode): Target[] {
  return mode === "entrance"
    ? ENTRANCE_TARGETS
    : (["senators", "representatives", "ministers", "viceMinisters", "parliamentarySecretaries", "councilorsOfficersList", "houseOfficersList"] as Target[]);
}

export const targetDataPath: Record<Target, string> = {
  senators: "data/senators.json",
  representatives: "data/representatives.json",
  ministers: "data/ministers.json",
  viceMinisters: "data/vice-ministers.json",
  parliamentarySecretaries: "data/parliamentary-secretaries.json",
  councilorsOfficersList: "data/councilors-officers.json",
  houseOfficersList: "data/house-officers.json",
};

type RawPerson = Record<string, unknown>;

const BAD_GUESS_IMAGE_NAMES = new Set(["浅田眞澄美"]);

const MINISTER_KANA_MAP: Record<string, string> = {
  "高市早苗": "たかいちさなえ",
  "林芳正": "はやしよしまさ",
  "平口洋": "ひらぐちひろし",
  "茂木敏充": "もてぎとしみつ",
  "片山さつき": "かたやまさつき",
  "松本洋平": "まつもとようへい",
  "上野賢一郎": "うえのけんいちろう",
  "鈴木憲和": "すずきのりかず",
  "赤澤亮正": "あかざわりょうせい",
  "金子恭之": "かねこやすし",
  "石原宏高": "いしはらひろたか",
  "小泉進次郎": "こいずみしんじろう",
  "木原稔": "きはらみのる",
  "松本尚": "まつもとひさし",
  "牧野たかお": "まきのたかお",
  "あかま二郎": "あかまじろう",
  "黄川田仁志": "きかわだひとし",
  "城内実": "きうちみのる",
  "小野田紀美": "おのだきみ",
  "尾﨑正直": "おざきまさなお",
  "佐藤啓": "さとうけい",
  "露木康浩": "つゆきやすひろ",
  "岩尾信行": "いわおのぶゆき",
};

function toText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function toImages(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((img): img is string => typeof img === "string").map((img) => img.trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    const img = value.trim();
    return img ? [img] : [];
  }
  return [];
}

function normalizeCompact(value: string): string {
  return value.replace(/[\s\u3000]+/g, "").trim();
}

function splitNameAndKana(rawName: string) {
  const text = rawName.trim();
  const match = text.match(/^(.*?)（([^）]+)）$/u) ?? text.match(/^(.*?)\(([^)]+)\)$/u);
  if (!match) {
    return { name: text, kana: "" };
  }
  return {
    name: match[1].trim(),
    kana: normalizeCompact(match[2]),
  };
}

function deriveKana(v: RawPerson, cleanName: string, parsedKana: string): string {
  const explicit = normalizeCompact(toText(v.kana) || toText(v.nameKana) || toText(v.kanaName));
  if (explicit) return explicit;
  if (parsedKana) return parsedKana;
  return MINISTER_KANA_MAP[normalizeCompact(cleanName)] ?? "";
}


function splitJapaneseName(name: string): string[] {
  return name.trim().split(/[\s\u3000]+/u).filter(Boolean);
}

const FAMILY_NAME_OVERRIDES: Record<string, string> = {
  // Vice ministers
  "今枝宗一郎": "今枝",
  "田所嘉徳": "田所",
  "瀬戸隆一": "瀬戸",
  "岩田和親": "岩田",
  "鈴木隼人": "鈴木",
  "津島淳": "津島",
  "堀内詔子": "堀内",
  "三谷英弘": "三谷",
  "国光あやの": "国光",
  "中谷真一": "中谷",
  "小林茂樹": "小林",
  "中村裕之": "中村",
  "長坂康正": "長坂",
  "仁木博文": "仁木",
  "根本幸典": "根本",
  "井野俊郎": "井野",
  "山田賢司": "山田",
  "佐々木紀": "佐々木",
  "青山繁晴": "青山",
  "辻清人": "辻",
  "宮崎政久": "宮崎",
  // Councilors officers
  "関口昌一": "関口",
  "下野六太": "下野",
  // House officers
  "西村明宏": "西村",
  "島尻安伊子": "島尻",
  "國場幸之助": "國場",
  "宮路拓馬": "宮路",
  "山口俊一": "山口",
  "森英介": "森",
  "工藤彰三": "工藤",
  "古屋圭司": "古屋",
  "大串正樹": "大串",
  "冨樫博之": "冨樫",
  "武村展英": "武村",
  "美延映夫": "美延",
  "田中和徳": "田中",
  "古川康": "古川",
  "丹羽秀樹": "丹羽",
  "山下貴司": "山下",
  "藤井比早之": "藤井",
  "石井啓一": "石井",
  "斎藤洋明": "斎藤",
  "井上英孝": "井上",
  "坂本哲志": "坂本",
};

function getFamilyName(name: string): string {
  const parts = splitJapaneseName(name);
  if (parts.length >= 2) return parts[0];

  const compact = normalizeCompact(name);
  if (!compact) return "";

  const overridden = FAMILY_NAME_OVERRIDES[compact];
  if (overridden) return overridden;

  return "";
}

const VICE_MINISTER_FAMILY_NAMES: Record<string, string> = {
  "塩崎彰久": "塩崎", "中曽根康隆": "中曽根", "畦元将吾": "畦元",
  "三ッ林裕巳": "三ッ林", "高木啓": "高木", "浦野靖人": "浦野",
  "藤原崇": "藤原", "加藤鮎子": "加藤", "若林健太": "若林",
  "斎藤アレックス": "斎藤", "鈴木英敬": "鈴木", "谷川とむ": "谷川",
  "平沼正二郎": "平沼", "小寺裕雄": "小寺", "中野英幸": "中野",
  "西田昭二": "西田", "青山周平": "青山", "中田宏": "中田", "小田原潔": "小田原",
};

export function formatEntranceViceMinisterName(person: Person): string {
  const familyName = getFamilyName(person.name) || VICE_MINISTER_FAMILY_NAMES[normalizeCompact(person.name)];
  return `${familyName || person.name}副大臣`;
}

function buildFamilyNameCount(items: Person[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const familyName = getFamilyName(item.name);
    if (!familyName) continue;
    counts.set(familyName, (counts.get(familyName) ?? 0) + 1);
  }
  return counts;
}

function getCouncilorsOfficerTitle(person: Person, displayBaseName: string): string {
  const source = (person.subRole || person.group || person.role || "").replace(/\s*\/\s*参議院$/u, "").trim();

  if (source.includes("懲罰委員長")) return person.name;
  if (source.includes("図書館運営小委員長")) return `${displayBaseName}図書小委員長`;
  if (source.includes("庶務関係小委員長")) return `${displayBaseName}庶務小委員長`;
  if (source.includes("特別委員長")) return `${displayBaseName}特別委員長`;
  if (source.includes("調査会長")) return `${displayBaseName}調査会長`;
  if (source.includes("審査会会長") || source.includes("審査会長")) return `${displayBaseName}審査会会長`;
  if (source.endsWith("委員長")) return source;
  return person.name;
}

export function formatDisplayName(person: Person, target: Target, mode: AppMode, items: Person[] = []): string {
  if (mode !== "entrance") return person.name;

  const familyName = getFamilyName(person.name);
  const familyNameCounts = buildFamilyNameCount(items);
  const shouldUseFullName = !familyName || (familyNameCounts.get(familyName) ?? 0) > 1;
  const displayBaseName = shouldUseFullName ? person.name : familyName;

  if (target === "councilorsOfficersList") {
    return getCouncilorsOfficerTitle(person, displayBaseName);
  }

  if (target === "viceMinisters") {
    return `${displayBaseName}副大臣`;
  }

  if (target === "parliamentarySecretaries") {
    return person.name;
  }

  return person.name;
}


function stripChamberSuffix(value: string): string {
  return value.replace(/\s*\/\s*(参議院|衆議院)$/u, "").trim();
}

function getPartyOrGroupText(person: Person): string {
  return stripChamberSuffix(person.party || "");
}

function getRoleDetailText(person: Person, target: Target): string {
  switch (target) {
    case "ministers":
      return stripChamberSuffix(person.role || person.subRole || person.group || person.party || "");
    case "viceMinisters":
    case "parliamentarySecretaries":
    case "councilorsOfficersList":
    case "houseOfficersList":
      return stripChamberSuffix(person.subRole || person.role || person.group || person.party || "");
    default:
      return stripChamberSuffix(person.role || person.subRole || person.party || person.group || "");
  }
}

function isOfficerRoleRedundant(person: Person): boolean {
  const source = stripChamberSuffix(person.subRole || person.group || person.role || "");
  if (!source) return false;
  if (source.includes("懲罰委員長")) return false;
  if (source.includes("特別委員長")) return false;
  if (source.includes("調査会長")) return false;
  if (source.includes("審査会会長") || source.includes("審査会長")) return false;
  return source.endsWith("委員長");
}

export function shouldShowLearningHeadingKana(person: Person, target: Target, mode: AppMode, items: Person[] = []): boolean {
  if (mode !== "entrance") return true;
  if (target === "councilorsOfficersList" || target === "houseOfficersList") {
    return formatLearningHeading(person, target, mode, items) === person.name;
  }
  if (target === "viceMinisters") return false;
  const heading = formatLearningHeading(person, target, mode, items);
  return heading === person.name;
}

export function formatLearningHeading(person: Person, target: Target, mode: AppMode, items: Person[] = []): string {
  if (mode === "entrance" && target === "senators") {
    const familyName = getFamilyName(person.name);
    if (!familyName) return person.name;
    // 同じ読みの伊藤孝恵氏とは区別し、公明党の伊藤孝江氏だけを例外にする。
    if (normalizeCompact(person.name) === "伊藤孝江" && (person.party || person.group || "").includes("公明")) return familyName;
    const shared = person.senatorSurnameShared ?? (items.length === 0 || (buildFamilyNameCount(items).get(familyName) ?? 0) > 1);
    return shared ? person.name : familyName;
  }
  return mode === "entrance" ? formatDisplayName(person, target, mode, items) : person.name;
}

export function formatLearningSubline(person: Person, target: Target, mode: AppMode): string {
  const detail = getLearningDetailText(person, target, mode);
  return detail || formatNameWithKana(person);
}

export function getLearningDetailText(person: Person, target: Target, mode: AppMode): string {
  const roleDetail = getRoleDetailText(person, target);

  if (mode === "entrance") {
    return roleDetail || getPartyOrGroupText(person);
  }

  if (["ministers", "viceMinisters", "parliamentarySecretaries", "councilorsOfficersList", "houseOfficersList"].includes(target)) {
    return roleDetail || getPartyOrGroupText(person);
  }

  return getPartyOrGroupText(person);
}

export function getLearningAnswerLines(person: Person, target: Target, mode: AppMode): string[] {
  const detail = getLearningDetailText(person, target, mode);
  const partyOrGroup = getPartyOrGroupText(person);

  if (mode !== "entrance") {
    return [formatLearningSubline(person, target, mode)].filter(Boolean);
  }

  switch (target) {
    case "senators":
    case "representatives":
      return [partyOrGroup].filter(Boolean);
    case "ministers":
      return [detail].filter(Boolean);
    case "viceMinisters":
      return [formatNameWithKana(person), detail].filter(Boolean);
    case "parliamentarySecretaries":
      return [detail].filter(Boolean);
    case "councilorsOfficersList":
    case "houseOfficersList":
      if (formatLearningHeading(person, target, mode) === person.name) return [detail].filter(Boolean);
      if (isOfficerRoleRedundant(person)) return [formatNameWithKana(person)].filter(Boolean);
      return [formatNameWithKana(person), detail].filter(Boolean);
    default:
      return [detail || partyOrGroup].filter(Boolean);
  }
}

export function formatNameWithKana(person: Pick<Person, "name" | "kana">): string {
  return person.kana ? `${person.name}（${person.kana}）` : person.name;
}


export type PersonNameKanaOverride = {
  name?: string;
  kana?: string;
};

const PERSON_NAME_KANA_OVERRIDES_KEY = "person_name_kana_overrides_v1";

type OverrideMap = Record<string, PersonNameKanaOverride>;

function normalizeOverrideText(value: string | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

function getOverrideStorageKey(target: Target, id: number): string {
  return `${target}:${id}`;
}

function readOverrideMap(): OverrideMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PERSON_NAME_KANA_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as OverrideMap) : {};
  } catch {
    return {};
  }
}

function writeOverrideMap(map: OverrideMap) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(PERSON_NAME_KANA_OVERRIDES_KEY, JSON.stringify(map));
}

export function getPersonNameKanaOverrides(target: Target): Record<number, PersonNameKanaOverride> {
  const map = readOverrideMap();
  const out: Record<number, PersonNameKanaOverride> = {};
  for (const [key, value] of Object.entries(map)) {
    const [storedTarget, rawId] = key.split(":");
    if (storedTarget !== target) continue;
    const id = Number(rawId);
    if (!Number.isFinite(id) || id <= 0) continue;
    out[id] = {
      name: normalizeOverrideText(value?.name),
      kana: normalizeOverrideText(value?.kana),
    };
  }
  return out;
}

export function savePersonNameKanaOverride(target: Target, id: number, value: PersonNameKanaOverride) {
  const map = readOverrideMap();
  const key = getOverrideStorageKey(target, id);
  const nextName = normalizeOverrideText(value.name);
  const nextKana = normalizeOverrideText(value.kana);
  if (!nextName && !nextKana) {
    delete map[key];
  } else {
    map[key] = { name: nextName, kana: nextKana };
  }
  writeOverrideMap(map);
}

export function clearPersonNameKanaOverride(target: Target, id: number) {
  const map = readOverrideMap();
  delete map[getOverrideStorageKey(target, id)];
  writeOverrideMap(map);
}

export function clearAllPersonNameKanaOverrides(target: Target) {
  const map = readOverrideMap();
  for (const key of Object.keys(map)) {
    if (key.startsWith(`${target}:`)) delete map[key];
  }
  writeOverrideMap(map);
}

function applyNameKanaOverride(person: Person, target?: Target): Person {
  if (!target) return person;
  const override = getPersonNameKanaOverrides(target)[person.id];
  if (!override) return person;
  return {
    ...person,
    name: override.name || person.name,
    kana: override.kana || person.kana,
  };
}

function normalizePerson(value: unknown, index: number): Person | null {
  if (!value || typeof value !== "object") return null;
  const v = value as RawPerson;

  const rawName = toText(v.name);
  if (!rawName) return null;

  const rawId = Number(v.id);
  const id = Number.isFinite(rawId) && rawId > 0 ? rawId : index + 1;

  const split = splitNameAndKana(rawName);
  const cleanName = split.name;
  const kana = deriveKana(v, cleanName, split.kana);
  const group = toText(v.group) || toText(v.party) || toText(v.role);
  const party = toText(v.party);
  const district = toText(v.district) || toText(v.electoralDistrict) || toText(v.constituency);
  const role = toText(v.role) || toText(v.title) || toText(v.post) || toText(v.position);
  const subRole = toText(v.subRole) || toText(v.subrole) || toText(v.detailRole);
  const chamber = toText(v.chamber) || toText(v.house);
  const rawTerms = Number(v.terms ?? v.wins ?? v.electedCount);
  const terms = Number.isFinite(rawTerms) && rawTerms > 0 ? rawTerms : undefined;
  const rawNextElectionYear = Number(v.nextElectionYear ?? v.nextElection ?? v.electionYear);
  const nextElectionYear = Number.isFinite(rawNextElectionYear) && rawNextElectionYear > 0 ? rawNextElectionYear : undefined;
  const images = toImages(v.images ?? v.image);
  const aiGuess = v.aiGuess === true || toText(v.imageSource) === "web-fallback";
  const safeImages = aiGuess && BAD_GUESS_IMAGE_NAMES.has(cleanName) ? [] : images;

  return {
    id,
    name: cleanName,
    kana,
    group,
    party,
    district,
    role,
    subRole,
    chamber,
    terms,
    nextElectionYear,
    images: safeImages,
    profileUrl: toText(v.profileUrl) || undefined,
    aiGuess,
  };
}

function hasName(person: Person, names: Set<string>): boolean {
  return names.has(normalizeCompact(person.name));
}

function isCouncilorRolePerson(person: Person): boolean {
  const text = normalizeCompact([person.group, person.party, person.district, person.role, person.subRole, person.chamber].filter(Boolean).join(" / "));
  return text.includes("参議院");
}

async function loadRawPersons(baseUrl: string, target: Target): Promise<Person[]> {
  const res = await fetch(`${baseUrl}${targetDataPath[target]}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load: ${res.status}`);
  const json = (await res.json()) as unknown;
  if (!Array.isArray(json)) return [];
  return json
    .map((item, index) => normalizePerson(item, index))
    .filter((item): item is Person => item !== null)
    .filter((item) => Number.isFinite(item.id) && item.id > 0 && !!item.name);
}

function filterEntranceMode(items: Person[], target: Target, related: Partial<Record<Target, Person[]>> = {}): Person[] {
  switch (target) {
    case "senators": {
      const excludedNames = new Set<string>();
      for (const item of related.councilorsOfficersList ?? []) {
        excludedNames.add(normalizeCompact(item.name));
      }
      for (const sourceTarget of ["ministers", "viceMinisters", "parliamentarySecretaries"] as const) {
        for (const item of related[sourceTarget] ?? []) {
          if (isCouncilorRolePerson(item)) {
            excludedNames.add(normalizeCompact(item.name));
          }
        }
      }
      return items.filter((item) => !hasName(item, excludedNames));
    }
    case "representatives": {
      const excludedNames = new Set<string>();
      for (const sourceTarget of ["ministers", "viceMinisters", "parliamentarySecretaries"] as const) {
        for (const item of related[sourceTarget] ?? []) {
          const text = normalizeCompact([item.group, item.party, item.district].filter(Boolean).join(" / "));
          if (sourceTarget === "parliamentarySecretaries" || sourceTarget === "viceMinisters" || text.includes("衆議院")) {
            excludedNames.add(normalizeCompact(item.name));
          }
        }
      }
      return items.filter((item) => !hasName(item, excludedNames));
    }
    case "parliamentarySecretaries":
      return items.filter((item) => normalizeCompact([item.group, item.party].filter(Boolean).join(" / ")).includes("衆議院"));
    case "houseOfficersList":
      return [];
    default:
      return items;
  }
}

function filterByTarget(items: Person[], target?: Target, mode: AppMode = "basic", related: Partial<Record<Target, Person[]>> = {}): Person[] {
  if (!target) return items;
  if (mode === "entrance") return filterEntranceMode(items, target, related);
  return items;
}

export function parsePersonsJson(value: unknown, target?: Target, mode: AppMode = "basic", related: Partial<Record<Target, Person[]>> = {}): Person[] {
  if (!Array.isArray(value)) return [];

  const items = value
    .map((item, index) => normalizePerson(item, index))
    .filter((item): item is Person => item !== null)
    .filter((item) => Number.isFinite(item.id) && item.id > 0 && !!item.name)
    .map((item) => applyNameKanaOverride(item, target));

  if (target === "senators") {
    // 役職者の除外や会派での絞り込みより前に、参議院全体で同姓を判定する。
    const counts = buildFamilyNameCount(items);
    const senators = items.map(person => ({ ...person, senatorSurnameShared: (counts.get(getFamilyName(person.name)) ?? 0) > 1 }));
    return filterByTarget(senators, target, mode, related);
  }
  return filterByTarget(items, target, mode, related);
}

export async function loadPersonsForTarget(baseUrl: string, target: Target, mode: AppMode = "basic"): Promise<Person[]> {
  const related: Partial<Record<Target, Person[]>> = {};
  if (mode === "entrance") {
    if (target === "senators") {
      const [councilorsOfficersList, ministers, viceMinisters, parliamentarySecretaries] = await Promise.all([
        loadRawPersons(baseUrl, "councilorsOfficersList"),
        loadRawPersons(baseUrl, "ministers"),
        loadRawPersons(baseUrl, "viceMinisters"),
        loadRawPersons(baseUrl, "parliamentarySecretaries"),
      ]);
      related.councilorsOfficersList = councilorsOfficersList;
      related.ministers = ministers;
      related.viceMinisters = viceMinisters;
      related.parliamentarySecretaries = parliamentarySecretaries;
    }
    if (target === "representatives") {
      const [ministers, viceMinisters, parliamentarySecretaries] = await Promise.all([
        loadRawPersons(baseUrl, "ministers"),
        loadRawPersons(baseUrl, "viceMinisters"),
        loadRawPersons(baseUrl, "parliamentarySecretaries"),
      ]);
      related.ministers = ministers;
      related.viceMinisters = viceMinisters;
      related.parliamentarySecretaries = parliamentarySecretaries;
    }
  }

  const res = await fetch(`${baseUrl}${targetDataPath[target]}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load: ${res.status}`);
  const json = (await res.json()) as unknown;
  return parsePersonsJson(json, target, mode, related);
}
