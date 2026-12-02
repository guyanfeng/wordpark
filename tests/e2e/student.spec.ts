import { expect, test, type Page } from "@playwright/test";
import demoCatalog from "../../demo/catalog.json";
import type { CatalogUnit, CatalogWord } from "../../src/lib/catalog/types";
import type { UnitProgress, WordProgress } from "../../src/lib/progress/db";
import type { PracticeStyle } from "../../src/lib/session/active";

const demoUnit: CatalogUnit = demoCatalog.units[0];
const compactUnit: CatalogUnit = demoCatalog.units[1];
const desktop = { width: 1280, height: 800 };
const largeDesktop = { width: 1920, height: 1200 };
const mobile = { width: 390, height: 844 };
const practiceNotice = "本轮已结束，请重新开始";
const examNotice = "本次考试已结束，请重新开始";

const letters = (word: CatalogWord) => word.word.replace(/[^a-z]/gi, "");
const main = (page: Page) => page.getByRole("main");
const heading = (page: Page) => main(page).getByRole("heading", { level: 1 });
const keyboard = (page: Page) => page.getByRole("group", { name: "字母键盘" });
const balloonField = (page: Page) =>
  page.getByRole("group", { name: "字母气球靶场" });
const moleGarden = (page: Page) =>
  page.getByRole("group", { name: "地鼠花园" });
const pathCells = (page: Page) =>
  page.getByRole("group", { name: "花径石板" });
const petalKeyboard = (page: Page) =>
  page.getByRole("group", { name: "花瓣猜词键盘" });
const key = (page: Page, letter: string) =>
  keyboard(page).getByRole("button", { name: `输入字母 ${letter.toUpperCase()}` });
const rack = (page: Page) => main(page).getByRole("img", { name: /^共 \d+ 个字母/ });
const practiceReveal = (page: Page) => page.getByRole("region", { name: "单词揭晓" });
const examReveal = (page: Page) => page.getByRole("region", { name: "考试揭晓" });

async function forcePracticeStyle(page: Page, style: PracticeStyle) {
  await page.addInitScript((forcedStyle) => {
    window.sessionStorage.setItem("wordpark.practiceStyle", forcedStyle);
  }, style);
}

async function expectUnit(page: Page, unit = demoUnit, notice?: string) {
  await expect(page).toHaveURL((url) =>
    /^\/unit\/?$/.test(url.pathname) && url.searchParams.get("id") === unit.id,
  );
  await expect(heading(page)).toHaveText(unit.title);
  await expect(page.getByRole("button", { name: "开始练习" })).toBeEnabled();
  if (notice) await expect(page.getByText(notice, { exact: true })).toBeVisible();
}

async function openUnit(page: Page, unit = demoUnit) {
  await page.goto(`/unit/?id=${unit.id}`);
  await expectUnit(page, unit);
}

async function startRound(
  page: Page,
  mode: "practice" | "exam",
  unit = demoUnit,
  style: PracticeStyle = "keyboard",
) {
  await page.getByRole("button", { name: mode === "practice" ? "开始练习" : "开始考试" }).click();
  await expect(page).toHaveURL((url) =>
    url.pathname.replace(/\/$/, "") === `/${mode}` && url.searchParams.get("unit") === unit.id,
  );
  if (mode === "practice" && style === "balloon") {
    await expect(balloonField(page)).toBeVisible();
  } else if (mode === "practice" && style === "mole") {
    await expect(moleGarden(page)).toBeVisible();
  } else if (mode === "practice" && style === "path") {
    await expect(pathCells(page)).toBeVisible();
  } else if (mode === "practice" && style === "petal") {
    await expect(petalKeyboard(page)).toBeVisible();
  } else {
    await expect(keyboard(page).getByRole("button")).toHaveCount(26);
  }
}

async function currentWord(page: Page, unit = demoUnit) {
  await expect(rack(page)).toBeVisible();
  const meaning = await heading(page).innerText();
  const word = unit.words.find((item) => item.meaning === meaning);
  expect(word, `catalog word for ${meaning}`).toBeDefined();
  return word!;
}

async function expectRack(page: Page, word: CatalogWord, typed: string) {
  await expect(rack(page)).toHaveAccessibleName(`共 ${letters(word).length} 个字母，已填 ${typed.length} 个`);
  await expect(rack(page).locator(".letter-cell__value")).toHaveText([
    ...typed,
    ...Array<string>(letters(word).length - typed.length).fill(""),
  ]);
}

async function expectNoEnglish(page: Page, words: CatalogWord[]) {
  const surfaces = await page.evaluate(() => [
    document.body.innerText,
    document.title,
    ...Array.from(document.querySelectorAll<HTMLElement>("[aria-label]"))
      .filter((element) => element.getClientRects().length > 0)
      .map((element) => element.getAttribute("aria-label") ?? ""),
  ]);
  surfaces.push((await main(page).ariaSnapshot()).replace(/^\s*- \/url:.*$/gm, ""));
  for (const word of words) {
    const spelling = word.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    expect(surfaces.join("\n"), `hidden spelling: ${word.word}`).not.toMatch(
      new RegExp(`(?:^|[^a-z])${spelling}(?=$|[^a-z])`, "i"),
    );
  }
}

