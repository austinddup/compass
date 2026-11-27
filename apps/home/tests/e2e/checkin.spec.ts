import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

// Feature 970 学习打卡 E2E：按 PRD AC-01~14 与 NFR-06 组织；运行于静态导出站点。
const KEY = "compass-home-checkin-v1";
const READINESS_KEY = "compass-home-readiness-v1";
const SCOPE =
  "打卡记录只保存在当前浏览器，不会上传或同步到其他设备；清除浏览器数据、使用无痕窗口或更换浏览器后将无法看到。请定期导出备份。";
const SAVE_FAILED =
  "保存失败：当前浏览器无法保存打卡记录，可能已禁用网站数据或存储空间已满。你填写的内容仍保留，调整浏览器设置后可重试。";
const CORRUPT = "已保存的打卡数据无法读取。为避免覆盖原数据，暂时无法新增或删除记录。";
const IMPORT_INVALID =
  "无法导入：文件不是有效的打卡备份（需为本页导出的 JSON 文件，且不超过 1 MB）。现有记录未改变。";

function day(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const today = day();
const rec = (lesson: number, date: string, note = "收获", createdAt = `${date}T08:00:00.000Z`) => ({
  lesson,
  date,
  note,
  createdAt,
});
const envelope = (records: unknown[]) =>
  JSON.stringify({ format: "compass-checkin", version: 1, records });

const hydrationErrors = new WeakMap<Page, string[]>();

async function open(page: Page) {
  const errors: string[] = [];
  hydrationErrors.set(page, errors);
  page.on("console", (msg) => {
    if (msg.type() === "error" && /hydrat/i.test(msg.text())) errors.push(msg.text());
  });
  page.on("pageerror", (err) => {
    if (/hydrat/i.test(err.message)) errors.push(err.message);
  });
  await page.goto("/learning/");
  await ready(page);
}
async function ready(page: Page) {
  await expect(checkin(page).getByRole("button", { name: "打卡", exact: true })).toBeEnabled();
}
const checkin = (page: Page) => page.locator("section#checkin");
const lessonField = (page: Page) => checkin(page).getByLabel("课次");
const dateField = (page: Page) => checkin(page).getByLabel("学习日期");
const noteField = (page: Page) => checkin(page).getByLabel("学习收获");
const submitButton = (page: Page) =>
  checkin(page).getByRole("button", { name: "打卡", exact: true });
// 空的状态区 / 告警区按 CSS 隐藏，用属性选择器定位以便断言为空
const statusArea = (page: Page) => checkin(page).locator('[role="status"]');
const alertArea = (page: Page) => checkin(page).locator('[role="alert"]');
const historyTitle = (page: Page) => checkin(page).getByRole("heading", { level: 3 });
const items = (page: Page) => checkin(page).getByRole("listitem");
const stored = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);

async function seed(page: Page, value: string) {
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, value]);
  await page.reload();
  await page.locator("section#checkin form").waitFor();
}
async function fill(page: Page, lesson: string, note: string, date?: string) {
  await lessonField(page).selectOption(lesson);
  if (date !== undefined) await dateField(page).fill(date);
  await noteField(page).fill(note);
}

test.afterEach(async ({ page }) => {
  expect(hydrationErrors.get(page) ?? [], "no hydration errors").toEqual([]);
});

test("AC-01 / NFR-06：成功打卡，默认日期为今天，首次保存后申请一次持久存储", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __persistCalls: number };
    w.__persistCalls = 0;
    if (navigator.storage) {
      navigator.storage.persist = async () => {
        w.__persistCalls += 1;
        return true;
      };
    }
  });
  await open(page);
  await expect(checkin(page).getByText(SCOPE)).toBeVisible();
  await expect(dateField(page)).toHaveValue(today);
  await expect(checkin(page).getByText("还没有打卡记录。")).toBeVisible();
  await fill(page, "15", "理解了步数上限");
  await submitButton(page).click();
  await expect(statusArea(page)).toHaveText(`已打卡：第 15 课 · ${today}`);
  await expect(historyTitle(page)).toHaveText("打卡历史 · 共 1 条");
  await expect(items(page)).toHaveCount(1);
  await expect(items(page).first()).toContainText("第 15 课 · ");
  await expect(items(page).first()).toContainText("理解了步数上限");
  await expect(noteField(page)).toHaveValue("");
  await expect(noteField(page)).toBeFocused();
  await expect(lessonField(page)).toHaveValue("15");
  await expect(dateField(page)).toHaveValue(today);
  await fill(page, "16", "第二条");
  await submitButton(page).click();
  await expect(items(page)).toHaveCount(2);
  expect(
    await page.evaluate(() => (window as unknown as { __persistCalls: number }).__persistCalls),
  ).toBe(1);
});

