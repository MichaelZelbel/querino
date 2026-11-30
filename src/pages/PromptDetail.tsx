import { useState } from "react";
import { Link, useNavigate } from "@/lib/router-compat";
import { useAuthContext } from "@/contexts/AuthContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useSavedPrompts } from "@/hooks/useSavedPrompts";
import { useClonePrompt } from "@/hooks/useClonePrompt";
import { usePinnedPrompts } from "@/hooks/usePinnedPrompts";
import { useDuplicateArtifact } from "@/hooks/useDuplicateArtifact";
import { useSuggestions } from "@/hooks/useSuggestions";
import { usePremiumCheck } from "@/components/premium/usePremiumCheck";
import { UpsellModal } from "@/components/premium/UpsellModal";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReviewSection } from "@/components/prompts/ReviewSection";

import { CommentsSection } from "@/components/comments";
import { AIInsightsPanel } from "@/components/insights";
import { SimilarArtefactsSection } from "@/components/similar/SimilarArtefactsSection";
import { useSimilarPrompts } from "@/hooks/useSimilarArtefacts";
import { DownloadMarkdownButton } from "@/components/markdown";
import { SuggestEditModal, SuggestionsTab } from "@/components/suggestions";
import { CopyToTeamModal } from "@/components/prompts/CopyToTeamModal";
import {
  Copy,
  Check,
  Bookmark,
  BookmarkCheck,
  ArrowLeft,
  Pencil,
  Lock,
  Users,
  Sparkles,
  Tag,
  Files,
  Pin,
  PinOff,
  FolderPlus,
  GitPullRequest,
  History,
  UsersRound,
  Languages,
  CopyPlus,
} from "lucide-react";
import { VersionHistoryPanel } from "@/components/versions";
import { SendToLLMButtons } from "@/components/prompts/SendToLLMButtons";
import { recordPromptCopy } from "@/lib/promptCopies";
import { RefinePromptModal } from "@/components/prompts/RefinePromptModal";

import { AddToCollectionModal } from "@/components/collections/AddToCollectionModal";
import { TranslateModal } from "@/components/shared/TranslateModal";
import { ActivitySidebar } from "@/components/activity/ActivitySidebar";
import { MenerioSyncButton } from "@/components/menerio/MenerioSyncButton";
import { useMenerioIntegration } from "@/hooks/useMenerioIntegration";
import { toast } from "sonner";
import { moderateContent } from "@/lib/moderateContent";
import { applySuggestionToArtifact } from "@/lib/applySuggestion";
import type { SuggestionWithAuthor } from "@/types/suggestion";
import type { Prompt, PromptAuthor } from "@/types/prompt";
import { useCanEditArtifact } from "@/hooks/useCanEditArtifact";
import { formatCount } from "@/components/shared/formatDate";
import { useGoBack } from "@/components/shared/useGoBack";
import { useReloadRouteData } from "@/hooks/useRouteLoaderData";
import { CreatorLinkSection } from "@/components/creatorLinks/CreatorLinkSection";
import { ItemStatsPanel } from "@/components/stats/ItemStatsPanel";
import { useRecordItemView } from "@/hooks/useItemStats";
import { recordItemUse } from "@/lib/itemUsage";
import type { PublicCreatorLink } from "@/lib/creatorLink";

export interface PromptWithAuthor extends Prompt {
  author?: PromptAuthor | null;
  creator_link?: PublicCreatorLink | null;
}

