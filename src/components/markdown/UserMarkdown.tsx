import ReactMarkdown, { type Components } from "react-markdown";
import { USER_LINK_REL } from "@/lib/creatorLink";

const COMPONENTS: Components = {
  // Written by the item's author, so it carries the rel of every user link.
  a: ({ node: _node, ...props }) => (
    <a {...props} rel={USER_LINK_REL} target="_blank" />
  ),
  // A picture loads the moment the page opens, so an author could have every
  // visitor's browser call a server of their own. It is shown as a link.
  img: ({ src, alt }) =>
    typeof src === "string" && /^https?:\/\//i.test(src) ? (
      <a href={src} rel={USER_LINK_REL} target="_blank">
        {alt?.trim() ? `Image: ${alt.trim()}` : "Open image"}
      </a>
    ) : (
      <>{alt}</>
    ),
};

/** Markdown on a public page that a user, or an AI reading a user's text, wrote. */
export function UserMarkdown({ children }: { children: string }) {
  return <ReactMarkdown components={COMPONENTS}>{children}</ReactMarkdown>;
}