async function readProgressRow<Store extends "units" | "words">(page: Page, store: Store, id: string) {
  const row = await page.evaluate(({ store, id }) => new Promise((resolve, reject) => {
    const open = indexedDB.open("wordpark-progress", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const transaction = open.result.transaction(store, "readonly");
      const request = transaction.objectStore(store).get(id);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
      transaction.oncomplete = () => open.result.close();
    };
  }), { store, id });
  return row as Store extends "units" ? UnitProgress : WordProgress;
}

type WriteKind = "word" | "score";

declare global {
  interface Window {
    wordparkTestWriteAttempts: WriteKind[];
  }
}

async function rejectProgressWrites(page: Page, failures: Record<WriteKind, number>) {
  await page.evaluate((remaining) => {
    const originalPut = IDBObjectStore.prototype.put;
    const wordTransactions = new WeakSet<IDBTransaction>();
    window.wordparkTestWriteAttempts = [];

    IDBObjectStore.prototype.put = function (...args: Parameters<typeof originalPut>) {
      const request = originalPut.apply(this, args);
      const transaction = this.transaction;
      if (transaction.db.name !== "wordpark-progress") return request;

      const record = args[0] as Partial<WordProgress & UnitProgress>;
      let kind: WriteKind | undefined;
      if (this.name === "words") {
        wordTransactions.add(transaction);
        if (record.status === "practiced" || record.status === "wrong") kind = "word";
      } else if (
        this.name === "units" && !wordTransactions.has(transaction) && typeof record.bestScore === "number"
      ) {
        kind = "score";
      }

      if (kind) {
        window.wordparkTestWriteAttempts.push(kind);
        if (remaining[kind] > 0) {
          remaining[kind] -= 1;
          queueMicrotask(() => transaction.abort());
        }
      }
      return request;
    };
  }, failures);
}

async function expectWriteAttempts(page: Page, expected: WriteKind[]) {
  await expect.poll(() => page.evaluate(() => window.wordparkTestWriteAttempts)).toEqual(expected);
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => [document.documentElement, document.body, document.querySelector("main")!]
    .map((element) => ({ element: element.tagName, pixels: element.scrollWidth - element.clientWidth }))
    .filter(({ pixels }) => pixels > 1));
  expect(overflow, `horizontal overflow at ${page.viewportSize()?.width}px on ${page.url()}`).toEqual([]);
}

async function measureDesktop(page: Page, layout: string) {
  return page.locator(layout).evaluate((element) => {
    const box = element.getBoundingClientRect();
    const keys = element.querySelector<HTMLElement>(".typing-keyboard");
    const firstKey = keys?.querySelector("button");
    const keyBox = firstKey?.getBoundingClientRect();
    const keyboardBox = keys?.getBoundingClientRect();
    const mainBox = document.querySelector("main")!.getBoundingClientRect();
    const viewportCenter = document.documentElement.clientWidth / 2;
    return {
      centeredMainBy: Math.abs((mainBox.left + mainBox.right) / 2 - viewportCenter),
      centeredKeyboardBy: keyboardBox ? Math.abs((keyboardBox.left + keyboardBox.right) / 2 - viewportCenter) : null,
      font: getComputedStyle(document.querySelector("main h1")!).fontSize,
      width: box.width,
      columns: getComputedStyle(element).gridTemplateColumns,
      keyboard: keys && firstKey && keyBox && keyboardBox ? {
        width: keyboardBox.width,
        columns: getComputedStyle(keys).gridTemplateColumns,
        keyWidth: keyBox.width,
        keyHeight: keyBox.height,
        keyFont: getComputedStyle(firstKey).fontSize,
      } : null,
    };
  });
}

async function checkResponsive(page: Page, name: string, layout: string, hasKeyboard = false) {
  await page.setViewportSize(desktop);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `test-results/student-acceptance/${name}-1280x800.png`, animations: "disabled" });
  await expectNoHorizontalOverflow(page);
  if (hasKeyboard) {
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(desktop.height);
    await expect(keyboard(page)).toBeInViewport({ ratio: 1 });
    const outsideViewport = await keyboard(page).getByRole("button").evaluateAll((keys) => keys.filter((button) => {
      const box = button.getBoundingClientRect();
      return box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight;
    }).length);
    expect(outsideViewport).toBe(0);
  }
  const standard = await measureDesktop(page, layout);
  expect(standard.centeredMainBy).toBeLessThanOrEqual(1);

  await page.setViewportSize(largeDesktop);
  await page.screenshot({ path: `test-results/student-acceptance/${name}-1920x1200.png`, animations: "disabled" });
  await expectNoHorizontalOverflow(page);
  const large = await measureDesktop(page, layout);
  expect(large.centeredMainBy).toBeLessThanOrEqual(1);
  if (hasKeyboard) {
    expect(standard.centeredKeyboardBy).toBeLessThanOrEqual(1);
    expect(large.centeredKeyboardBy).toBeLessThanOrEqual(1);
  }
  expect(large).toMatchObject({ font: standard.font, width: standard.width, columns: standard.columns, keyboard: standard.keyboard });

  await page.setViewportSize(mobile);
  await expectNoHorizontalOverflow(page);
  await page.setViewportSize(desktop);
}

