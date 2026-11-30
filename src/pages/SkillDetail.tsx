import { useState } from "react";
import { Link } from "@/lib/router-compat";
import { useAuthContext } from "@/contexts/AuthContext";
import { useCloneSkill } from "@/hooks/useCloneSkill";
import { useDuplicateArtifact } from "@/hooks/useDuplicateArtifact";
import { useSimilarSkills } from "@/hooks/useSimilarArtefacts";
import { useSuggestions } from "@/hooks/useSuggestions";
import { usePremiumCheck } from "@/components/premium/usePremiumCheck";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Copy,
  Check,
  ArrowLeft,
  Pencil,
  Lock,
  Tag,
  Files,
  BookOpen,
  FolderPlus,
  GitPullRequest,
  UsersRound,
  Languages,
  CopyPlus,
} from "lucide-react";
import { AddToCollectionModal } from "@/components/collections/AddToCollectionModal";
import { ActivitySidebar } from "@/components/activity/ActivitySidebar";
import { SimilarArtefactsSection } from "@/components/similar/SimilarArtefactsSection";
import { CommentsSection } from "@/components/comments";
import { AIInsightsPanel } from "@/components/insights";
import { DownloadMarkdownButton } from "@/components/markdown";
import { SuggestEditModal, SuggestionsTab } from "@/components/suggestions";
import { SkillReviewSection } from "@/components/skills/SkillReviewSection";
import { CopySkillToTeamModal } from "@/components/skills/CopySkillToTeamModal";
import { SendToLLMButtons } from "@/components/prompts/SendToLLMButtons";
import { TranslateModal } from "@/components/shared/TranslateModal";
import { MenerioSyncButton } from "@/components/menerio/MenerioSyncButton";
import { useMenerioIntegration } from "@/hooks/useMenerioIntegration";
import { toast } from "sonner";
import { applySuggestionToArtifact } from "@/lib/applySuggestion";
import type { SuggestionWithAuthor } from "@/types/suggestion";
import type { Skill, SkillAuthor } from "@/types/skill";
import { useCanEditArtifact } from "@/hooks/useCanEditArtifact";
import { useGoBack } from "@/components/shared/useGoBack";
import { useReloadRouteData } from "@/hooks/useRouteLoaderData";
import { CreatorLinkSection } from "@/components/creatorLinks/CreatorLinkSection";
import { ItemStatsPanel } from "@/components/stats/ItemStatsPanel";
import { useRecordItemView } from "@/hooks/useItemStats";
import { recordItemUse } from "@/lib/itemUsage";
import type { PublicCreatorLink } from "@/lib/creatorLink";

export interface SkillWithAuthor extends Skill {
  author?: SkillAuthor | null;
  creator_link?: PublicCreatorLink | null;
}

