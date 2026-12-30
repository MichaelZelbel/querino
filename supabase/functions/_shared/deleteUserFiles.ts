// The files a user uploaded: the profile picture in the public `avatars`
// bucket. Deleting rows and deleting the auth user never touch storage, so
// until 2026-12-30 the picture of a deleted account stayed readable for
// everybody who had its address. Both account deletions run this first: a
// failure stops them with the account still whole.

interface StoredFile {
  name: string;
  /** null for a folder. */
  id: string | null;
}
interface Result<T> {
  data: T | null;
  error: { message: string } | null;
}
/** The part of the service client this module needs. */
export interface StorageClient {
  storage: {
    from(bucket: string): {
      list(
        path: string,
        options: { limit: number },
      ): PromiseLike<Result<StoredFile[]>>;
      remove(paths: string[]): PromiseLike<Result<unknown[]>>;
    };
  };
}

const PAGE = 100;

/** Removes everything below `<userId>/` and returns how many files that were. */
export async function deleteUserFiles(
  serviceClient: StorageClient,
  userId: string,
): Promise<number> {
  const bucket = serviceClient.storage.from("avatars");
  const empty = async (folder: string): Promise<number> => {
    let removed = 0;
    for (;;) {
      const { data, error } = await bucket.list(folder, { limit: PAGE });
      if (error) throw new Error(`avatars (list): ${error.message}`);
      const entries = data ?? [];
      if (entries.length === 0) return removed;
      const files = entries.filter((e) => e.id !== null);
      let gone = 0;
      for (const sub of entries.filter((e) => e.id === null)) {
        gone += await empty(`${folder}/${sub.name}`);
      }
      if (files.length > 0) {
        const result = await bucket.remove(
          files.map((f) => `${folder}/${f.name}`),
        );
        if (result.error) {
          throw new Error(`avatars (remove): ${result.error.message}`);
        }
        gone += result.data?.length ?? 0;
      }
      // Reading the same page for ever would hold the function until it dies.
      if (gone === 0) throw new Error("avatars (remove): nothing was removed");
      removed += gone;
    }
  };
  return await empty(userId);
}