test("student routes load, direct round links return, and unseen spellings stay hidden", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || message.type() === "warning") errors.push(message.text());
  });

  expect((await page.goto("/"))?.status()).toBe(200);
  await expect(heading(page)).toContainText("单词公园");
  await expect(heading(page)).toContainText("小学英语拼写练习");
  await expect(page).toHaveTitle("WordPark 单词公园：小学英语拼写练习");
  const index = page.getByRole("region", { name: "Unit 索引" });
  await expect(index.getByRole("link")).toHaveCount(demoCatalog.units.length);
  await expectNoEnglish(page, demoCatalog.units.flatMap((unit) => unit.words));

  const filterGroup = page.getByRole("group", { name: "花圃筛选" });
  await filterGroup.getByRole("button", { name: new RegExp(`^已完成`) }).click();
  await expect(index.getByRole("link")).toHaveCount(0);
  await filterGroup.getByRole("button", { name: new RegExp(`^未完成`) }).click();
  await expect(index.getByRole("link")).toHaveCount(demoCatalog.units.length);
  await filterGroup.getByRole("button", { name: new RegExp(`^全部`) }).click();
  await expect(index.getByRole("link")).toHaveCount(demoCatalog.units.length);

  await index.getByRole("link", { name: new RegExp(demoUnit.title) }).click();
  await expectUnit(page);
  await expect(page).toHaveTitle(`Unit 01 · ${demoUnit.title} · WordPark`);
  await expect(page.getByRole("img", { name: "考试还没通过" })).toBeVisible();
  await expect(page.locator(".garden-foot__item")).toHaveText([
    "6还没练",
    "0练过了",
    "0还要练",
  ]);
  await expectNoEnglish(page, demoUnit.words);

  const navigation = page.getByRole("navigation", { name: "主要导航" });
  await expect(navigation.getByRole("link")).toHaveCount(2);
  await navigation.getByRole("link", { name: "词库" }).click();
  await expect(page).toHaveURL(/\/words\/?$/);
  await expect(heading(page)).toHaveText("词库");
  await expect(page).toHaveTitle("词库 · WordPark");
  const allWords = demoCatalog.units.flatMap((unit) => unit.words);
  await expect(main(page).getByRole("article")).toHaveCount(allWords.length);
  await expect(main(page).getByRole("link", { name: /^练习 / })).toHaveCount(allWords.length);
  await expectNoEnglish(page, allWords);

  for (const [path, notice] of [
    ["practice", practiceNotice], ["exam", examNotice],
    ["practice/result", practiceNotice], ["exam/result", examNotice],
  ]) {
    expect((await page.goto(`/${path}/?unit=${demoUnit.id}`))?.status(), path).toBe(200);
    await expectUnit(page, demoUnit, notice);
  }

  await expect(page.locator("nextjs-portal [data-nextjs-dialog-overlay]")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("practice saves before reveal, limits hints, plays demo audio, and supports single-word retry", async ({ page }) => {
  await forcePracticeStyle(page, "keyboard");
  const catalogResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/catalog" && response.ok());
  await openUnit(page);
  const apiOrigin = new URL((await catalogResponse).url()).origin;
  expect(apiOrigin).not.toBe(new URL(page.url()).origin);
  await startRound(page, "practice");

  const keyButtons = keyboard(page).getByRole("button");
  await expect(keyButtons.nth(0)).toHaveText("Q");
  await expect(keyButtons.nth(10)).toHaveText("A");
  await expect(keyButtons.nth(19)).toHaveText("Z");
  await expect(keyButtons.nth(25)).toHaveText("M");

  await page.getByRole("button", { name: "退出本轮" }).click();
  const dialog = page.getByRole("dialog", { name: "退出本轮？" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "继续练习" }).click();
  await expect(dialog).toBeHidden();

  const first = await currentWord(page);
  const firstLetters = letters(first);
  expect(first.meaning).toMatch(/[\u3400-\u9fff]/);
  await expect(page.getByText("第 1 / 5 词", { exact: true })).toBeVisible();
  await expectRack(page, first, "");
  await key(page, firstLetters[0].toLowerCase() === "z" ? "q" : "z").click();
  await expect(page.getByText("试错 1", { exact: true })).toBeVisible();
  await expectRack(page, first, "");
  await key(page, firstLetters[0]).click();
  await expectRack(page, first, firstLetters[0]);

  let hints = 3;
  let filled = 1;
  while (hints > 0 && filled < firstLetters.length - 1) {
    await page.getByRole("button", { name: `提示 · ${hints}` }).click();
    hints -= 1;
    filled += 1;
    await expectRack(page, first, firstLetters.slice(0, filled));
  }

  expect(first.audioKey).toMatch(/^[0-9a-f]{64}$/);
  const audioURL = `${apiOrigin}/api/audio/${first.audioKey}`;
  let blockAutomatic = true;
  await page.route(audioURL, async (route) => {
    if (blockAutomatic) {
      blockAutomatic = false;
      await route.abort("failed");
    } else {
      await route.continue();
    }
  });
  await rejectProgressWrites(page, { word: 1, score: 0 });
  await page.keyboard.type(firstLetters.slice(filled));
  const failure = page.getByRole("alert").filter({ hasText: "这个词没有保存到本机" });
  await expect(failure).toBeVisible();
  await expect(practiceReveal(page)).toBeHidden();
  expect((await readProgressRow(page, "words", first.id)).status).toBe("unseen");
  await failure.getByRole("button", { name: "重试保存" }).click();

  const reveal = practiceReveal(page);
  await expect(reveal.getByRole("heading")).toHaveText(first.word);
  expect((await readProgressRow(page, "words", first.id)).status).toBe("wrong");
  await expect(reveal.getByText(first.meaning, { exact: true })).toBeVisible();
  expect(first.phonetic).toBeTruthy();
  expect(first.examples).toHaveLength(3);
  await expect(reveal.getByText(first.phonetic!, { exact: true })).toBeVisible();
  for (const sentence of first.examples) {
    await expect(reveal.getByText(sentence, { exact: true })).toBeVisible();
  }
  await expect(reveal.getByRole("status")).toHaveText("没有自动播放？点“播放发音”听一次。");
  await expect(reveal.getByRole("button", { name: "下一个词" })).toBeEnabled();

  const audioResponse = page.waitForResponse((response) => response.url() === audioURL);
  await reveal.getByRole("button", { name: "播放发音" }).click();
  const media = await audioResponse;
  expect([200, 206]).toContain(media.status());
  expect(media.request().resourceType()).toBe("media");
  expect(media.headers()["content-type"]).toBe("audio/mpeg");
  await expect(reveal.getByRole("status")).toHaveCount(0);
  await expect(reveal.getByRole("button", { name: "播放发音" })).toBeVisible();
  await expect(reveal.getByRole("heading")).toHaveText(first.word);
  await expect(page.getByText("第 1 / 5 词", { exact: true })).toBeVisible();

  const seen = [first];
  for (let index = 2; index <= 5; index += 1) {
    if (index === 3) {
      await page.keyboard.press("Enter");
    } else {
      await reveal.getByRole("button", { name: "下一个词" }).click();
    }
    await expect(page.getByText(`第 ${index} / 5 词`, { exact: true })).toBeVisible();
    const word = await currentWord(page);
    seen.push(word);
    let used = 0;
    while (hints > 0) {
      await page.getByRole("button", { name: `提示 · ${hints}` }).click();
      hints -= 1;
      used += 1;
      await expectRack(page, word, letters(word).slice(0, used));
    }
    await expect(page.getByRole("button", { name: "提示 · 0" })).toBeDisabled();
    await page.keyboard.type(letters(word).slice(used));
    await expect(reveal.getByRole("heading", { level: 1 })).toHaveText(word.word);
  }
  expect(new Set(seen.map((word) => word.id)).size).toBe(5);
  await reveal.getByRole("button", { name: "查看结果" }).click();
  await expect(page).toHaveURL(/\/practice\/result\/?\?unit=unit-01$/);
  await expect(heading(page)).toHaveText("本轮完成");
  await expect(page.locator(".result-stat")).toHaveText(["5完成词目", "1试错", "3使用提示"]);
  await expect(page.locator(".result-changes li")).toHaveText([
    "4 个词从没练变成练过",
    "1 个新词这次没拼对",
  ]);
  await checkResponsive(page, "practice-result", ".result-stats");
  await page.reload();
  await expectUnit(page, demoUnit, practiceNotice);
  await expectNoEnglish(page, demoUnit.words);

  await startRound(page, "practice");
  await page.getByRole("button", { name: "退出本轮" }).click();
  await dialog.getByRole("button", { name: "退出本轮" }).click();
  await expectUnit(page);

  await page.getByRole("navigation").getByRole("link", { name: "词库" }).click();
  await page.getByRole("button", { name: /^Unit 01 / }).click();
  const articles = main(page).getByRole("article");
  await expect(articles).toHaveCount(demoUnit.words.length);
  for (const word of seen) await expect(articles.getByText(word.word, { exact: true })).toBeVisible();
  for (const sentence of first.examples) {
    await expect(articles.getByText(sentence, { exact: true })).toBeVisible();
  }
  const unseen = demoUnit.words.find((word) => !seen.includes(word))!;
  const unseenCard = articles.filter({ hasText: unseen.meaning });
  await expect(unseenCard.getByRole("link", { name: `练习 ${unseen.meaning}` })).toBeVisible();
  await expectNoEnglish(page, [unseen]);

  const wrongFilter = page.getByRole("button", { name: /^错词 1$/ });
  await wrongFilter.click();
  await expect(wrongFilter).toHaveAttribute("aria-current", "true");
  await expect(articles).toHaveCount(1);
  await articles.getByRole("link", { name: `练习 ${first.word}` }).click();
  await expect(page).toHaveURL((url) => /^\/practice\/?$/.test(url.pathname) && url.searchParams.get("word") === first.id);
  await expect(page.getByText("单词语练", { exact: true })).toBeVisible();
  await expect(heading(page)).toHaveText(first.meaning);
  await page.keyboard.type(firstLetters);
  await reveal.getByRole("button", { name: "回词库" }).click();
  await expect(page).toHaveURL((url) =>
    /^\/words\/?$/.test(url.pathname) && url.searchParams.get("unit") === demoUnit.id && url.searchParams.get("status") === "wrong",
  );
  await expect(page.getByText("这个词已更新为练过", { exact: true })).toBeVisible();
  await expect(page.getByText("这个筛选下还没有词", { exact: true })).toBeVisible();
  expect((await readProgressRow(page, "words", first.id)).status).toBe("practiced");
});

test("exam saves wrong answers immediately and retries the last word before retrying its score", async ({ page }) => {
  await openUnit(page);
  await page.getByRole("button", { name: "关闭声音" }).click();
  await startRound(page, "exam");
  await expect(page.getByRole("button", { name: "听发音" })).toBeVisible();
  const submit = page.getByRole("button", { name: "提交这个词" });
  const reveal = examReveal(page);
  const lastQuestion = demoUnit.words.length;
  const wordsAsked = new Set<string>();

  for (let index = 1; index <= lastQuestion; index += 1) {
    await expect(page.getByText(`第 ${index} / ${lastQuestion} 词`, { exact: true })).toBeVisible();
    const word = await currentWord(page);
    wordsAsked.add(word.id);
    const spelling = letters(word);
    const before = await readProgressRow(page, "words", word.id);
    const isLast = index === lastQuestion;
    const wrong = index === 1 || isLast;
    await expect(submit).toBeDisabled();
    await expectRack(page, word, "");

    if (index === 2) {
      await key(page, spelling[0]).click();
      await page.keyboard.press("z");
      await expectRack(page, word, `${spelling[0].toUpperCase()}Z`);
      await page.getByRole("button", { name: "退格" }).click();
      await expectRack(page, word, spelling[0].toUpperCase());
      await expect(submit).toBeDisabled();
      await page.keyboard.press("Enter");
      await expect(reveal).toBeHidden();
      await page.keyboard.type(spelling.slice(1));
    } else {
      const lastLetter = spelling[spelling.length - 1];
      const wrongSpelling =
        index === 1
          ? `${spelling.slice(0, -1)}${lastLetter === "z" ? "q" : "z"}`
          : "z".repeat(spelling.length);
      await page.keyboard.type(wrong ? wrongSpelling : spelling);
    }

    await expect(reveal).toBeHidden();
    if (isLast) await rejectProgressWrites(page, { word: 2, score: 1 });
    if (index === 2) {
      await page.keyboard.press("Enter");
    } else {
      await submit.click();
    }
    await expect(reveal.getByText(wrong ? "答错了" : "答对了", { exact: true })).toBeVisible();
    await expect(reveal.getByText("正确拼写", { exact: true })).toBeVisible();
    await expect(reveal.getByRole("heading", { level: 1 })).toHaveText(word.word);
    if (wrong) {
      await expect(reveal.getByText(/你写的是：/)).toBeVisible();
      await expect(
        reveal.getByText(
          index === 1 ? "只差最后一个字母" : "这次没拼对",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        page.locator(".practice-screen > [role='status']"),
      ).toContainText("答错了。你写的是");
      await expect(
        page.locator(".practice-screen > [role='status']"),
      ).toContainText("正确拼写是");
      if (index === 1) {
        await expect(
          page.locator(".practice-screen > [role='status']"),
        ).toContainText("只差最后一个字母");
      }
    } else {
      await expect(
        reveal.getByText("拼写完全正确。", { exact: true }),
      ).toBeVisible();
    }

    if (!isLast) {
      const next = reveal.getByRole("button", { name: "下一个词" });
      await expect(next).toBeEnabled();
      const saved = await readProgressRow(page, "words", word.id);
      if (wrong) expect(saved.status).toBe("wrong");
      else expect(saved).toEqual(before);
      if (index === 2) {
        await page.keyboard.press("Enter");
      } else {
        await next.click();
      }
      continue;
    }

    const wrongFailure = reveal.getByRole("alert").filter({ hasText: "这个词的状态没有保存" });
    const saveAndFinish = reveal.getByRole("button", { name: "保存并查看结果" });
    await expect(wrongFailure).toBeVisible();
    await expect(saveAndFinish).toBeEnabled();
    await expectWriteAttempts(page, ["word"]);
    expect((await readProgressRow(page, "words", word.id)).status).toBe("unseen");

    await saveAndFinish.click();
    await expectWriteAttempts(page, ["word", "word"]);
    await expect(wrongFailure).toBeVisible();
    await expect(reveal.getByRole("heading", { level: 1 })).toHaveText(word.word);
    expect((await readProgressRow(page, "words", word.id)).status).toBe("unseen");
    expect((await readProgressRow(page, "units", demoUnit.id)).bestScore).toBeNull();

    await expect(saveAndFinish).toBeEnabled();
    await saveAndFinish.click();
    const scoreFailure = reveal.getByRole("alert").filter({ hasText: "本次成绩没有保存" });
    await expect(scoreFailure).toBeVisible();
    await expect(wrongFailure).toBeHidden();
    await expect(reveal.getByRole("heading", { level: 1 })).toHaveText(word.word);
    await expectWriteAttempts(page, ["word", "word", "word", "score"]);
    expect((await readProgressRow(page, "words", word.id)).status).toBe("wrong");
    expect((await readProgressRow(page, "units", demoUnit.id)).bestScore).toBeNull();
    await scoreFailure.getByRole("button", { name: "重试保存" }).click();
  }

  expect(wordsAsked.size).toBe(lastQuestion);
  await expect(page).toHaveURL(/\/exam\/result\/?\?unit=unit-01$/);
  await expect(heading(page)).toHaveText("考试结束");
  await expect(page.getByText("4 / 6", { exact: true })).toBeVisible();
  await expect(page.getByText("66%", { exact: true })).toBeVisible();
  await expect(page.getByText("本次：未通过", { exact: true })).toBeVisible();
  await expectWriteAttempts(page, ["word", "word", "word", "score", "score"]);
  expect(await readProgressRow(page, "units", demoUnit.id)).toMatchObject({ bestScore: 66, passed: false });
  await checkResponsive(page, "exam-result", ".exam-result-main");
  await page.reload();
  await expectUnit(page, demoUnit, examNotice);
  await expect(page.getByText("66%", { exact: true })).toBeVisible();
});

function fixtureWord(base: CatalogWord, word: string, meaning: string): CatalogWord {
  return { ...base, word, meaning, phonetic: null, examples: [], audioKey: null };
}

async function expectSeparators(page: Page) {
  const separators = rack(page).locator(".word-separator");
  await expect(separators).toHaveText(["'", "", "-"]);
  for (const separator of await separators.all()) {
    await expect(separator).toBeVisible();
    await expect(separator).toHaveAttribute("aria-hidden", "true");
  }
}

test("punctuation needs no letter slots, exactly 80% passes, and later practice keeps a completed Unit", async ({ page }) => {
  await forcePracticeStyle(page, "keyboard");
  // The live demo has no punctuated words, a five-word Unit, or a sub-five-word Unit.
  const examPhrase = fixtureWord(demoUnit.words[0], "Don't Cross-Check", "不要交叉核对");
  const practicePhrase = fixtureWord(compactUnit.words[0], "It's After-School", "这是课后");
  const examUnit = { ...demoUnit, words: [examPhrase, ...demoUnit.words.slice(1, 5)] };
  const practiceUnit = { ...compactUnit, words: [practicePhrase] };
  await page.route("**/api/catalog", (route) => route.fulfill({
    json: { ...demoCatalog, units: [examUnit, practiceUnit] },
    headers: { "Access-Control-Allow-Origin": "*" },
  }));

  await openUnit(page, examUnit);
  await page.getByRole("button", { name: "关闭声音" }).click();
  await startRound(page, "exam", examUnit);
  let missed = false;
  const exam = examReveal(page);
  for (let index = 1; index <= 5; index += 1) {
    const word = await currentWord(page, examUnit);
    const isPhrase = word.id === examPhrase.id;
    const shouldMiss: boolean = !isPhrase && !missed;
    missed ||= shouldMiss;
    if (isPhrase) {
      await expectRack(page, word, "");
      await expectSeparators(page);
      await page.keyboard.type("dOn'T cRoSs-cHeCk");
      await expectRack(page, word, "DONTCROSSCHECK");
    } else {
      await page.keyboard.type(shouldMiss ? "z".repeat(letters(word).length) : letters(word));
    }
    await page.getByRole("button", { name: "提交这个词" }).click();
    await expect(exam.getByText(shouldMiss ? "答错了" : "答对了", { exact: true })).toBeVisible();
    await expect(exam.getByRole("heading", { level: 1 })).toHaveText(word.word);
    await exam.getByRole("button", { name: index === 5 ? "查看结果" : "下一个词" }).click();
  }
  await expect(page.getByText("80%", { exact: true })).toBeVisible();
  await expect(page.getByText("本次：通过", { exact: true })).toBeVisible();

  await openUnit(page, practiceUnit);
  await startRound(page, "practice", practiceUnit);
  await expect(page.getByText("第 1 / 1 词", { exact: true })).toBeVisible();
  await expectRack(page, practicePhrase, "");
  await expectSeparators(page);
  await page.keyboard.type(letters(practicePhrase));
  const practice = practiceReveal(page);
  await expect(practice.getByRole("heading")).toHaveText(practicePhrase.word);
  await practice.getByRole("button", { name: "查看结果" }).click();
  await page.getByRole("button", { name: "回 Unit" }).click();
  await expectUnit(page, practiceUnit);

  await startRound(page, "exam", practiceUnit);
  await page.keyboard.type(letters(practicePhrase));
  await page.getByRole("button", { name: "提交这个词" }).click();
  await exam.getByRole("button", { name: "查看结果" }).click();
  await expect(page.getByRole("region", { name: "Unit 花圃" }).getByText("Unit 已完成", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "回 Unit" }).click();
  await expectUnit(page, practiceUnit);

  await startRound(page, "practice", practiceUnit);
  await key(page, "z").click();
  await page.keyboard.type(letters(practicePhrase));
  await expect(practice.getByText("这个词已记作错词", { exact: true })).toBeVisible();
  expect((await readProgressRow(page, "words", practicePhrase.id)).status).toBe("wrong");
  expect(await readProgressRow(page, "units", practiceUnit.id)).toMatchObject({ completed: true, passed: true, bestScore: 100 });
  await openUnit(page, practiceUnit);
  await expect(
    page.locator(".full-stamp").getByText("全部完成", { exact: true }),
  ).toBeVisible();
});

test("desktop layouts retain their dimensions and every letter key fits at 1280 × 800", async ({ page }) => {
  await forcePracticeStyle(page, "keyboard");
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Unit 01 / })).toBeVisible();
  await checkResponsive(page, "home", ".unit-row:first-child");

  await openUnit(page);
  await checkResponsive(page, "unit", ".detail-grid");
  await startRound(page, "practice");
  await checkResponsive(page, "practice", ".practice-screen", true);

  await openUnit(page);
  await startRound(page, "exam");
  await checkResponsive(page, "exam", ".exam-screen", true);

  await page.goto("/words/");
  await expect(main(page).getByRole("link", { name: /^练习 / })).toHaveCount(
    demoCatalog.units.reduce((count, unit) => count + unit.words.length, 0),
  );
  await checkResponsive(page, "words", ".words-layout");
});