// The route loader is the one source of this record (2026-10-07): on the
// server for the first request, in the browser for later visits, and once more
// with the session when a private skill was not visible to the server
// (useSignedInRetry). The page no longer fetches the row a second time.
export default function SkillDetail({ skill }: { skill: SkillWithAuthor }) {
  const goBack = useGoBack("/discover?type=skills");
  const { user } = useAuthContext();
  useRecordItemView("skill", skill.id);
  const { cloneSkill, cloning } = useCloneSkill();
  const { duplicateArtifact, duplicating } = useDuplicateArtifact();
  // A change this page makes to the skill re-runs the route's loader.
  const reloadSkill = useReloadRouteData();
  const [copied, setCopied] = useState(false);
  const [showCollectionModal, setShowCollectionModal] = useState(false);
  const [showSuggestModal, setShowSuggestModal] = useState(false);
  const [showCopyToTeamModal, setShowCopyToTeamModal] = useState(false);
  const [showTranslateModal, setShowTranslateModal] = useState(false);
  const { items: similarSkills, loading: loadingSimilar } = useSimilarSkills(
    skill.id,
  );
  const {
    suggestions,
    loading: loadingSuggestions,
    openCount,
    createSuggestion,
    reviewSuggestion,
    requestChanges,
    updateSuggestionAfterChanges,
  } = useSuggestions("skill", skill.id);
  const isAuthor = skill.author_id && user?.id === skill.author_id;
  // The author or a premium member of the skill's team, as row-level
  // security allows.
  const canEdit = useCanEditArtifact(skill);

  // Menerio integration
  const { hasIntegration: hasMenerio } = useMenerioIntegration(user?.id);

  // Premium and team checks for "Copy to team" feature
  const { isPremium } = usePremiumCheck();
  const { teams, currentWorkspace } = useWorkspace();
  const isPersonalWorkspace = currentWorkspace === "personal";
  const hasTeams = teams.length > 0;
  // Show "Copy to team" only for personal skills the user owns (no team_id)
  const isPersonalSkill = !skill.team_id;
  const canCopyToTeam =
    isAuthor && isPremium && hasTeams && isPersonalWorkspace && isPersonalSkill;

  const handleCopy = async () => {
    if (!skill) return;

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

  const handleApplySuggestion = async (
    suggestion: SuggestionWithAuthor,
  ): Promise<boolean> => {
    if (!skill) return false;

    const applied = await applySuggestionToArtifact(
      "skill",
      {
        id: skill.id,
        author_id: skill.author_id,
        title: skill.title,
        description: skill.description,
        content: skill.content,
        tags: skill.tags,
        isPublic: skill.published,
      },
      suggestion,
      user?.id,
    );
    if (!applied) return false;

    await reloadSkill();
    return true;
  };

  const getAuthorInitials = () => {
    if (skill?.author?.display_name) {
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
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <div className="flex flex-1">
        <main className="min-w-0 flex-1 py-12">
          <div className="container mx-auto max-w-4xl px-4">
            <button
              onClick={goBack}
              className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>

            <div className="mb-8">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <Badge variant="secondary" className="text-sm gap-1">
                  <BookOpen className="h-3 w-3" />
                  Skill
                </Badge>
                {skill.tags && skill.tags.length > 0 && (
                  <>
                    {skill.tags.slice(0, 5).map((tag, i) => (
                      <Link
                        key={tag}
                        className={i >= 2 ? "hidden sm:inline-flex" : undefined}
                        to={`/discover?type=skills&tag=${encodeURIComponent(tag)}`}
                      >
                        <Badge
                          variant="outline"
                          className="text-sm gap-1 cursor-pointer hover:bg-accent transition-colors"
                        >
                          <Tag className="h-3 w-3" />
                          {tag}
                        </Badge>
                      </Link>
                    ))}
                  </>
                )}
              </div>

              <h1 className="mb-4 text-display-md font-bold text-foreground md:text-display-lg">
                {skill.title}
              </h1>

              {skill.description && (
                <p className="text-base text-muted-foreground sm:text-lg">
                  {skill.description}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-6">
                {skill.author && (
                  <Link
                    to={`/u/${encodeURIComponent(skill.author.display_name || "")}`}
                    disabled={!skill.author.display_name}
                    className="flex items-center gap-3 hover:opacity-80 transition-opacity"
                  >
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={skill.author.avatar_url || undefined} />
                      <AvatarFallback className="bg-primary/10 text-primary">
                        {getAuthorInitials()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-medium text-foreground hover:text-primary transition-colors">
                        {skill.author.display_name || "Anonymous"}
                      </p>
                      <p className="text-xs text-muted-foreground">Author</p>
                    </div>
                  </Link>
                )}
              </div>
            </div>

            {/* Action Bar - above content */}
            <div className="mb-6 flex flex-wrap gap-3">
              <Button
                size="lg"
                variant={copied ? "success" : "default"}
                onClick={handleCopy}
                className="gap-2"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copy Skill
                  </>
                )}
              </Button>

              <SendToLLMButtons
                title={skill.title}
                content={skill.content}
                item={{ type: "skill", id: skill.id }}
              />

              {canEdit && (
                <Link to={`/skills/${skill.slug}/edit`}>
                  <Button
                    data-author-edit=""
                    size="lg"
                    variant="outline"
                    className="gap-2"
                  >
                    <Pencil className="h-4 w-4" />
                    Edit Skill
                  </Button>
                </Link>
              )}

              {isAuthor && (
                <>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() => duplicateArtifact("skill", skill, user!.id)}
                    disabled={duplicating}
                    className="gap-2"
                  >
                    <CopyPlus className="h-4 w-4" />
                    Duplicate
                  </Button>
                  {canCopyToTeam && (
                    <Button
                      size="lg"
                      variant="outline"
                      onClick={() => setShowCopyToTeamModal(true)}
                      className="gap-2"
                    >
                      <UsersRound className="h-4 w-4" />
                      Copy to team…
                    </Button>
                  )}
                </>
              )}

              {user && !isAuthor && (
                <>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() => cloneSkill(skill, user.id)}
                    disabled={cloning}
                    className="gap-2"
                  >
                    <Files className="h-4 w-4" />
                    {cloning ? "Cloning..." : "Clone Skill"}
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() => setShowSuggestModal(true)}
                    className="gap-2"
                  >
                    <GitPullRequest className="h-4 w-4" />
                    Suggest Edit
                  </Button>
                </>
              )}

              {user && (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => setShowTranslateModal(true)}
                  className="gap-2"
                >
                  <Languages className="h-4 w-4" />
                  Translate
                </Button>
              )}

              {isAuthor && hasMenerio && skill && (
                <MenerioSyncButton
                  artifactType="skill"
                  artifactId={skill.id}
                  menerioSynced={(skill as any).menerio_synced || false}
                  menerioSyncedAt={(skill as any).menerio_synced_at || null}
                  menerioNoteId={(skill as any).menerio_note_id || null}
                  onSyncComplete={() => void reloadSkill()}
                />
              )}

              {user && (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => setShowCollectionModal(true)}
                  className="gap-2"
                >
                  <FolderPlus className="h-4 w-4" />
                  Add to Collection
                </Button>
              )}

              <DownloadMarkdownButton
                title={skill.title}
                type="skill"
                description={skill.description}
                tags={skill.tags}
                content={skill.content}
                onDownloaded={() =>
                  recordItemUse("skill", skill.id, "download")
                }
              />
            </div>

            {/* Skill Content */}
            <div className="mb-8">
              <h2 className="mb-4 text-lg font-semibold text-foreground">
                Skill Content
              </h2>
              <div className="relative rounded-xl border border-border bg-muted/30 p-6">
                <button
                  onClick={handleCopy}
                  className="absolute top-3 right-3 p-1.5 rounded-md bg-background/80 border border-border text-muted-foreground hover:text-foreground transition-colors"
                  title="Copy to clipboard"
                >
                  {copied ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
                <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-sm text-foreground leading-relaxed">
                  {skill.content}
                </pre>
              </div>
            </div>

            <CreatorLinkSection
              itemType="skill"
              itemId={skill.id}
              link={skill.creator_link}
              isAuthor={!!isAuthor}
              editPath={`/skills/${skill.slug}/edit`}
            />

            {/* Modals */}
            <AddToCollectionModal
              open={showCollectionModal}
              onOpenChange={setShowCollectionModal}
              itemType="skill"
              itemId={skill.id}
            />

            <SuggestEditModal
              open={showSuggestModal}
              onOpenChange={setShowSuggestModal}
              itemType="skill"
              currentTitle={skill.title}
              currentDescription={skill.description || ""}
              currentContent={skill.content}
              onSubmit={createSuggestion}
            />

            {canCopyToTeam && (
              <CopySkillToTeamModal
                open={showCopyToTeamModal}
                onOpenChange={setShowCopyToTeamModal}
                skill={skill}
              />
            )}

            <TranslateModal
              open={showTranslateModal}
              onOpenChange={setShowTranslateModal}
              artifactType="skill"
              sourceLanguage={skill.language || "en"}
              title={skill.title}
              description={skill.description || ""}
              content={skill.content}
              tags={skill.tags || []}
              category={skill.category || undefined}
            />

            {/* Ratings & Reviews Section */}
            <SkillReviewSection
              skillId={skill.id}
              skillSlug={skill.slug || undefined}
              userId={user?.id}
              ratingAvg={skill.rating_avg || 0}
              ratingCount={skill.rating_count || 0}
              isPublic={skill.published}
            />

            {/* Tabbed Content Section */}
            <Tabs defaultValue="comments" className="mt-8">
              <TabsList className="h-auto max-w-full flex-wrap justify-start">
                <TabsTrigger value="details">Activity</TabsTrigger>
                <TabsTrigger value="comments">Comments</TabsTrigger>
                <TabsTrigger value="suggestions" className="gap-2">
                  Suggestions
                  {openCount > 0 && (
                    <Badge
                      variant="secondary"
                      className="ml-1 h-5 px-1.5 text-xs"
                    >
                      {openCount}
                    </Badge>
                  )}
                </TabsTrigger>
                {isAuthor && <TabsTrigger value="stats">Stats</TabsTrigger>}
              </TabsList>

              <TabsContent value="details" className="mt-6">
                {/* Events are readable only by whoever caused them and by team
                    members, so a signed-out visitor always saw "No activity yet". */}
                {user && (
                  <div className="mt-8">
                    <ActivitySidebar itemId={skill.id} itemType="skill" />
                  </div>
                )}
              </TabsContent>

              <TabsContent value="comments" className="mt-6">
                <CommentsSection
                  itemType="skill"
                  itemId={skill.id}
                  teamId={(skill as any).team_id}
                  isPublic={skill.published}
                />
              </TabsContent>

              <TabsContent value="suggestions" className="mt-6">
                <SuggestionsTab
                  suggestions={suggestions}
                  loading={loadingSuggestions}
                  itemType="skill"
                  itemId={skill.id}
                  originalTitle={skill.title}
                  originalDescription={skill.description || ""}
                  originalContent={skill.content}
                  isOwner={!!isAuthor}
                  onReviewSuggestion={reviewSuggestion}
                  onRequestChanges={requestChanges}
                  onUpdateSuggestion={updateSuggestionAfterChanges}
                  onApplySuggestion={handleApplySuggestion}
                />
              </TabsContent>
              {isAuthor && (
                <TabsContent value="stats" className="mt-6">
                  <ItemStatsPanel
                    itemType="skill"
                    itemId={skill.id}
                    isPublic={!!skill.published}
                  />
                </TabsContent>
              )}
            </Tabs>

            <SimilarArtefactsSection
              type="skill"
              items={similarSkills}
              loading={loadingSimilar}
            />
          </div>
        </main>

        {/* AI Insights Panel */}
        <AIInsightsPanel
          itemType="skill"
          itemId={skill.id}
          isOwner={!!isAuthor}
          teamId={(skill as any).team_id}
        />
      </div>
      <Footer />
    </div>
  );
}

/** The page's shape while its row is on the way. */
export function SkillDetailSkeleton() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="min-w-0 flex-1 py-12">
        <div className="container mx-auto max-w-4xl px-4">
          <Skeleton className="mb-4 h-8 w-48" />
          <Skeleton className="mb-8 h-12 w-3/4" />
          <Skeleton className="h-48 w-full" />
        </div>
      </main>
      <Footer />
    </div>
  );
}

/** The route's not-found view; the route answers HTTP 404 with it. */
export function SkillNotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="flex-1 py-20">
        <div className="container mx-auto max-w-4xl px-4 text-center">
          <h1 className="mb-4 text-display-md font-bold text-foreground">
            Skill Not Found
          </h1>
          <p className="mb-8 text-lg text-muted-foreground">
            The skill you're looking for doesn't exist or is no longer
            available.
          </p>
          <Link to="/discover">
            <Button className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Back to Discover
            </Button>
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