test("AC-02：刷新后记录保留，按日期倒序", async ({ page }) => {
  await open(page);
  await seed(page, envelope([rec(11, "2026-11-23"), rec(15, "2026-11-25"), rec(16, "2026-11-24")]));
  await expect(historyTitle(page)).toHaveText("打卡历史 · 共 3 条");
  await expect(items(page).locator("time")).toHaveText(["2026-11-25", "2026-11-24", "2026-11-23"]);
});

test("AC-03：空输入与非法输入被拦截，焦点到第一个出错字段", async ({ page }) => {
  await open(page);
  await submitButton(page).click();
  await expect(checkin(page).getByText("请选择课次。")).toBeVisible();
  await expect(checkin(page).getByText("请填写一句学习收获。")).toBeVisible();
  await expect(lessonField(page)).toBeFocused();
  await expect(lessonField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(lessonField(page)).toHaveAccessibleDescription("请选择课次。");

  await lessonField(page).selectOption("15");
  await dateField(page).fill("");
  await noteField(page).fill("有内容");
  await submitButton(page).click();
  await expect(checkin(page).getByText("请选择学习日期。")).toBeVisible();
  await expect(dateField(page)).toBeFocused();

  await dateField(page).fill(day(1));
  await submitButton(page).click();
  await expect(checkin(page).getByText("学习日期不能晚于今天。")).toBeVisible();

  await dateField(page).fill(today);
  await noteField(page).fill("    ");
  await submitButton(page).click();
  await expect(checkin(page).getByText("请填写一句学习收获。")).toBeVisible();
  await expect(noteField(page)).toBeFocused();
  await expect(noteField(page)).toHaveAttribute("aria-invalid", "true");
  await expect(lessonField(page)).toHaveValue("15");
  expect(await stored(page)).toBeNull();
});

test("AC-04：同课次同日期重复打卡被拒，改日期后成功", async ({ page }) => {
  await open(page);
  await seed(page, envelope([rec(15, today, "原记录")]));
  await fill(page, "15", "再来一次");
  await submitButton(page).click();
  await expect(statusArea(page)).toHaveText(
    `第 15 课在 ${today} 已经打过卡。如需修改，请先删除原记录再重新打卡。`,
  );
  await expect(items(page)).toHaveCount(1);
  await expect(noteField(page)).toHaveValue("再来一次");
  await dateField(page).fill(day(-1));
  await submitButton(page).click();
  await expect(items(page)).toHaveCount(2);
});

test("AC-05：快速连点与连按回车只保存一次", async ({ page }) => {
  await open(page);
  await fill(page, "15", "连点");
  // 真实鼠标三连击：每次点击是独立事件，与用户快速连点一致
  await submitButton(page).click({ clickCount: 3 });
  await expect(items(page)).toHaveCount(1);
  await expect(statusArea(page)).toHaveText(`已打卡：第 15 课 · ${today}`);
  await expect(checkin(page).getByText("请填写一句学习收获。")).toHaveCount(0);

  await fill(page, "16", "回车");
  await noteField(page).press("Enter");
  await noteField(page).press("Enter");
  await noteField(page).press("Enter");
  await expect(items(page)).toHaveCount(2);
  await expect(statusArea(page)).toHaveText(`已打卡：第 16 课 · ${today}`);
  await expect(checkin(page).getByText("请填写一句学习收获。")).toHaveCount(0);
  expect(JSON.parse((await stored(page)) ?? "{}").records).toHaveLength(2);
});

test("AC-06：保存失败时告警、保留输入，恢复后可重试", async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if ((window as unknown as { __failSave?: boolean }).__failSave)
        throw new DOMException("quota", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await open(page);
  await page.evaluate(() => ((window as unknown as { __failSave: boolean }).__failSave = true));
  await fill(page, "15", "会失败", day(-2));
  await submitButton(page).click();
  await expect(alertArea(page)).toHaveText(SAVE_FAILED);
  await expect(items(page)).toHaveCount(0);
  await expect(lessonField(page)).toHaveValue("15");
  await expect(dateField(page)).toHaveValue(day(-2));
  await expect(noteField(page)).toHaveValue("会失败");
  await page.evaluate(() => ((window as unknown as { __failSave: boolean }).__failSave = false));
  await submitButton(page).click();
  await expect(items(page)).toHaveCount(1);
  await expect(alertArea(page)).toHaveText("");
});

test("AC-07：删除需确认，Esc 取消后焦点返回，弹窗打开时页面不翻屏", async ({ page }) => {
  await open(page);
  await seed(page, envelope([rec(15, "2026-11-25"), rec(16, "2026-11-24")]));
  const first = checkin(page).getByRole("button", { name: "删除 第 15 课 · 2026-11-25 的打卡" });
  await first.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800);
  await first.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("将删除「第 15 课 · 2026-11-25」的打卡记录，删除后无法恢复。");

  // D7 / 评审 P1-2：弹窗打开时滚轮与翻页键不应移动背后的页面
  const before = await page.evaluate(() => window.scrollY);
  await page.mouse.move(40, 500);
  await page.mouse.wheel(0, 800);
  await page.waitForTimeout(900);
  await page.keyboard.press("PageDown");
  await page.waitForTimeout(900);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(first).toBeFocused();
  await expect(items(page)).toHaveCount(2);

  await first.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "删除" }).click();
  await expect(historyTitle(page)).toHaveText("打卡历史 · 共 1 条");
  await expect(historyTitle(page)).toBeFocused();
  await page.reload();
  await expect(historyTitle(page)).toHaveText("打卡历史 · 共 1 条");
});

