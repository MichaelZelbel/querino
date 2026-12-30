import {
  assertEquals,
  assertRejects,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { deleteUserFiles } from "./deleteUserFiles.ts";

/** A bucket in memory: listing shows one level, folders with id null. */
function bucket(paths: string[], refuse?: "list" | "remove" | "silent") {
  const files = new Set(paths);
  const client = {
    storage: {
      from: (_bucket: string) => ({
        list: (folder: string, { limit }: { limit: number }) => {
          if (refuse === "list") {
            return Promise.resolve({ data: null, error: { message: "down" } });
          }
          const seen = new Map<string, string | null>();
          for (const p of files) {
            if (!p.startsWith(`${folder}/`)) continue;
            const [name, ...rest] = p.slice(folder.length + 1).split("/");
            seen.set(name, rest.length > 0 ? null : p);
          }
          const data = [...seen]
            .slice(0, limit)
            .map(([name, id]) => ({ name, id }));
          return Promise.resolve({ data, error: null });
        },
        remove: (gone: string[]) => {
          if (refuse === "remove") {
            return Promise.resolve({ data: null, error: { message: "down" } });
          }
          if (refuse === "silent") {
            return Promise.resolve({ data: [], error: null });
          }
          return Promise.resolve({
            data: gone.filter((p) => files.delete(p)),
            error: null,
          });
        },
      }),
    },
  };
  return { client, files };
}

Deno.test("removes every file of the user and nobody else's", async () => {
  const many = Array.from({ length: 230 }, (_, i) => `u1/old-${i}.png`);
  const { client, files } = bucket([
    ...many,
    "u1/avatar.png",
    "u1/sub/deep/x.png",
    "u10/avatar.png",
    "u2/avatar.png",
  ]);
  assertEquals(await deleteUserFiles(client, "u1"), 232);
  assertEquals([...files], ["u10/avatar.png", "u2/avatar.png"]);
});

Deno.test("a user without a picture is no error", async () => {
  assertEquals(await deleteUserFiles(bucket([]).client, "u1"), 0);
});

Deno.test(
  "a storage that fails or removes nothing stops the deletion",
  async () => {
    for (const refuse of ["list", "remove", "silent"] as const) {
      await assertRejects(() =>
        deleteUserFiles(bucket(["u1/avatar.png"], refuse).client, "u1"),
      );
    }
  },
);
