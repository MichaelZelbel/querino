import { assert, assertEquals } from "@std/assert";
import {
  CONSENT_KEY,
  forgetScrollPositions,
  GATE_SCRIPT,
  keepConveniencesInMemory,
  mayRemember,
  PREFERRED_LLM_KEY,
  saveConsent,
} from "@/lib/consent.ts";
import { getPreferredLLM, setPreferredLLM } from "@/lib/openLLM.ts";

// Issue #52: with "Just the essentials" a Send button still left the preferred
// assistant in localStorage, and browsing left the router's scroll positions in
// sessionStorage. Only "Accept all" may keep either beyond the page visit.

function fakeStorage(store: Map<string, string>) {
  return {
    get length() {
      return store.size;
    },
    key: (i: number) => [...store.keys()][i] ?? null,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
}

function withWindow(
  local: Map<string, string>,
  session: Map<string, string>,
  run: (pagehide: () => void) => void,
) {
  const g = globalThis as { window?: unknown; document?: unknown };
  const previous = { window: g.window, document: g.document };
  const onPagehide: (() => void)[] = [];
  g.window = {
    localStorage: fakeStorage(local),
    sessionStorage: fakeStorage(session),
    addEventListener: (type: string, listener: () => void) => {
      if (type === "pagehide") onPagehide.push(listener);
    },
  };
  g.document = { cookie: "" };
  try {
    run(() => onPagehide.forEach((listener) => listener()));
  } finally {
    g.window = previous.window;
    g.document = previous.document;
  }
}

Deno.test("only Accept all lets a convenience outlive the page visit", () => {
  assertEquals(mayRemember(null), false);
  assertEquals(mayRemember("essential"), false);
  assertEquals(mayRemember("all"), true);
});

// openLLM keeps the visit's preference in module state, so these run in order.
Deno.test(
  "Just the essentials: the preferred assistant stays in memory",
  () => {
    const local = new Map([
      [CONSENT_KEY, "essential"],
      [PREFERRED_LLM_KEY, "chatgpt"],
    ]);
    withWindow(local, new Map(), () => {
      assertEquals(getPreferredLLM(), null);
      setPreferredLLM("claude");
      assertEquals(local.get(PREFERRED_LLM_KEY), "chatgpt");
      assertEquals(getPreferredLLM(), "claude");
    });
  },
);

Deno.test("no choice yet: nothing is stored", () => {
  const local = new Map<string, string>();
  withWindow(local, new Map(), () => {
    setPreferredLLM("perplexity");
    assertEquals(local.size, 0);
  });
});

Deno.test("Accept all: the preferred assistant is remembered", () => {
  const local = new Map([[CONSENT_KEY, "all"]]);
  withWindow(local, new Map(), () => {
    setPreferredLLM("gemini");
    assertEquals(local.get(PREFERRED_LLM_KEY), "gemini");
  });
});

Deno.test("scroll positions go, other session entries stay", () => {
  const session = new Map([
    ["tsr-scroll-restoration-v1_3", "{}"],
    ["querino_draft_handoff", "x"],
  ]);
  withWindow(new Map(), session, () => {
    forgetScrollPositions();
    assertEquals([...session.keys()], ["querino_draft_handoff"]);
  });
});

Deno.test("choosing Just the essentials removes what Accept all kept", () => {
  const local = new Map([
    [CONSENT_KEY, "all"],
    [PREFERRED_LLM_KEY, "claude"],
  ]);
  const session = new Map([["tsr-scroll-restoration-v1_3", "{}"]]);
  withWindow(local, session, () => {
    saveConsent("essential");
    assertEquals([...local.entries()], [[CONSENT_KEY, "essential"]]);
    assertEquals(session.size, 0);
  });
});

// The router writes its scroll positions on pagehide; an entry stored before
// the choice governed the preference is still there for an earlier visitor.
function leavePage(consent: string | null) {
  const local = new Map([[PREFERRED_LLM_KEY, "chatgpt"]]);
  if (consent) local.set(CONSENT_KEY, consent);
  const session = new Map([["querino_draft_handoff", "x"]]);
  withWindow(local, session, (pagehide) => {
    keepConveniencesInMemory();
    session.set("tsr-scroll-restoration-v1_3", "{}");
    pagehide();
  });
  return { local: [...local.keys()], session: [...session.keys()] };
}

Deno.test(
  "leaving the page with Just the essentials leaves only the choice",
  () => {
    assertEquals(leavePage("essential"), {
      local: [CONSENT_KEY],
      session: ["querino_draft_handoff"],
    });
  },
);

Deno.test("leaving the page before any choice leaves nothing", () => {
  assertEquals(leavePage(null), {
    local: [],
    session: ["querino_draft_handoff"],
  });
});

Deno.test("leaving the page with Accept all keeps both", () => {
  assertEquals(leavePage("all"), {
    local: [PREFERRED_LLM_KEY, CONSENT_KEY],
    session: ["querino_draft_handoff", "tsr-scroll-restoration-v1_3"],
  });
});

// The gate: GATE_SCRIPT runs inline in <head> and holds the host's statistics
// at the network until "Accept all". It is run here against a small fake
// browser, so what is checked is the shipped text itself.
type Sent = { via: string; url: string; init?: unknown };

function runGate(
  consent: string | null,
  statScriptAttrs: Record<string, string>[] = [],
) {
  const sent: Sent[] = [];
  const stored = new Map<string, string>();
  if (consent) stored.set(CONSENT_KEY, consent);
  const cookies: string[] = [];

  function FakeDocument() {}
  Object.defineProperty(FakeDocument.prototype, "cookie", {
    configurable: true,
    get: () => cookies.join("; "),
    set: (v: string) => void cookies.push(v),
  });
  const doc = Object.create(FakeDocument.prototype);
  doc.querySelectorAll = () =>
    statScriptAttrs.map((attrs) => ({
      getAttribute: (n: string) => attrs[n] ?? null,
    }));

  class FakeXhr {
    open(_m: string, _u: unknown) {}
    send() {
      sent.push({
        via: "xhr",
        url: (this as { __statUrl?: string }).__statUrl ?? "",
      });
    }
  }
  const win: Record<string, unknown> = {
    fetch: (i: unknown, init?: unknown) => {
      sent.push({
        via: "fetch",
        url: i instanceof Request ? i.url : String(i),
        init,
      });
      return Promise.resolve(new Response("ok"));
    },
  };
  const nav = {
    sendBeacon: (u: unknown) => {
      sent.push({ via: "beacon", url: String(u) });
      return true;
    },
  };
  function FakeScript() {}
  Object.defineProperty(FakeScript.prototype, "src", {
    configurable: true,
    get() {
      return "";
    },
    set(v: string) {
      sent.push({ via: "script", url: String(v) });
    },
  });
  (FakeScript.prototype as { setAttribute?: unknown }).setAttribute = (
    n: string,
    v: string,
  ) => void sent.push({ via: "attr:" + n, url: String(v) });

  const local = {
    getItem: (k: string) => stored.get(k) ?? null,
  };
  new Function(
    "window",
    "document",
    "Document",
    "XMLHttpRequest",
    "navigator",
    "localStorage",
    "location",
    "HTMLScriptElement",
    GATE_SCRIPT,
  )(
    win,
    doc,
    FakeDocument,
    FakeXhr,
    nav,
    local,
    { href: "https://querino.ai/" },
    FakeScript,
  );

  return {
    sent,
    stored,
    cookies,
    doc,
    win,
    nav,
    xhr(url: string) {
      const x = new (
        FakeXhr as unknown as new () => {
          open: (m: string, u: string) => void;
          send: () => void;
        }
      )();
      x.open("POST", url);
      x.send();
    },
    fetch: (url: string) =>
      (win.fetch as (u: string) => Promise<Response>)(url),
    beacon: (url: string) => (nav.sendBeacon as (u: string) => boolean)(url),
    script: new (
      FakeScript as unknown as new () => {
        src: string;
        setAttribute: (n: string, v: string) => void;
      }
    )(),
  };
}

const STAT = "https://querino.ai/__l5e/trackevents";

async function sendAllWays(g: ReturnType<typeof runGate>, url: string) {
  g.xhr(url);
  await g.fetch(url);
  g.beacon(url);
  return g.sent.filter((s) => s.via !== "script" && !s.via.startsWith("attr:"))
    .length;
}

Deno.test(
  "gate: with no choice or Just the essentials, statistics do not go out",
  async () => {
    for (const consent of [null, "essential"]) {
      const g = runGate(consent);
      assertEquals(await sendAllWays(g, STAT), 0);
      assertEquals(await sendAllWays(g, "/__l5e/trackevents"), 0);
    }
  },
);

Deno.test("gate: the old statistics address is held back too", async () => {
  const g = runGate(null);
  assertEquals(await sendAllWays(g, "/~api/analytics"), 0);
});

Deno.test(
  "gate: after Accept all, statistics go out by every route",
  async () => {
    const g = runGate("all");
    assertEquals(await sendAllWays(g, STAT), 3);
  },
);

Deno.test(
  "gate: the screen recorder upload never goes out, whatever the choice",
  async () => {
    for (const consent of [null, "essential", "all"]) {
      const g = runGate(consent);
      assertEquals(await sendAllWays(g, "https://querino.ai/__l5e/replay"), 0);
    }
  },
);

Deno.test(
  "gate: the recorder script is never loaded, whatever the choice",
  () => {
    for (const consent of [null, "essential", "all"]) {
      const g = runGate(consent);
      g.script.src = "https://querino.ai/__l5e/rrweb-record.js";
      g.script.setAttribute("src", "/__l5e/rrweb-record.js");
      assertEquals(g.sent, []);
    }
  },
);

Deno.test(
  "gate: an address moved by data-track-url is still held back",
  async () => {
    const attrs = [{ "data-track-url": "/elsewhere/collect" }];
    assertEquals(
      await sendAllWays(runGate("essential", attrs), "/elsewhere/collect"),
      0,
    );
    assertEquals(
      await sendAllWays(runGate("all", attrs), "/elsewhere/collect"),
      3,
    );
  },
);

Deno.test("gate: every other address always goes out", async () => {
  for (const consent of [null, "essential", "all"]) {
    const g = runGate(consent);
    assertEquals(await sendAllWays(g, "https://querino.ai/api/other"), 3);
    g.script.src = "https://querino.ai/assets/app.js";
    assert(g.sent.some((s) => s.via === "script"));
  }
});

Deno.test(
  "gate: the old session-id cookie is refused, other cookies pass",
  () => {
    const g = runGate("all");
    g.doc.cookie = "session-id=abc; path=/";
    g.doc.cookie = "session-id=; Max-Age=0; path=/";
    g.doc.cookie = "theme=dark";
    assertEquals(g.cookies, ["session-id=; Max-Age=0; path=/", "theme=dark"]);
  },
);

Deno.test(
  "gate: the host's script is told denied whatever the choice, so it sends no clicks",
  () => {
    for (const consent of [null, "essential", "all"]) {
      const g = runGate(consent);
      const layer = g.win.dataLayer as unknown[][];
      assertEquals(layer[0][2], {
        analytics_storage: "denied",
        ad_storage: "denied",
        ad_user_data: "denied",
        ad_personalization: "denied",
      });
    }
  },
);

Deno.test("gate: a new choice works at once, without a reload", async () => {
  const g = runGate(null);
  assertEquals(await sendAllWays(g, STAT), 0);
  g.stored.set(CONSENT_KEY, "all");
  assertEquals(await sendAllWays(g, STAT), 3);
  g.stored.set(CONSENT_KEY, "essential");
  assertEquals(await sendAllWays(g, STAT), 3); // still the three from before
});

Deno.test(
  "gate: fetch keeps its options and understands Request objects",
  async () => {
    const g = runGate(null);
    const fetchOf = g.win.fetch as (i: unknown, init?: unknown) => unknown;
    const init = { method: "POST", body: "x" };
    await fetchOf("https://querino.ai/api/other", init);
    assertEquals(g.sent[0].init, init);
    await fetchOf(new Request("https://querino.ai/api/other"));
    assertEquals(g.sent.length, 2);
    await fetchOf(new Request(STAT, { method: "POST", body: "x" }));
    await fetchOf(new URL(STAT));
    assertEquals(g.sent.length, 2);
  },
);

Deno.test("saving a choice never tells the host's script granted", () => {
  // told "granted", it sends the clicks it saved up while the visitor had said no
  for (const choice of ["all", "essential"] as const) {
    withWindow(new Map(), new Map(), () => {
      const layer: unknown[] = [];
      (
        globalThis as unknown as { window: { dataLayer: unknown[] } }
      ).window.dataLayer = layer;
      saveConsent(choice);
      assertEquals(layer, []);
    });
  }
});