test("balloon shooter practice plays audio before answering, includes decoys, pops balloons on click and keyboard, and fits desktop/mobile", async ({ page }) => {
  await forcePracticeStyle(page, "balloon");
  const catalogResponse = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/catalog" && response.ok());
  await openUnit(page);
  const apiOrigin = new URL((await catalogResponse).url()).origin;

  const actionsSection = page.getByRole("region", { name: "Unit 统计与操作" });
  await expect(actionsSection.getByRole("button")).toHaveCount(2);
  await expect(actionsSection.getByRole("button", { name: "开始练习" })).toBeVisible();
  await expect(actionsSection.getByRole("button", { name: "开始考试" })).toBeVisible();

  await startRound(page, "practice", demoUnit, "balloon");
  const word = await currentWord(page);
  const wordLetters = letters(word);
  const balloons = balloonField(page).getByRole("button");
  await expect(balloons).toHaveCount(wordLetters.length + 2);
  await expect(balloonField(page).locator('[data-balloon-decoy="true"]')).toHaveCount(2);

  await checkResponsive(page, "practice-balloon", ".practice-screen");
  await page.setViewportSize(desktop);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(desktop.height);
  await expect(page.locator(".balloon-zone")).toBeInViewport({ ratio: 1 });
  const outsideViewport = await balloons.evaluateAll((buttons) =>
    buttons.filter((button) => {
      const box = button.getBoundingClientRect();
      return box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight;
    }).length,
  );
  expect(outsideViewport).toBe(0);

  expect(word.audioKey).toMatch(/^[0-9a-f]{64}$/);
  const audioURL = `${apiOrigin}/api/audio/${word.audioKey}`;
  const audioResponse = page.waitForResponse((response) => response.url() === audioURL);
  await page.getByRole("button", { name: "听发音" }).click();
  const media = await audioResponse;
  expect([200, 206]).toContain(media.status());
  expect(media.headers()["content-type"]).toBe("audio/mpeg");

  await balloonField(page).locator('[data-balloon-decoy="true"]').first().click();
  await expect(page.getByText("试错 1", { exact: true })).toBeVisible();
  await expectRack(page, word, "");
  await expect(balloons).toHaveCount(wordLetters.length + 2);

  await balloonField(page)
    .locator(`[data-balloon-decoy="false"][data-balloon-letter="${wordLetters[0].toUpperCase()}"]`)
    .first()
    .click();
  await expectRack(page, word, wordLetters[0]);
  await expect(balloons).toHaveCount(wordLetters.length + 1);

  await page.getByRole("button", { name: "提示 · 3" }).click();
  await expectRack(page, word, wordLetters.slice(0, 2));
  await expect(balloons).toHaveCount(wordLetters.length);

  await page.keyboard.type(wordLetters.slice(2));
  const reveal = practiceReveal(page);
  await expect(reveal.getByRole("heading")).toHaveText(word.word);
  await expect(reveal.getByText("这个词已记作错词", { exact: true })).toBeVisible();
  expect((await readProgressRow(page, "words", word.id)).status).toBe("wrong");
});

