import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Link } from "@/lib/router-compat";
import {
  artifactDetailPath,
  type ArtifactListTable,
} from "@/lib/artifactListColumns";
import type { PublicIndexEntry } from "@/lib/route-loaders";
import { useRestoreScrollBeforePaint } from "@/hooks/useRestoreScrollBeforePaint";

interface ArtifactIndexProps {
  heading: string;
  intro: string;
  /** Which kind of artifact the list shows; its detail pages are found through artifactDetailPath. */
  table: ArtifactListTable;
  entries: PublicIndexEntry[];
}

/**
 * A plain list of every public artefact of one type.
 *
 * Deliberately ordinary <a href> elements in the HTML and nothing interactive: this page
 * exists so that a reader which does not run scripts, a search engine above all, can walk
 * from the footer of any page to every public detail page. Browsing, search and filters
 * live on /discover and stay there.
 *
 * The router's Link renders exactly that <a href>, and in a browser it also keeps the
 * click inside the page visit. A plain <a> loaded a new document, so going Back could
 * only find the scroll position in sessionStorage, which "Just the essentials" leaves
 * empty (#52); within the visit the router holds it in memory.
 */
export default function ArtifactIndex({
  heading,
  intro,
  table,
  entries,
}: ArtifactIndexProps) {
  // Back from an entry paints the list where the visitor left it (#75).
  useRestoreScrollBeforePaint();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header />
      <main className="container mx-auto max-w-3xl px-4 pt-28 pb-20">
        <h1 className="mb-3 font-display text-3xl font-bold">{heading}</h1>
        <p className="mb-8 text-muted-foreground">
          {intro} To search and filter, use{" "}
          <Link to="/discover" className="text-primary hover:underline">
            Discover
          </Link>
          .
        </p>
        {entries.length === 0 ? (
          <p className="text-muted-foreground">Nothing public here yet.</p>
        ) : (
          <ul className="space-y-4">
            {entries.map((entry) => (
              <li key={entry.slug}>
                <Link
                  to={artifactDetailPath(table, { slug: entry.slug, id: "" })}
                  className="font-medium text-primary hover:underline"
                >
                  {entry.title}
                </Link>
                {entry.description ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {entry.description}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </main>
      <Footer />
    </div>
  );
}
