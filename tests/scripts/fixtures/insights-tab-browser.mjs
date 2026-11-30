import { chromium } from "@playwright/test";
import { setTimeout } from "node:timers/promises";

const launch = chromium.launch.bind(chromium);
chromium.launch = async (options) => {
  const browser = await launch(options);
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (contextOptions) => {
    const context = await newContext(contextOptions);
    const newPage = context.newPage.bind(context);
    let previousPage;
    context.newPage = async () => {
      const page = await newPage();
      await page.route("**/capture-request", (route) => route.abort());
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
            if (pathname === "/fast-missing") return waitFor({ timeout: 100 });
            if (pathname !== "/stalled") return waitFor(options);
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
        if (new URL(page.url()).pathname === "/missing") {
          previousPage.emit("requestfailed", {
            method: () => "GET",
            url: () => "http://127.0.0.1/previous-case-request",
            failure: () => ({ errorText: "previous case failure" }),
          });
          page.emit("pageerror", new Error("p".repeat(2 * 1024 * 1024)));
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
      previousPage ??= page;
      return page;
    };
    return context;
  };
  return browser;
};
