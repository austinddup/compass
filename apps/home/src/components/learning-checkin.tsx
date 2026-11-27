"use client";

import { useId, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { AlertDialog } from "radix-ui";
import { Download, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { courseChapters } from "@/lib/course-map";
import {
  CHECKIN_STORAGE_KEY,
  IMPORT_MAX_BYTES,
  NOTE_MAX,
  backupFileName,
  clampNote,
  codePointLength,
  dropKept,
  localToday,
  mergeRecords,
  parseBackup,
  parseStore,
  recordKey,
  serialize,
  sortRecords,
  validateDraft,
  type CheckinRecord,
  type DraftErrors,
  type DraftField,
} from "@/lib/checkin";
import c from "./learning-checkin.module.css";

// 课次选项与合法课次集合（ENUM-01，D9）：由组件从课程目录计算后传给规则模块
const lessonOptions = courseChapters
  .flatMap((chapter) => chapter.lessons)
  .sort((a, b) => a.number - b.number);
const lessons: ReadonlySet<number> = new Set(lessonOptions.map((lesson) => lesson.number));
const lessonTitles = new Map(lessonOptions.map((lesson) => [lesson.number, lesson.title]));

const CHANGE_EVENT = "compass-checkin";
const NOT_MOUNTED = undefined;

const COPY = {
  scope:
    "打卡记录只保存在当前浏览器，不会上传或同步到其他设备；清除浏览器数据、使用无痕窗口或更换浏览器后将无法看到。请定期导出备份。",
  lessonPlaceholder: "选择课次",
  empty: "还没有打卡记录。学完一课后，在上方记下日期和一句收获。",
  saveFailed:
    "保存失败：当前浏览器无法保存打卡记录，可能已禁用网站数据或存储空间已满。你填写的内容仍保留，调整浏览器设置后可重试。",
  corrupt: "已保存的打卡数据无法读取。为避免覆盖原数据，暂时无法新增或删除记录。",
  backupHint: "清除浏览器数据前先导出备份，之后可在任意浏览器导入恢复。",
  importInvalid:
    "无法导入：文件不是有效的打卡备份（需为本页导出的 JSON 文件，且不超过 1 MB）。现有记录未改变。",
  saved: (n: number, date: string) => `已打卡：第 ${n} 课 · ${date}`,
  duplicate: (n: number, date: string) =>
    `第 ${n} 课在 ${date} 已经打过卡。如需修改，请先删除原记录再重新打卡。`,
  exported: (count: number) => `已导出 ${count} 条打卡记录。`,
  imported: (added: number, skipped: number, invalid: number) =>
    `导入完成：新增 ${added} 条，跳过重复 ${skipped} 条，无效 ${invalid} 条。`,
};

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}
function readRaw(): string | null {
  try {
    return localStorage.getItem(CHECKIN_STORAGE_KEY);
  } catch {
    return null;
  }
}
// 「今天」只在浏览器按本机时区计算；静态 HTML 中为 null（D6）
const subscribeNever = () => () => {};

type MutateResult<T> =
  { ok: true; value: T } | { ok: false; reason: "corrupt" | "write-failed" | "duplicate" };

/** 写前重读的统一写入（D3）：损坏数据绝不覆盖（BR-08），写入失败不改页面（BR-07），非法条目原样写回（D10）。 */
function mutate<T>(
  change: (
    current: CheckinRecord[],
  ) => { next: CheckinRecord[]; value: T; drop?: string } | "duplicate",
): MutateResult<T> {
  let raw: string | null;
  try {
    raw = localStorage.getItem(CHECKIN_STORAGE_KEY);
  } catch {
    return { ok: false, reason: "write-failed" };
  }
  const parsed = parseStore(raw);
  if (!parsed.ok) return { ok: false, reason: "corrupt" };
  const result = change(parsed.records);
  if (result === "duplicate") return { ok: false, reason: "duplicate" };
  try {
    const kept = result.drop ? dropKept(parsed.kept, result.drop) : parsed.kept;
    localStorage.setItem(CHECKIN_STORAGE_KEY, serialize(result.next, { kept }));
  } catch {
    return { ok: false, reason: "write-failed" };
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return { ok: true, value: result.value };
}

type Message = { tone: "status" | "alert"; text: string } | null;

function lessonLabel(n: number) {
  const title = lessonTitles.get(n);
  return title ? `第 ${n} 课 · ${title}` : `第 ${n} 课`;
}

export function LearningCheckin() {
  const id = useId();
  const raw = useSyncExternalStore<string | null | undefined>(
    subscribe,
    readRaw,
    () => NOT_MOUNTED,
  );
  const today = useSyncExternalStore<string | null>(subscribeNever, localToday, () => null);
  const stored = useMemo(() => (raw === NOT_MOUNTED ? null : parseStore(raw)), [raw]);
  const records = useMemo(() => (stored?.ok ? sortRecords(stored.records) : []), [stored]);
  const ready = today !== null && stored !== null;
  const corrupt = stored !== null && !stored.ok;
  const locked = !ready || corrupt;

  const [lesson, setLesson] = useState("");
  const [date, setDate] = useState<string | null>(null); // null 表示沿用「今天」
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<DraftErrors>({});
  const [message, setMessage] = useState<Message>(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const persistRequested = useRef(false);
  const savedAt = useRef(0);
  const lessonRef = useRef<HTMLSelectElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const dateValue = date ?? today ?? "";

  function requestPersist() {
    if (persistRequested.current) return;
    persistRequested.current = true;
    // NFR-06：best-effort，被拒或不支持时静默忽略
    navigator.storage?.persist?.().catch(() => {});
  }

  function failure(reason: "corrupt" | "write-failed" | "duplicate") {
    if (reason === "corrupt") setMessage({ tone: "alert", text: COPY.corrupt });
    else if (reason === "write-failed") setMessage({ tone: "alert", text: COPY.saveFailed });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current || !today || locked) return; // BR-05
    // 成功保存后紧接着的连点 / 连按回车：收获已清空，直接忽略，避免冒出「请填写」错误（AC-05）
    if (!note.trim() && Date.now() - savedAt.current < 600) return;
    submitting.current = true;
    setSaving(true);
    try {
      const checked = validateDraft({ lesson, date: dateValue, note }, today, lessons);
      if ("errors" in checked) {
        setErrors(checked.errors);
        setMessage(null);
        const first = (["lesson", "date", "note"] as DraftField[]).find((f) => checked.errors[f]);
        if (first) ({ lesson: lessonRef, date: dateRef, note: noteRef })[first].current?.focus();
        return;
      }
      setErrors({});
      const record: CheckinRecord = { ...checked.record, createdAt: new Date().toISOString() };
      const res = mutate((current) =>
        current.some((r) => recordKey(r) === recordKey(record))
          ? "duplicate"
          : { next: [...current, record], value: record },
      );
      if (res.ok) {
        savedAt.current = Date.now();
        setNote("");
        setMessage({ tone: "status", text: COPY.saved(record.lesson, record.date) });
        requestPersist();
        noteRef.current?.focus();
      } else if (res.reason === "duplicate") {
        setMessage({ tone: "status", text: COPY.duplicate(record.lesson, record.date) });
      } else failure(res.reason);
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  function remove(target: CheckinRecord): boolean {
    const key = recordKey(target);
    const res = mutate((current) => ({
      next: current.filter((r) => recordKey(r) !== key),
      value: null,
      drop: key,
    }));
    if (res.ok) setMessage(null);
    else failure(res.reason);
    return res.ok;
  }

  function exportBackup() {
    if (!today || !records.length) return;
    const blob = new Blob([serialize(records, { exportedAt: new Date().toISOString() })], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = backupFileName(today);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setMessage({ tone: "status", text: COPY.exported(records.length) });
  }

  async function importBackup(file: File) {
    if (!today) return;
    const invalidFile = () => setMessage({ tone: "alert", text: COPY.importInvalid });
    if (file.size > IMPORT_MAX_BYTES) return invalidFile();
    let text: string;
    try {
      text = await file.text();
    } catch {
      return invalidFile();
    }
    const backup = parseBackup(text, today, lessons);
    if (!backup.ok) return invalidFile();
    const res = mutate((current) => {
      const merged = mergeRecords(current, backup.records);
      return { next: merged.records, value: merged };
    });
    if (res.ok) {
      setMessage({
        tone: "status",
        text: COPY.imported(res.value.added, res.value.skipped, backup.invalid),
      });
      if (res.value.added) requestPersist();
    } else failure(res.reason);
  }

  const describe = (field: DraftField, extra?: string) =>
    [errors[field] ? `${id}-${field}-error` : "", extra ?? ""].filter(Boolean).join(" ") ||
    undefined;
  const fieldError = (field: DraftField) =>
    errors[field] ? (
      <p id={`${id}-${field}-error`} className={c.fieldError}>
        {errors[field]}
      </p>
    ) : null;

  return (
    <div className={c.checkin}>
      <p className={c.scope}>{COPY.scope}</p>
      <form className={c.form} onSubmit={submit} noValidate aria-label="新增学习打卡">
        <div className={c.field}>
          <label htmlFor={`${id}-lesson`}>
            课次 <span aria-hidden="true">*</span>
          </label>
          <select
            ref={lessonRef}
            id={`${id}-lesson`}
            className={c.select}
            value={lesson}
            required
            disabled={locked}
            aria-invalid={errors.lesson ? true : undefined}
            aria-describedby={describe("lesson")}
            onChange={(e) => setLesson(e.target.value)}
          >
            <option value="">{COPY.lessonPlaceholder}</option>
            {lessonOptions.map((item) => (
              <option key={item.number} value={item.number}>
                第 {item.number} 课 · {item.title}
              </option>
            ))}
          </select>
          {fieldError("lesson")}
        </div>
        <div className={c.field}>
          <label htmlFor={`${id}-date`}>
            学习日期 <span aria-hidden="true">*</span>
          </label>
          <Input
            ref={dateRef}
            id={`${id}-date`}
            type="date"
            className={c.control}
            value={dateValue}
            max={today ?? undefined}
            required
            disabled={locked}
            aria-invalid={errors.date ? true : undefined}
            aria-describedby={describe("date")}
            onChange={(e) => setDate(e.target.value)}
          />
          {fieldError("date")}
        </div>
        <div className={`${c.field} ${c.noteField}`}>
          <label htmlFor={`${id}-note`}>
            学习收获 <span aria-hidden="true">*</span>
          </label>
          <Input
            ref={noteRef}
            id={`${id}-note`}
            className={c.control}
            value={note}
            placeholder="一句话记录这节课的收获"
            autoComplete="off"
            required
            disabled={locked}
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={describe("note", `${id}-note-count`)}
            onChange={(e) => setNote(clampNote(e.target.value))}
          />
          <div className={c.noteMeta}>
            {fieldError("note")}
            <span id={`${id}-note-count`} className={c.counter}>
              {codePointLength(note)} / {NOTE_MAX}
            </span>
          </div>
        </div>
        <div className={c.submitRow}>
          <Button type="submit" className={c.submit} disabled={locked || saving}>
            {saving ? "保存中…" : "打卡"}
          </Button>
        </div>
      </form>
      <div role="status" aria-live="polite" className={c.status}>
        {message?.tone === "status" ? message.text : ""}
      </div>
      <div role="alert" className={c.alert}>
        {message?.tone === "alert" ? message.text : ""}
      </div>

      <div className={c.history}>
        <div className={c.historyHeader}>
          <h3 ref={historyHeading} tabIndex={-1}>
            打卡历史 · 共 {records.length} 条
          </h3>
          <div className={c.backupActions}>
            <Button
              type="button"
              className={c.action}
              disabled={!ready || corrupt || !records.length}
              onClick={exportBackup}
            >
              <Download data-icon="inline-start" aria-hidden="true" />
              导出备份
            </Button>
            <Button
              type="button"
              className={c.action}
              disabled={locked}
              onClick={() => fileInput.current?.click()}
            >
              <Upload data-icon="inline-start" aria-hidden="true" />
              导入备份
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              hidden
              data-testid="checkin-import"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void importBackup(file);
              }}
            />
          </div>
        </div>
        <p className={c.backupHint}>{COPY.backupHint}</p>
        {corrupt ? (
          <p className={c.corrupt}>{COPY.corrupt}</p>
        ) : records.length ? (
          <ol className={c.list}>
            {records.map((r) => (
              <li key={recordKey(r)} className={c.item}>
                <div className={c.itemMeta}>
                  <time dateTime={r.date}>{r.date}</time>
                  <strong>{lessonLabel(r.lesson)}</strong>
                </div>
                <p className={c.itemNote}>{r.note}</p>
                <DeleteRecord
                  record={r}
                  disabled={locked}
                  onConfirm={() => remove(r)}
                  onDeleted={() => historyHeading.current?.focus()}
                />
              </li>
            ))}
          </ol>
        ) : (
          <p className={c.empty}>{ready ? COPY.empty : ""}</p>
        )}
      </div>
    </div>
  );
}

function DeleteRecord({
  record,
  disabled,
  onConfirm,
  onDeleted,
}: {
  record: CheckinRecord;
  disabled: boolean;
  onConfirm: () => boolean;
  onDeleted: () => void;
}) {
  const deleted = useRef(false);
  const target = `第 ${record.lesson} 课 · ${record.date}`;
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>
        <Button
          type="button"
          className={c.delete}
          disabled={disabled}
          aria-label={`删除 ${target} 的打卡`}
        >
          <Trash2 data-icon="inline-start" aria-hidden="true" />
          删除
        </Button>
      </AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={c.overlay} />
        <AlertDialog.Content
          className={c.dialog}
          onCloseAutoFocus={(event) => {
            // 取消：Radix 把焦点还给触发的「删除」按钮；确认删除后按钮已不存在，焦点移到历史标题
            if (deleted.current) {
              event.preventDefault();
              onDeleted();
            }
          }}
        >
          <AlertDialog.Title className={c.dialogTitle}>删除这条打卡？</AlertDialog.Title>
          <AlertDialog.Description className={c.dialogBody}>
            将删除「{target}」的打卡记录，删除后无法恢复。
          </AlertDialog.Description>
          <div className={c.dialogActions}>
            <AlertDialog.Cancel asChild>
              <Button type="button" className={c.action}>
                取消
              </Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button
                type="button"
                className={`${c.action} ${c.danger}`}
                onClick={() => {
                  deleted.current = onConfirm();
                }}
              >
                删除
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