test("AC-08：已存数据损坏时不覆盖；单条非法跳过且写回保留", async ({ page }) => {
  await open(page);
  await seed(page, "{broken");
  await expect(checkin(page).getByText(CORRUPT)).toBeVisible();
  await expect(submitButton(page)).toBeDisabled();
  await expect(checkin(page).getByRole("button", { name: "导入备份" })).toBeDisabled();
  await expect(checkin(page).getByRole("button", { name: "导出备份" })).toBeDisabled();
  expect(await stored(page)).toBe("{broken");

  const bad = { lesson: 15, date: "2026-13-01", note: "坏", createdAt: "x" };
  await seed(page, envelope([rec(15, "2026-11-25", "好的一条"), bad]));
  await expect(items(page)).toHaveCount(1);
  await fill(page, "16", "新记录");
  await submitButton(page).click();
  await expect(items(page)).toHaveCount(2);
  expect(JSON.parse((await stored(page)) ?? "{}").records).toContainEqual(bad);
});

test("AC-09：两个标签页均显示保存范围，A 页打卡后 B 页同步", async ({ context }) => {
  const a = await context.newPage();
  const b = await context.newPage();
  await open(a);
  await open(b);
  await expect(checkin(a).getByText(SCOPE)).toBeVisible();
  await expect(checkin(b).getByText(SCOPE)).toBeVisible();
  await fill(a, "15", "多标签页");
  await submitButton(a).click();
  await expect(items(b)).toHaveCount(1);
  await expect(items(b).first()).toContainText("多标签页");
});

