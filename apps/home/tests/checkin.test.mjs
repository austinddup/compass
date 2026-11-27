import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CHECKIN_FORMAT,
  NOTE_MAX,
  backupFileName,
  clampNote,
  dropKept,
  isCalendarDate,
  localToday,
  mergeRecords,
  parseBackup,
  parseStore,
  recordKey,
  serialize,
  sortRecords,
  validateDraft,
} from "../src/lib/checkin.ts";

const lessons = new Set([11, 15, 16]);
const today = "2026-11-25";
const rec = (lesson, date, note = "收获", createdAt = `${date}T08:00:00.000Z`) => ({
  lesson,
  date,
  note,
  createdAt,
});
const envelope = (records, extra = {}) =>
  JSON.stringify({ format: CHECKIN_FORMAT, version: 1, ...extra, records });

test("validateDraft accepts a valid draft and trims the note", () => {
  assert.deepEqual(
    validateDraft({ lesson: "15", date: today, note: "  理解了步数上限 " }, today, lessons),
    {
      record: { lesson: 15, date: today, note: "理解了步数上限" },
    },
  );
});

test("validateDraft reports BR-01~03 errors with the PRD copy", () => {
  const result = validateDraft({ lesson: "", date: "", note: "   " }, today, lessons);
  assert.deepEqual(result, {
    errors: { lesson: "请选择课次。", date: "请选择学习日期。", note: "请填写一句学习收获。" },
  });
  assert.equal(
    validateDraft({ lesson: "99", date: today, note: "x" }, today, lessons).errors.lesson,
    "请选择课次。",
  );
  assert.equal(
    validateDraft({ lesson: "15", date: "2026-11-26", note: "x" }, today, lessons).errors.date,
    "学习日期不能晚于今天。",
  );
  assert.equal(
    validateDraft({ lesson: "15", date: "2026-02-30", note: "x" }, today, lessons).errors.date,
    "请选择学习日期。",
  );
  assert.ok(
    "errors" in
      validateDraft({ lesson: "15", date: today, note: "字".repeat(NOTE_MAX + 1) }, today, lessons),
  );
  assert.ok(
    "record" in
      validateDraft({ lesson: "15", date: today, note: "字".repeat(NOTE_MAX) }, today, lessons),
  );
});

test("calendar dates, local today, note clamp and file name", () => {
  assert.equal(isCalendarDate("2028-02-29"), true);
  assert.equal(isCalendarDate("2026-02-29"), false);
  assert.equal(isCalendarDate("2026-1-05"), false);
  assert.equal(localToday(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  assert.equal([...clampNote("😀".repeat(130))].length, NOTE_MAX);
  assert.equal(clampNote("短句"), "短句");
  assert.equal(backupFileName(today), "compass-checkin-2026-11-25.json");
});

test("recordKey identifies lesson + date (BR-04)", () => {
  assert.equal(recordKey(rec(15, today)), recordKey(rec(15, today, "另一句")));
  assert.notEqual(recordKey(rec(15, today)), recordKey(rec(15, "2026-11-24")));
});

test("parseStore treats empty storage as no records", () => {
  assert.deepEqual(parseStore(null), { ok: true, records: [], kept: [] });
});

test("parseStore rejects unreadable data (BR-08)", () => {
  for (const raw of [
    "{not json",
    "[]",
    JSON.stringify({ format: "other", version: 1, records: [] }),
    envelope([], { version: 2 }),
  ]) {
    assert.deepEqual(parseStore(raw), { ok: false }, raw);
  }
});

test("parseStore skips invalid items for display but keeps them for write-back (D10)", () => {
  const bad = { lesson: 15, date: "2026-13-01", note: "坏", createdAt: "x" };
  const outside = rec(50, "2026-11-20"); // 目录外课次：读取时仍保留
  const parsed = parseStore(envelope([rec(15, today), bad, outside]));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.records, [rec(15, today), outside]);
  assert.deepEqual(parsed.kept, [bad]);
  const written = parseStore(serialize([...parsed.records, rec(16, today)], { kept: parsed.kept }));
  assert.deepEqual(written.kept, [bad]);
  assert.equal(written.records.length, 3);
});

test("serialize round-trips and only exports include exportedAt (BR-10)", () => {
  const records = [rec(15, today), rec(11, "2026-11-01")];
  const text = serialize(records, { exportedAt: "2026-11-25T10:00:00.000Z" });
  const json = JSON.parse(text);
  assert.equal(json.format, CHECKIN_FORMAT);
  assert.equal(json.version, 1);
  assert.equal(json.exportedAt, "2026-11-25T10:00:00.000Z");
  assert.deepEqual(json.records, records);
  assert.equal("exportedAt" in JSON.parse(serialize(records)), false);
  assert.deepEqual(parseBackup(text, today, lessons), { ok: true, records, invalid: 0 });
});

test("parseBackup rejects whole files with a bad envelope (BR-11)", () => {
  for (const text of [
    "hello",
    "{}",
    JSON.stringify({ records: [] }),
    envelope([], { version: 9 }),
  ]) {
    assert.deepEqual(parseBackup(text, today, lessons), { ok: false }, text);
  }
});

test("parseBackup counts items that fail the add rules as invalid", () => {
  const result = parseBackup(
    envelope([rec(15, today), rec(99, today), rec(15, "2026-11-26"), { lesson: "15" }]),
    today,
    lessons,
  );
  assert.deepEqual(result, { ok: true, records: [rec(15, today)], invalid: 3 });
});

test("mergeRecords keeps existing records and skips file duplicates (BR-12, AC-13)", () => {
  const current = [rec(15, "2026-11-25", "收获 A")];
  const backup = parseBackup(
    envelope([
      rec(15, "2026-11-25", "收获 B"),
      rec(16, "2026-11-24"),
      rec(16, "2026-11-30-bad"),
      rec(16, "2026-11-24", "重复"),
    ]),
    today,
    lessons,
  );
  assert.equal(backup.invalid, 1);
  const merged = mergeRecords(current, backup.records);
  assert.equal(merged.added, 1);
  assert.equal(merged.skipped, 2);
  assert.equal(merged.records.find((r) => r.lesson === 15).note, "收获 A");
  assert.ok(merged.records.some((r) => r.lesson === 16 && r.note === "收获"));
});

test("sortRecords orders by date desc then createdAt desc (FR-03)", () => {
  const sorted = sortRecords([
    rec(11, "2026-11-23"),
    rec(15, "2026-11-25", "早", "2026-11-25T01:00:00.000Z"),
    rec(16, "2026-11-24"),
    rec(16, "2026-11-25", "晚", "2026-11-25T09:00:00.000Z"),
  ]);
  assert.deepEqual(
    sorted.map((r) => recordKey(r)),
    ["16@2026-11-25", "15@2026-11-25", "16@2026-11-24", "11@2026-11-23"],
  );
});

test("dropKept removes same-key valid duplicates so a deleted record stays deleted", () => {
  const bad = { lesson: 15, date: "2026-13-01", note: "坏", createdAt: "x" };
  const parsed = parseStore(envelope([rec(15, today, "第一份"), rec(15, today, "第二份"), bad]));
  assert.equal(parsed.kept.length, 2);
  const kept = dropKept(parsed.kept, recordKey(rec(15, today)));
  assert.deepEqual(kept, [bad]);
  const after = parseStore(serialize([], { kept }));
  assert.deepEqual(after.records, []);
  assert.deepEqual(after.kept, [bad]);
});