test("mole garden practice spawns 4 moles, counts wrong hits, advances on hit/hint/keyboard, and fits desktop/mobile", async ({ page }) => {
  await forcePracticeStyle(page, "mole");
  await openUnit(page);
  await startRound(page, "practice", demoUnit, "mole");

  const word = await currentWord(page);
  const wordLetters = letters(word);
  await expect(moleGarden(page).getByRole("button")).toHaveCount(4);

  await checkResponsive(page, "practice-mole", ".practice-screen");
  await page.setViewportSize(desktop);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(desktop.height);
  await expect(page.locator(".mole-zone")).toBeInViewport({ ratio: 1 });

  await moleGarden(page).locator('[data-mole-expected="false"]').first().click();
  await expect(page.getByText("试错 1", { exact: true })).toBeVisible();
  await expectRack(page, word, "");

  await moleGarden(page).locator('[data-mole-expected="true"]').click();
  await expectRack(page, word, wordLetters[0]);

  await page.getByRole("button", { name: "提示 · 3" }).click();
  await expectRack(page, word, wordLetters.slice(0, 2));

  await page.keyboard.type(wordLetters.slice(2));
  const reveal = practiceReveal(page);
  await expect(reveal.getByRole("heading")).toHaveText(word.word);
  await expect(reveal.getByText("这个词已记作错词", { exact: true })).toBeVisible();
  expect((await readProgressRow(page, "words", word.id)).status).toBe("wrong");
});