test("AC-10：窄屏无横向滚动、控件 ≥ 44px、链接跳转、纯文本、不动清单", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await fill(page, "15", "<b>x</b>");
  await submitButton(page).click();
  await expect(items(page).first().getByText("<b>x</b>")).toBeVisible();
  await expect(items(page).first().locator("b")).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
  for (const control of [
    lessonField(page),
    dateField(page),
    noteField(page),
    submitButton(page),
    checkin(page).getByRole("button", { name: "导出备份" }),
    checkin(page).getByRole("button", { name: "导入备份" }),
    checkin(page).getByRole("button", { name: /^删除 / }),
  ]) {
    const box = await control.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await checkin(page).screenshot({ path: info.outputPath("checkin-390.png") });
  expect(await page.evaluate((k) => localStorage.getItem(k), READINESS_KEY)).toBeNull();

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/learning/#practice");
  await ready(page);
  await page.locator("#practice").getByRole("link", { name: "前往学习打卡" }).click();
  await expect(page).toHaveURL(/#checkin$/);
  await page.waitForTimeout(900);
  await expect(checkin(page).getByRole("heading", { level: 2 })).toBeInViewport();
  await checkin(page).screenshot({ path: info.outputPath("checkin-1440.png") });
});

test("AC-11：导出备份文件名与内容；无记录时禁用", async ({ page }) => {
  await open(page);
  await expect(checkin(page).getByRole("button", { name: "导出备份" })).toBeDisabled();
  const records = [rec(15, "2026-11-25"), rec(16, "2026-11-24"), rec(11, "2026-11-23")];
  await seed(page, envelope(records));
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    checkin(page).getByRole("button", { name: "导出备份" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe(`compass-checkin-${today}.json`);
  const json = JSON.parse(await readFile((await download.path()) ?? "", "utf8"));
  expect(json.format).toBe("compass-checkin");
  expect(json.version).toBe(1);
  expect(typeof json.exportedAt).toBe("string");
  expect(json.records).toEqual(records);
  await expect(statusArea(page)).toHaveText("已导出 3 条打卡记录。");
});

test("AC-12：清除数据（新浏览器上下文）后导入恢复", async ({ page, browser }) => {
  await open(page);
  await seed(page, envelope([rec(15, "2026-11-25"), rec(16, "2026-11-24"), rec(11, "2026-11-23")]));
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    checkin(page).getByRole("button", { name: "导出备份" }).click(),
  ]);
  const file = (await download.path()) ?? "";

  const fresh = await browser.newContext();
  const other = await fresh.newPage();
  await open(other);
  await expect(items(other)).toHaveCount(0);
  const [chooser] = await Promise.all([
    other.waitForEvent("filechooser"),
    checkin(other).getByRole("button", { name: "导入备份" }).click(),
  ]);
  await chooser.setFiles(file);
  await expect(statusArea(other)).toHaveText("导入完成：新增 3 条，跳过重复 0 条，无效 0 条。");
  await expect(items(other).locator("time")).toHaveText(["2026-11-25", "2026-11-24", "2026-11-23"]);
  await other.reload();
  await expect(items(other)).toHaveCount(3);
  expect(hydrationErrors.get(other)).toEqual([]);
  await fresh.close();
});

test("AC-13：导入合并不覆盖现有记录", async ({ page }) => {
  await open(page);
  await seed(page, envelope([rec(15, "2026-11-25", "收获 A")]));
  await checkin(page)
    .getByTestId("checkin-import")
    .setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        envelope([
          rec(15, "2026-11-25", "收获 B"),
          rec(16, "2026-11-24", "新的"),
          rec(16, "2026-02-30", "日期非法"),
          rec(16, "2026-11-24", "重复"),
        ]),
      ),
    });
  await expect(statusArea(page)).toHaveText("导入完成：新增 1 条，跳过重复 2 条，无效 1 条。");
  await expect(items(page)).toHaveCount(2);
  await expect(items(page).filter({ hasText: "第 15 课" })).toContainText("收获 A");
  await expect(items(page).filter({ hasText: "第 16 课" })).toContainText("新的");
});

test("AC-14：无效文件整份拒绝；取消选择无提示无变化", async ({ page }) => {
  await open(page);
  const original = envelope([rec(15, "2026-11-25"), rec(16, "2026-11-24")]);
  await seed(page, original);
  const input = checkin(page).getByTestId("checkin-import");
  const files = [
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not json") },
    { name: "other.json", mimeType: "application/json", buffer: Buffer.from('{"items":[]}') },
    {
      name: "big.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        envelope([rec(15, "2026-11-20", "x".repeat(100))]).padEnd(1024 * 1024 + 10, " "),
      ),
    },
  ];
  for (const file of files) {
    await input.setInputFiles(file);
    await expect(alertArea(page)).toHaveText(IMPORT_INVALID);
    await expect(items(page)).toHaveCount(2);
    expect(await stored(page)).toBe(original);
    await page.reload();
    await page.locator("section#checkin form").waitFor();
  }
  await input.setInputFiles([]);
  await expect(alertArea(page)).toHaveText("");
  await expect(statusArea(page)).toHaveText("");
  expect(await stored(page)).toBe(original);
});
