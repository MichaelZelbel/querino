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
import { Copy, Check, Pencil, Files, BookOpen, Pin, Star } from "lucide-react";
import { MenerioSyncBadge } from "@/components/menerio/MenerioSyncBadge";
import { useCloneSkill } from "@/hooks/useCloneSkill";
import { toast } from "sonner";
import type { Skill, SkillAuthor } from "@/types/skill";
import { LanguageBadge } from "@/components/shared/LanguageBadge";
import { useCanEditArtifact } from "@/hooks/useCanEditArtifact";
import { recordItemUse } from "@/lib/itemUsage";

interface SkillCardProps {
  skill: Skill & { author?: SkillAuthor | null };
  showAuthorBadge?: boolean;
  showAuthorInfo?: boolean;
  currentUserId?: string;
  showEditButton?: boolean;
  isPinned?: boolean;
  showMenerioStatus?: boolean;
}

export function SkillCard({
  skill,
  showAuthorBadge,
  showAuthorInfo = false,
  currentUserId,
  showEditButton = false,
  isPinned = false,
  showMenerioStatus = false,
}: SkillCardProps) {
  const [copied, setCopied] = useState(false);
  const { cloneSkill, cloning } = useCloneSkill();
  const isAuthor = currentUserId && skill.author_id === currentUserId;
  // Edit, not Clone, for everyone the database lets edit: the author, or a
  // premium member of the skill's team, the rule the detail pages use since
  // 2026-09-23. The team and role lookups are cached queries shared by every
  // card, so this costs no request per card.
  const canEdit = useCanEditArtifact(currentUserId ? skill : null);
  const detailUrl = `/skills/${skill.slug}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(skill.content);
      recordItemUse("skill", skill.id, "copy");
      setCopied(true);
      toast.success("Skill content copied!");
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      toast.error("Failed to copy skill");
    }
  };

  const getAuthorInitials = () => {
    if (skill.author?.display_name) {
      return skill.author.display_name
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
                <BookOpen className="h-4 w-4 text-primary" />
                <h3 className="min-w-0 break-words font-semibold leading-tight text-foreground hover:text-primary transition-colors">
                  {skill.title}
                </h3>
                {showAuthorBadge && isAuthor && (
                  <Badge variant="secondary" className="text-xs">
                    Your skill
                  </Badge>
                )}
                <LanguageBadge language={skill.language} />
                {showMenerioStatus && isAuthor && (
                  <MenerioSyncBadge
                    menerioSynced={skill.menerio_synced}
                    menerioSyncedAt={skill.menerio_synced_at}
                  />
                )}
              </div>
              <p className="text-sm text-muted-foreground line-clamp-2">
                {skill.description || "No description"}
              </p>
            </div>
          </div>
        </CardHeader>
      </Link>

      <CardContent className="flex-1 pb-3">
        <div className="relative min-w-0 rounded-lg bg-muted/50 p-3 font-mono text-xs text-muted-foreground">
          <div className="line-clamp-3 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {skill.content}
          </div>
          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-muted/50 to-transparent rounded-b-lg" />
        </div>

        {skill.tags && skill.tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {skill.tags.slice(0, 3).map((tag) => (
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
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            {showAuthorInfo &&
              skill.author &&
              (skill.author.display_name ? (
                <Link
                  to={`/u/${encodeURIComponent(skill.author.display_name)}`}
                  className="flex items-center gap-2 hover:opacity-80 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Avatar className="h-5 w-5">
                    <AvatarImage
                      {...avatarImageProps(skill.author.avatar_url, 20)}
                    />
                    <AvatarFallback className="text-[10px] bg-muted">
                      {getAuthorInitials()}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-xs truncate max-w-[140px] hover:text-primary transition-colors">
                    {skill.author.display_name || "Anonymous"}
                  </span>
                </Link>
              ) : (
                <span className="flex items-center gap-2">
                  <Avatar className="h-5 w-5">
                    <AvatarImage
                      {...avatarImageProps(skill.author.avatar_url, 20)}
                    />
                    <AvatarFallback className="text-[10px] bg-muted">
                      {getAuthorInitials()}
                    </AvatarFallback>
                  </Avatar>
                  <span className="text-xs truncate max-w-[140px] hover:text-primary transition-colors">
                    {skill.author.display_name || "Anonymous"}
                  </span>
                </span>
              ))}

            {/* Rating */}
            {skill.rating_count && skill.rating_count > 0 ? (
              <div className="flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-warning text-warning" />
                <span className="font-medium">
                  {Number(skill.rating_avg || 0).toFixed(1)}
                </span>
                <span className="text-muted-foreground">
                  ({skill.rating_count})
                </span>
              </div>
            ) : (
              <span className="text-xs text-muted-foreground">
                No ratings yet
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {canEdit && showEditButton && (
              <Button
                asChild
                aria-label="Edit"
                size="sm"
                variant="ghost"
                className="gap-1.5 h-8 px-2"
              >
                <Link to={`/skills/${skill.slug}/edit`}>
                  <Pencil className="h-3.5 w-3.5" />
                </Link>
              </Button>
            )}
            {currentUserId && !canEdit && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => cloneSkill(skill, currentUserId)}
                disabled={cloning}
                className="gap-1.5 h-8 px-2"
                title="Clone to my library"
                aria-label="Clone to my library"
              >
                <Files className="h-3.5 w-3.5" />
              </Button>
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
