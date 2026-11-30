import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { setTimeout } from "node:timers/promises";

if (process.env.INSIGHTS_FAIL_SAVE === "1") {
  const { writeFile, rm } = fs;
  fs.writeFile = (path, ...args) => {
    if (
      typeof path === "string" &&
      path.endsWith("/screenshot.png") &&
      args.at(-1)?.flag === "wx"
    ) {
      return Promise.reject(
        new Error("EFBIG: fixture screenshot write failed"),
      );
    }
    return writeFile(path, ...args);
  };
  fs.rm = (path, ...args) => {
    if (typeof path === "string" && /\/missing-tab-[^/]+$/.test(path)) {
      return Promise.reject(
        new Error("EACCES: fixture screenshot cleanup failed"),
      );
    }
    return rm(path, ...args);
  };
  syncBuiltinESMExports();
}

const launch = chromium.launch.bind(chromium);
chromium.launch = async (options) => {
  const browser = await launch(options);
  if (process.env.INSIGHTS_SCREENSHOT_TMPDIR !== undefined) {
    process.env.TMPDIR = process.env.INSIGHTS_SCREENSHOT_TMPDIR;
  }
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (contextOptions) => {
    const context = await newContext(contextOptions);
    const newPage = context.newPage.bind(context);
    context.newPage = async () => {
      const page = await newPage();
      await page.route("**/capture-request", (route) => route.abort());
      const events = ["pageerror", "console", "requestfailed"];
      const baseline = events.map((event) => page.listenerCount(event));
      const goto = page.goto.bind(page);
      page.goto = (...args) => {
        for (const [index, event] of events.entries()) {
          assert.equal(
            page.listenerCount(event),
            baseline[index] + 1,
            `route-scoped ${event} listener`,
          );
        }
        return goto(...args);
      };
      const locator = page.locator.bind(page);
      page.locator = (selector) => {
        const result = locator(selector);
        const first = result.first.bind(result);
        result.first = () => {
          const item = first();
          const waitFor = item.waitFor.bind(item);
          item.waitFor = async (options) => {
            if (options.timeout !== 15_000) return waitFor(options);
            const { pathname } = new URL(page.url());
            if (pathname === "/closed") {
              const waiting = waitFor(options);
              await Promise.all([waiting, page.close()]);
              return;
            }
            if (pathname === "/missing" || pathname === "/fast-missing") {
              return waitFor({ timeout: 100 });
            }
            if (pathname !== "/stalled") return waitFor(options);
            if (
              contextOptions.viewport.width !== 375 ||
              contextOptions.colorScheme !== "light"
            ) {
              return waitFor({ timeout: 100 });
            }
            try {
              await waitFor({ timeout: 100 });
            } catch (error) {
              await page.evaluate(() => {
                setTimeout(() => {
                  const end = performance.now() + 12_000;
                  while (performance.now() < end) {
                    // Keep the renderer occupied beyond the diagnostic deadline.
                  }
                }, 0);
              });
              await setTimeout(150);
              throw error;
            }
          };
          return item;
        };
        return result;
      };
      const screenshot = page.screenshot.bind(page);
      page.screenshot = async (options) => {
        const { pathname } = new URL(page.url());
        if (pathname === "/missing" || pathname === "/fast-missing") {
          if (pathname === "/missing") {
            page.emit("pageerror", new Error("p".repeat(2 * 1024 * 1024)));
          }
          await page.evaluate(async () => {
            console.error("capture console error");
            queueMicrotask(() => {
              throw new Error("capture page error");
            });
            await fetch("/capture-request").catch(() => {});
          });
        }
        return screenshot(options);
      };
      return page;
    };
    return context;
  };
  return browser;
};