// The route loader is the one source of this record (2026-10-07). It runs on
// the server for the first request, so the HTML a crawler receives is the
// whole page, and in the browser for later visits and once more with the
// session when a private prompt was not visible to the server
// (useSignedInRetry). The page used to fetch the same row again with
// select("*") after hydration: a second request per visit that also carried
// the embedding vector.
export default function PromptDetail({ prompt }: { prompt: PromptWithAuthor }) {
  const navigate = useNavigate();
  const goBack = useGoBack("/discover");
  const { user } = useAuthContext();
  useRecordItemView("prompt", prompt.id);
  const { isPromptSaved, toggleSave } = useSavedPrompts();
  const { clonePrompt, cloning } = useClonePrompt();
  const { duplicateArtifact, duplicating } = useDuplicateArtifact();
  const { isPromptPinned, togglePin } = usePinnedPrompts();
  const { items: similarPrompts, loading: loadingSimilar } = useSimilarPrompts(
    prompt.id,
  );
  // A change this page makes to the prompt re-runs the route's loader rather
  // than selecting the row again here.
  const reloadPrompt = useReloadRouteData();
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [showRefineModal, setShowRefineModal] = useState(false);
  const [showUpsellModal, setShowUpsellModal] = useState(false);
  const [showCopyToTeamModal, setShowCopyToTeamModal] = useState(false);

  const [showCollectionModal, setShowCollectionModal] = useState(false);
  const [showSuggestModal, setShowSuggestModal] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [showTranslateModal, setShowTranslateModal] = useState(false);

  const {
    suggestions,
    loading: loadingSuggestions,
    openCount,
    createSuggestion,
    reviewSuggestion,
    requestChanges,
    updateSuggestionAfterChanges,
  } = useSuggestions("prompt", prompt.id);

  const isSaved = isPromptSaved(prompt.id);
  const isPinned = isPromptPinned(prompt.id);
  const isAuthor = prompt.author_id && user?.id === prompt.author_id;
  // The author or a premium member of the prompt's team, as row-level
  // security allows.
  const canEdit = useCanEditArtifact(prompt);

  // Menerio integration
  const { hasIntegration: hasMenerio } = useMenerioIntegration(user?.id);

  // Premium and team checks for "Copy to team" feature
  const { isPremium } = usePremiumCheck();
  const { teams, currentWorkspace } = useWorkspace();
  const isPersonalWorkspace = currentWorkspace === "personal";
  const hasTeams = teams.length > 0;
  // Show "Copy to team" only for personal prompts the user owns (no team_id)
  const isPersonalPrompt = !prompt.team_id;
  const canCopyToTeam =
    isAuthor &&
    isPremium &&
    hasTeams &&
    isPersonalWorkspace &&
    isPersonalPrompt;

  const handleCopy = async () => {
    if (!prompt) return;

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

  const handleSaveToLibrary = async () => {
    if (!prompt?.id) return;

    if (!user) {
      navigate(`/auth?redirect=/prompts/${prompt.slug}`);
      return;
    }

    // Guard: Can't save your own prompt
    if (isAuthor) {
      toast.info("That one's already yours 🙂");
      return;
    }

    setSaving(true);
    const { error } = await toggleSave(prompt.id);
    setSaving(false);

    if (error) {
      toast.error("Failed to update library");
      return;
    }

    if (isSaved) {
      toast.success("Removed from library");
    } else {
      toast.success("Saved to library!");
    }
  };

  const handleTogglePin = async () => {
    if (!prompt?.id) return;

    if (!user) {
      navigate(`/auth?redirect=/prompts/${prompt.slug}`);
      return;
    }

    setPinning(true);
    const { error } = await togglePin(prompt.id);
    setPinning(false);

    if (error) {
      toast.error("Failed to update pin");
      return;
    }

    if (isPinned) {
      toast.success("Unpinned");
    } else {
      toast.success("Pinned!");
    }
  };

  const handleApplySuggestion = async (
    suggestion: SuggestionWithAuthor,
  ): Promise<boolean> => {
    if (!prompt) return false;

    const applied = await applySuggestionToArtifact(
      "prompt",
      {
        id: prompt.id,
        author_id: prompt.author_id,
        title: prompt.title,
        description: prompt.description,
        content: prompt.content,
        tags: prompt.tags,
        isPublic: prompt.is_public,
      },
      suggestion,
      user?.id,
    );
    if (!applied) return false;

    await reloadPrompt();
    return true;
  };

  const getAuthorInitials = () => {
    if (prompt?.author?.display_name) {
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
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <div className="flex flex-1">
        <main className="min-w-0 flex-1 py-12">
          <div className="container mx-auto max-w-4xl px-4">
            {/* Back Link */}
            <button
              onClick={goBack}
              className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>

            {/* Header Section */}
            <div className="mb-8">
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <Badge variant="secondary" className="text-sm capitalize">
                  {prompt.category}
                </Badge>
                {!prompt.is_public && isAuthor && (
                  <Badge variant="outline" className="gap-1 text-sm">
                    <Lock className="h-3 w-3" />
                    Private
                  </Badge>
                )}
                {prompt.tags && prompt.tags.length > 0 && (
                  <>
                    {prompt.tags.slice(0, 5).map((tag, i) => (
                      <Link
                        key={tag}
                        className={i >= 2 ? "hidden sm:inline-flex" : undefined}
                        to={`/discover?tag=${encodeURIComponent(tag)}`}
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
                {prompt.title}
              </h1>

              <p className="text-base text-muted-foreground sm:text-lg">
                {prompt.description}
              </p>

              {/* Author & Meta Info */}
              <div className="mt-6 flex flex-wrap items-center gap-6">
                {prompt.author && (
                  <Link
                    to={`/u/${encodeURIComponent(prompt.author.display_name || "")}`}
                    disabled={!prompt.author.display_name}
                    className="flex items-center gap-3 hover:opacity-80 transition-opacity"
                  >
                    <Avatar className="h-10 w-10">
                      <AvatarImage
                        src={prompt.author.avatar_url || undefined}
                      />
                      <AvatarFallback className="bg-primary/10 text-primary">
                        {getAuthorInitials()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-medium text-foreground hover:text-primary transition-colors">
                        {prompt.author.display_name || "Anonymous"}
                      </p>
                      <p className="text-xs text-muted-foreground">Author</p>
                    </div>
                  </Link>
                )}

                {(prompt.copies_count ?? 0) > 0 && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Users className="h-4 w-4" />
                    <span>{formatCount(prompt.copies_count)} copies</span>
                  </div>
                )}
              </div>
            </div>

            {/* Summary Section */}
            {prompt.summary && (
              <div className="mb-8 rounded-xl border border-border bg-card p-6">
                <h2 className="mb-3 text-lg font-semibold text-foreground">
                  Summary
                </h2>
                <p className="text-muted-foreground">{prompt.summary}</p>
              </div>
            )}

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
                    Copy Prompt
                  </>
                )}
              </Button>

              {/* Only show Save button for prompts user doesn't own */}
              {!isAuthor && (
                <Button
                  size="lg"
                  variant={isSaved ? "secondary" : "outline"}
                  onClick={handleSaveToLibrary}
                  disabled={saving}
                  className="gap-2"
                >
                  {isSaved ? (
                    <>
                      <BookmarkCheck className="h-4 w-4" />
                      Saved ✓
                    </>
                  ) : (
                    <>
                      <Bookmark className="h-4 w-4" />
                      Save to My Library
                    </>
                  )}
                </Button>
              )}

              {user && (
                <Button
                  size="lg"
                  variant={isPinned ? "secondary" : "outline"}
                  onClick={handleTogglePin}
                  disabled={pinning}
                  className="gap-2"
                >
                  {isPinned ? (
                    <>
                      <PinOff className="h-4 w-4" />
                      Unpin
                    </>
                  ) : (
                    <>
                      <Pin className="h-4 w-4" />
                      Pin
                    </>
                  )}
                </Button>
              )}

              {canEdit && (
                <Link to={`/library/${prompt.slug}/edit`}>
                  <Button
                    data-author-edit=""
                    size="lg"
                    variant="outline"
                    className="gap-2"
                  >
                    <Pencil className="h-4 w-4" />
                    Edit Prompt
                  </Button>
                </Link>
              )}

              {isAuthor && (
                <>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() =>
                      duplicateArtifact("prompt", prompt, user!.id)
                    }
                    disabled={duplicating}
                    className="gap-2"
                  >
                    <CopyPlus className="h-4 w-4" />
                    Duplicate
                  </Button>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() => setShowVersionHistory(true)}
                    className="gap-2"
                  >
                    <History className="h-4 w-4" />
                    Version History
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
                    onClick={() => clonePrompt(prompt, user.id)}
                    disabled={cloning}
                    className="gap-2"
                  >
                    <Files className="h-4 w-4" />
                    {cloning ? "Cloning..." : "Clone Prompt"}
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
                  onClick={() =>
                    isPremium
                      ? setShowRefineModal(true)
                      : setShowUpsellModal(true)
                  }
                  className="gap-2"
                >
                  {isPremium ? (
                    <Sparkles className="h-4 w-4" />
                  ) : (
                    <Lock className="h-4 w-4" />
                  )}
                  Refine with AI
                </Button>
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

              {isAuthor && hasMenerio && prompt && (
                <MenerioSyncButton
                  artifactType="prompt"
                  artifactId={prompt.id}
                  menerioSynced={(prompt as any).menerio_synced || false}
                  menerioSyncedAt={(prompt as any).menerio_synced_at || null}
                  menerioNoteId={(prompt as any).menerio_note_id || null}
                  onSyncComplete={() => void reloadPrompt()}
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
                title={prompt.title}
                type="prompt"
                description={prompt.description}
                tags={prompt.tags}
                content={prompt.content}
                onDownloaded={() =>
                  recordItemUse("prompt", prompt.id, "download")
                }
              />
            </div>

            {/* Send to LLM - directly above content */}
            <div className="mb-6 rounded-xl border border-border bg-card p-6">
              <SendToLLMButtons
                title={prompt.title}
                content={prompt.content}
                promptId={prompt.id}
              />
            </div>

            {/* Prompt Content */}
            <div className="mb-8">
              <h2 className="mb-4 text-lg font-semibold text-foreground">
                Prompt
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
                  {prompt.content}
                </pre>
              </div>
            </div>

            <CreatorLinkSection
              itemType="prompt"
              itemId={prompt.id}
              link={prompt.creator_link}
              isAuthor={!!isAuthor}
              editPath={`/library/${prompt.slug}/edit`}
            />

            {/* Example Output Section */}
            {prompt.example_output && (
              <div className="mb-8">
                <h2 className="mb-4 text-lg font-semibold text-foreground">
                  Example Output
                </h2>
                <div className="rounded-xl border border-border bg-card p-6">
                  <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-sm text-muted-foreground leading-relaxed">
                    {prompt.example_output}
                  </pre>
                </div>
              </div>
            )}

            {/* Modals */}
            <RefinePromptModal
              isOpen={showRefineModal}
              onClose={() => setShowRefineModal(false)}
              promptContent={prompt.content}
              promptTitle={prompt.title}
              promptId={isAuthor ? prompt.id : undefined}
              isPublic={prompt.is_public}
              onPromptUpdated={() => void reloadPrompt()}
              userId={user?.id}
            />

            <UpsellModal
              open={showUpsellModal}
              onOpenChange={setShowUpsellModal}
              feature="Refine with AI"
            />

            <AddToCollectionModal
              open={showCollectionModal}
              onOpenChange={setShowCollectionModal}
              itemType="prompt"
              itemId={prompt.id}
            />

            <TranslateModal
              open={showTranslateModal}
              onOpenChange={setShowTranslateModal}
              artifactType="prompt"
              sourceLanguage={prompt.language || "en"}
              title={prompt.title}
              description={prompt.description}
              content={prompt.content}
              tags={prompt.tags || []}
              category={prompt.category}
            />

            {canCopyToTeam && (
              <CopyToTeamModal
                open={showCopyToTeamModal}
                onOpenChange={setShowCopyToTeamModal}
                prompt={prompt}
              />
            )}

            <SuggestEditModal
              open={showSuggestModal}
              onOpenChange={setShowSuggestModal}
              itemType="prompt"
              currentTitle={prompt.title}
              currentDescription={prompt.description}
              currentContent={prompt.content}
              onSubmit={createSuggestion}
            />

            {isAuthor && (
              <VersionHistoryPanel
                open={showVersionHistory}
                onOpenChange={setShowVersionHistory}
                promptId={prompt.id}
                promptSlug={prompt.slug}
                onRestoreComplete={() => void reloadPrompt()}
                currentPrompt={{
                  id: prompt.id,
                  title: prompt.title,
                  description: prompt.description,
                  content: prompt.content,
                  tags: prompt.tags,
                }}
              />
            )}

            {/* Ratings & Reviews Section */}
            <ReviewSection
              promptId={prompt.id}
              userId={user?.id}
              ratingAvg={prompt.rating_avg}
              ratingCount={prompt.rating_count}
              isPublic={prompt.is_public}
            />

            {/* Tabbed Content Section */}
            <Tabs defaultValue="comments" className="mt-8">
              <TabsList className="h-auto max-w-full flex-wrap justify-start">
                {/* Events are readable only by whoever caused them and by team
                    members, so a signed-out visitor always saw "No activity yet". */}
                {user && <TabsTrigger value="details">Activity</TabsTrigger>}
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

              {user && (
                <TabsContent value="details" className="mt-6">
                  {/* Activity Sidebar */}
                  <div className="mt-8">
                    <ActivitySidebar itemId={prompt.id} itemType="prompt" />
                  </div>
                </TabsContent>
              )}

              <TabsContent value="comments" className="mt-6">
                <CommentsSection
                  itemType="prompt"
                  itemId={prompt.id}
                  teamId={(prompt as any).team_id}
                  isPublic={prompt.is_public}
                />
              </TabsContent>

              <TabsContent value="suggestions" className="mt-6">
                <SuggestionsTab
                  suggestions={suggestions}
                  loading={loadingSuggestions}
                  itemType="prompt"
                  itemId={prompt.id}
                  originalTitle={prompt.title}
                  originalDescription={prompt.description}
                  originalContent={prompt.content}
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
                    itemType="prompt"
                    itemId={prompt.id}
                    isPublic={!!prompt.is_public}
                  />
                </TabsContent>
              )}
            </Tabs>

            <SimilarArtefactsSection
              type="prompt"
              items={similarPrompts}
              loading={loadingSimilar}
            />
          </div>
        </main>

        {/* AI Insights Panel */}
        <AIInsightsPanel
          itemType="prompt"
          itemId={prompt.id}
          isOwner={!!isAuthor}
          teamId={(prompt as any).team_id}
        />
      </div>
      <Footer />
    </div>
  );
}

/** The page's shape while its row is on the way. */
export function PromptDetailSkeleton() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="min-w-0 flex-1 py-12">
        <div className="container mx-auto max-w-4xl px-4">
          <Skeleton className="mb-4 h-8 w-48" />
          <Skeleton className="mb-8 h-12 w-3/4" />
          <Skeleton className="mb-4 h-6 w-24" />
          <Skeleton className="mb-8 h-24 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      </main>
      <Footer />
    </div>
  );
}

/** The route's not-found view; the route answers HTTP 404 with it. */
export function PromptNotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="flex-1 py-20">
        <div className="container mx-auto max-w-4xl px-4 text-center">
          <h1 className="mb-4 text-display-md font-bold text-foreground">
            Prompt Not Found
          </h1>
          <p className="mb-8 text-lg text-muted-foreground">
            The prompt you're looking for doesn't exist or is no longer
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