test("path grid practice connects adjacent tiles, blocks decoys, supports hint/keyboard, and fits desktop/mobile", async ({ page }) => {
  await forcePracticeStyle(page, "path");
  await openUnit(page);
  await startRound(page, "practice", demoUnit, "path");

  const word = await currentWord(page);
  const wordLetters = letters(word);
  await expect(pathCells(page).locator('[data-path-step="0"]')).toHaveClass(/path-cell--start/);

  await checkResponsive(page, "practice-path", ".practice-screen");
  await page.setViewportSize(desktop);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(desktop.height);
  await expect(page.locator(".path-zone")).toBeInViewport({ ratio: 1 });

  await pathCells(page).locator('[data-path-step="-1"]').first().click();
  await expect(page.getByText("试错 1", { exact: true })).toBeVisible();
  await expectRack(page, word, "");

  await pathCells(page).locator('[data-path-step="0"]').click();
  await expectRack(page, word, wordLetters[0]);
  await expect(pathCells(page).locator('[data-path-step="0"]')).toBeDisabled();

  await page.getByRole("button", { name: "提示 · 3" }).click();
  await expectRack(page, word, wordLetters.slice(0, 2));
  await expect(pathCells(page).locator('[data-path-step="1"]')).toBeDisabled();

  await page.keyboard.type(wordLetters.slice(2));
  const reveal = practiceReveal(page);
  await expect(reveal.getByRole("heading")).toHaveText(word.word);
  await expect(reveal.getByText("这个词已记作错词", { exact: true })).toBeVisible();
  expect((await readProgressRow(page, "words", word.id)).status).toBe("wrong");
});

