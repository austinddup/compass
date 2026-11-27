// 学习打卡规则模块：纯函数，不导入任何模块（课次集合由调用方传入），便于 node --test 直接加载。
export const CHECKIN_STORAGE_KEY = "compass-home-checkin-v1";
export const CHECKIN_FORMAT = "compass-checkin";
export const CHECKIN_VERSION = 1;
export const NOTE_MAX = 120;
export const IMPORT_MAX_BYTES = 1024 * 1024;

export type CheckinRecord = { lesson: number; date: string; note: string; createdAt: string };
export type Draft = { lesson: string; date: string; note: string };
export type DraftField = keyof Draft;
export type DraftErrors = Partial<Record<DraftField, string>>;
export type Lessons = ReadonlySet<number>;

export const COPY = {
  lessonMissing: "请选择课次。",
  dateMissing: "请选择学习日期。",
  dateFuture: "学习日期不能晚于今天。",
  noteMissing: "请填写一句学习收获。",
} as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function codePointLength(value: string): number {
  return [...value].length;
}

export function recordKey({ lesson, date }: Pick<CheckinRecord, "lesson" | "date">): string {
  return `${lesson}@${date}`;
}

export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function clampNote(input: string): string {
  const chars = [...input];
  return chars.length > NOTE_MAX ? chars.slice(0, NOTE_MAX).join("") : input;
}

export function isCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export type DraftResult =
  { errors: DraftErrors } | { record: Pick<CheckinRecord, "lesson" | "date" | "note"> };

export function validateDraft(d: Draft, today: string, lessons: Lessons): DraftResult {
  const errors: DraftErrors = {};
  const lesson = Number(d.lesson);
  if (!d.lesson || !Number.isInteger(lesson) || !lessons.has(lesson)) {
    errors.lesson = COPY.lessonMissing;
  }
  if (!isCalendarDate(d.date)) errors.date = COPY.dateMissing;
  else if (d.date > today) errors.date = COPY.dateFuture; // 同为 YYYY-MM-DD，字符串比较即日期比较
  const note = d.note.trim();
  // 输入端已截断到 NOTE_MAX；超长只可能来自绕过输入框，按同一文案拦截
  if (!note || codePointLength(note) > NOTE_MAX) errors.note = COPY.noteMissing;
  return Object.keys(errors).length ? { errors } : { record: { lesson, date: d.date, note } };
}

function isRecord(value: unknown): value is CheckinRecord {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.lesson === "number" &&
    Number.isInteger(r.lesson) &&
    r.lesson > 0 &&
    typeof r.date === "string" &&
    isCalendarDate(r.date) &&
    typeof r.note === "string" &&
    r.note.trim().length > 0 &&
    codePointLength(r.note.trim()) <= NOTE_MAX &&
    typeof r.createdAt === "string" &&
    !Number.isNaN(Date.parse(r.createdAt))
  );
}

function pick(r: CheckinRecord): CheckinRecord {
  return { lesson: r.lesson, date: r.date, note: r.note.trim(), createdAt: r.createdAt };
}

function readEnvelope(text: string): unknown[] | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const env = value as Record<string, unknown>;
  if (env.format !== CHECKIN_FORMAT || env.version !== CHECKIN_VERSION) return null;
  return Array.isArray(env.records) ? env.records : null;
}

export type StoreResult = { ok: true; records: CheckinRecord[]; kept: unknown[] } | { ok: false };

/** 读取已存数据：结构不合法的单条记录不展示，但放入 kept 以便写回时原样保留（BR-08、D10）。 */
export function parseStore(raw: string | null): StoreResult {
  if (raw === null) return { ok: true, records: [], kept: [] };
  const items = readEnvelope(raw);
  if (!items) return { ok: false };
  const records: CheckinRecord[] = [];
  const kept: unknown[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (isRecord(item) && !seen.has(recordKey(item))) {
      seen.add(recordKey(item));
      records.push(pick(item));
    } else kept.push(item);
  }
  return { ok: true, records, kept };
}

/** 删除时一并移除 kept 中同键的合法条目，避免它在下次读取时顶替被删记录重新出现。 */
export function dropKept(kept: unknown[], key: string): unknown[] {
  return kept.filter((item) => !(isRecord(item) && recordKey(item) === key));
}

export type BackupResult = { ok: true; records: CheckinRecord[]; invalid: number } | { ok: false };

/** 解析备份文件内容：格式不符整份拒绝；单条按新增规则校验，不合格计入 invalid（BR-11）。 */
export function parseBackup(text: string, today: string, lessons: Lessons): BackupResult {
  const items = readEnvelope(text);
  if (!items) return { ok: false };
  const records: CheckinRecord[] = [];
  let invalid = 0;
  for (const item of items) {
    if (isRecord(item) && lessons.has(item.lesson) && item.date <= today) records.push(pick(item));
    else invalid += 1;
  }
  return { ok: true, records, invalid };
}

/** 合并导入记录：已有键优先，文件内同键只取第一条，只增不删（BR-12）。 */
export function mergeRecords(current: CheckinRecord[], incoming: CheckinRecord[]) {
  const seen = new Set(current.map(recordKey));
  const records = [...current];
  let added = 0;
  let skipped = 0;
  for (const r of incoming) {
    const key = recordKey(r);
    if (seen.has(key)) {
      skipped += 1;
      continue;
    }
    seen.add(key);
    records.push(r);
    added += 1;
  }
  return { records, added, skipped };
}

/** 学习日期倒序，同日按创建时间倒序（FR-03）。 */
export function sortRecords(records: CheckinRecord[]): CheckinRecord[] {
  return [...records].sort((a, b) =>
    a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : a.date < b.date ? 1 : -1,
  );
}

export function serialize(
  records: CheckinRecord[],
  opts: { exportedAt?: string; kept?: unknown[] } = {},
): string {
  return JSON.stringify({
    format: CHECKIN_FORMAT,
    version: CHECKIN_VERSION,
    ...(opts.exportedAt ? { exportedAt: opts.exportedAt } : {}),
    records: [...records.map(pick), ...(opts.kept ?? [])],
  });
}

export function backupFileName(today: string): string {
  return `compass-checkin-${today}.json`;
}
