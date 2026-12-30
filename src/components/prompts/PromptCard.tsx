import { useState } from "react";
import { Link } from "@/lib/router-compat";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarImageProps } from "@/lib/avatar";
import { Copy, Check, Star, Pencil, Files, Pin } from "lucide-react";
import { MenerioSyncBadge } from "@/components/menerio/MenerioSyncBadge";
import { SendToLLMButtons } from "@/components/prompts/SendToLLMButtons";
import { recordPromptCopy } from "@/lib/promptCopies";
import { useClonePrompt } from "@/hooks/useClonePrompt";
import { toast } from "sonner";
import type { Prompt, PromptAuthor } from "@/types/prompt";
import { LanguageBadge } from "@/components/shared/LanguageBadge";
import { formatCount } from "@/components/shared/formatDate";
import { useCanEditArtifact } from "@/hooks/useCanEditArtifact";

interface PromptCardProps {
  prompt: Prompt & { author?: PromptAuthor | null };
  showAuthorBadge?: boolean;
  showAuthorInfo?: boolean;
  currentUserId?: string;
  editPath?: "library" | "prompts";
  userRating?: number;
  showSendToLLM?: boolean;
  isPinned?: boolean;
  showMenerioStatus?: boolean;
}

export function PromptCard({
  prompt,
  showAuthorBadge,
  showAuthorInfo = false,
  currentUserId,
  editPath = "prompts",
  userRating,
  showSendToLLM = false,
  isPinned = false,
  showMenerioStatus = false,
}: PromptCardProps) {
  const [copied, setCopied] = useState(false);
  const { clonePrompt, cloning } = useClonePrompt();
  const isAuthor = currentUserId && prompt.author_id === currentUserId;
  // Edit, not Clone, for everyone the database lets edit: the author, or a
  // premium member of the prompt's team, the rule the detail pages use since
  // 2026-09-23. The team and role lookups are cached queries shared by every
  // card, so this costs no request per card.
  const canEdit = useCanEditArtifact(currentUserId ? prompt : null);
  const editUrl = `/library/${prompt.slug}/edit`;
  const detailUrl = `/prompts/${prompt.slug}`;
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(prompt.content);
      recordPromptCopy(prompt.id);
      setCopied(true);
      toast.success("Prompt copied to clipboard!");
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      toast.error("Failed to copy prompt");
    }
  };

  const getAuthorInitials = () => {
    if (prompt.author?.display_name) {
      return prompt.author.display_name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2);
    }
    return "U";
  };

  return (
    <Card variant="prompt" className="flex h-full min-w-0 flex-col">
      <Link to={detailUrl} className="block">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                {isPinned && (
                  <Pin className="h-3.5 w-3.5 text-warning fill-warning" />
                )}
                <h3 className="min-w-0 break-words font-semibold leading-tight text-foreground hover:text-primary transition-colors">
                  {prompt.title}
                </h3>
                {showAuthorBadge && isAuthor && (
                  <Badge variant="secondary" className="text-xs">
                    Your prompt
                  </Badge>
                )}
                {!prompt.is_public && (
                  <Badge variant="outline" className="text-xs">
                    Private
                  </Badge>
                )}
                <LanguageBadge language={prompt.language} />
                {showMenerioStatus && isAuthor && (
                  <MenerioSyncBadge
                    menerioSynced={prompt.menerio_synced}
                    menerioSyncedAt={prompt.menerio_synced_at}
                  />
                )}
              </div>
              <p className="text-sm text-muted-foreground line-clamp-2">
                {prompt.summary || prompt.description}
              </p>
            </div>
          </div>
        </CardHeader>
      </Link>

      <CardContent className="flex-1 pb-3">
        <div className="relative min-w-0 rounded-lg bg-muted/50 p-3 font-mono text-xs text-muted-foreground">
          <div className="line-clamp-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {prompt.content}
          </div>
          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-muted/50 to-transparent rounded-b-lg" />
        </div>

        {prompt.tags && prompt.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {prompt.tags.slice(0, 3).map((tag) => (
              <Badge
                key={tag}
                variant="outline"
                className="text-xs font-normal"
              >
                {tag}
              </Badge>
            ))}
          </div>
        )}
      </CardContent>

      <CardFooter className="flex flex-col gap-2 border-t border-border/50 pt-4">
        {/* User's own rating (if present and not author) */}
        {userRating && !isAuthor && (
          <Link to={detailUrl} className="w-full">
            <div className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
              <span>Your rating:</span>
              {[1, 2, 3, 4, 5].map((star) => (
                <Star
                  key={star}
                  className={`h-3 w-3 ${
                    star <= userRating
                      ? "fill-warning text-warning"
                      : "text-muted-foreground/30"
                  }`}
                />
              ))}
            </div>
          </Link>
        )}

        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            {/* Author Info */}
            {showAuthorInfo &&
              prompt.author &&
              (prompt.author.display_name ? (
                <Link
                  to={`/u/${encodeURIComponent(prompt.author.display_name)}`}
                  className="flex items-center gap-2 hover:opacity-80 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Avatar className="h-5 w-5">
                    <AvatarImage
                      {...avatarImageProps(prompt.author.avatar_url, 20)}
                    />
                    <AvatarFallback className="text-[10px] bg-muted">
                      {getAuthorInitials()}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-xs truncate max-w-[140px] hover:text-primary transition-colors">
                    {prompt.author.display_name || "Anonymous"}
                  </span>
                </Link>
              ) : (
                <span className="flex items-center gap-2">
                  <Avatar className="h-5 w-5">
                    <AvatarImage
                      {...avatarImageProps(prompt.author.avatar_url, 20)}
                    />
                    <AvatarFallback className="text-[10px] bg-muted">
                      {getAuthorInitials()}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-xs truncate max-w-[140px] hover:text-primary transition-colors">
                    {prompt.author.display_name || "Anonymous"}
                  </span>
                </span>
              ))}

            {/* Rating */}
            {prompt.rating_count > 0 ? (
              <div className="flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-warning text-warning" />
                <span className="font-medium">
                  {Number(prompt.rating_avg).toFixed(1)}
                </span>
                <span className="text-muted-foreground">
                  ({prompt.rating_count})
                </span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">
                No ratings yet
              </span>
            )}

            {!showAuthorInfo && prompt.rating_count > 0 && (
              <>
                <span className="text-border">•</span>
                <span>{formatCount(prompt.copies_count)} copies</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1">
            {canEdit && (
              <Button
                asChild
                aria-label="Edit"
                size="sm"
                variant="ghost"
                className="gap-1.5 h-8 px-2"
              >
                <Link to={editUrl}>
                  <Pencil className="h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
            {currentUserId && !canEdit && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => clonePrompt(prompt, currentUserId)}
                disabled={cloning}
                className="gap-1.5 h-8 px-2"
                title="Clone to my library"
                aria-label="Clone to my library"
              >
                <Files className="h-3.5 w-3.5" />
              </Button>
            )}
            {showSendToLLM && (
              <SendToLLMButtons
                title={prompt.title}
                content={prompt.content}
                promptId={prompt.id}
                variant="compact"
              />
            )}
            <Button
              size="sm"
              variant={copied ? "success" : "default"}
              onClick={handleCopy}
              className="gap-1.5"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Copy
                </>
              )}
            </Button>
          </div>
        </div>
      </CardFooter>
    </Card>
  );
}