test("petal guess practice reveals all matching positions out of order, drops petals on misses, and fits desktop/mobile", async ({ page }) => {
  await forcePracticeStyle(page, "petal");
  await openUnit(page);
  await startRound(page, "practice", demoUnit, "petal");

  const word = await currentWord(page);
  const wordLetters = letters(word).toUpperCase();
  await expect(petalKeyboard(page).getByRole("button")).toHaveCount(26);
  await expect(page.getByText("剩余 6 / 6 片花瓣", { exact: true })).toBeVisible();

  await checkResponsive(page, "practice-petal", ".practice-screen");
  await page.setViewportSize(desktop);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(desktop.height);
  await expect(page.locator(".petal-zone")).toBeInViewport({ ratio: 1 });

  const missLetter = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    .split("")
    .find((ch) => !wordLetters.includes(ch))!;
  await petalKeyboard(page).getByRole("button", { name: `猜字母 ${missLetter}` }).click();
  await expect(page.getByText("试错 1", { exact: true })).toBeVisible();
  await expect(page.getByText("剩余 5 / 6 片花瓣", { exact: true })).toBeVisible();
  await expect(petalKeyboard(page).getByRole("button", { name: `猜字母 ${missLetter}` })).toBeDisabled();

  const lastLetter = wordLetters[wordLetters.length - 1];
  await petalKeyboard(page).getByRole("button", { name: `猜字母 ${lastLetter}` }).click();
  const expectedAfterLast = Array.from(letters(word)).map((ch) =>
    ch.toUpperCase() === lastLetter ? ch : "",
  );
  await expect(rack(page).locator(".letter-cell__value")).toHaveText(expectedAfterLast);

  await page.getByRole("button", { name: "提示 · 3" }).click();

  const uniqueLetters = Array.from(new Set(wordLetters));
  for (const ch of uniqueLetters) {
    await page.keyboard.press(ch);
  }
  const reveal = practiceReveal(page);
  await expect(reveal.getByRole("heading")).toHaveText(word.word);
  await expect(reveal.getByText("这个词已记作错词", { exact: true })).toBeVisible();
  expect((await readProgressRow(page, "words", word.id)).status).toBe("wrong");
});
