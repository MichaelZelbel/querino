import { useState } from "react";
import { Link } from "@/lib/router-compat";
import { useAuthContext } from "@/contexts/AuthContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Copy,
  Check,
  ArrowLeft,
  Pencil,
  Tag,
  Package,
  History,
  GitFork,
  Users,
  MessageSquarePlus,
  MessageSquare,
  Pin,
  PinOff,
  FolderPlus,
  Activity as ActivityIcon,
} from "lucide-react";
import { toast } from "sonner";
import { applySuggestionToArtifact } from "@/lib/applySuggestion";
import type { SuggestionWithAuthor } from "@/types/suggestion";
import type { PromptKit, PromptKitAuthor } from "@/types/promptKit";
import {
  parsePromptKitItems,
  stripPromptEndMarkers,
} from "@/lib/promptKitParser";
import { useClonePromptKit } from "@/hooks/useClonePromptKit";
import { CopyPromptKitToTeamModal } from "@/components/promptKits/CopyPromptKitToTeamModal";
import { PromptKitVersionHistoryPanel } from "@/components/promptKits/PromptKitVersionHistoryPanel";
import { useSuggestions } from "@/hooks/useSuggestions";
import { SuggestEditModal, SuggestionsTab } from "@/components/suggestions";
import { PromptKitReviewSection } from "@/components/promptKits/PromptKitReviewSection";
import { usePinnedPromptKits } from "@/hooks/usePinnedPromptKits";
import { AddToCollectionModal } from "@/components/collections/AddToCollectionModal";
import { CommentsSection } from "@/components/comments";
import { ActivitySidebar } from "@/components/activity";
import { AIInsightsPanel } from "@/components/insights";
import { SimilarArtefactsSection } from "@/components/similar/SimilarArtefactsSection";
import { useSimilarPromptKits } from "@/hooks/useSimilarArtefacts";
import { DownloadMarkdownButton } from "@/components/markdown/DownloadMarkdownButton";
import { TranslateModal } from "@/components/shared/TranslateModal";
import { MenerioSyncButton } from "@/components/menerio/MenerioSyncButton";
import { useMenerioIntegration } from "@/hooks/useMenerioIntegration";
import { useCanEditArtifact } from "@/hooks/useCanEditArtifact";
import { Languages, CopyPlus } from "lucide-react";
import { useDuplicateArtifact } from "@/hooks/useDuplicateArtifact";
import { PromptKitArticleView } from "@/components/promptKits/PromptKitArticleView";
import { useGoBack } from "@/components/shared/useGoBack";
import { useReloadRouteData } from "@/hooks/useRouteLoaderData";
import { CreatorLinkSection } from "@/components/creatorLinks/CreatorLinkSection";
import { ItemStatsPanel } from "@/components/stats/ItemStatsPanel";
import { useRecordItemView } from "@/hooks/useItemStats";
import { recordItemUse } from "@/lib/itemUsage";
import type { PublicCreatorLink } from "@/lib/creatorLink";

export interface KitWithAuthor extends PromptKit {
  author?: PromptKitAuthor | null;
  creator_link?: PublicCreatorLink | null;
}

// The route loader is the one source of this record (2026-10-07): on the
// server for the first request, in the browser for later visits, and once more
// with the session when a private kit was not visible to the server
// (useSignedInRetry). The page no longer fetches the row a second time.
export default function PromptKitDetail({ kit }: { kit: KitWithAuthor }) {
  const goBack = useGoBack("/discover?type=kits");
  const { user } = useAuthContext();
  useRecordItemView("prompt_kit", kit.id);
  const { duplicateArtifact, duplicating } = useDuplicateArtifact();
  const { teams } = useWorkspace();
  const { cloneKit, cloning } = useClonePromptKit();
  // A change this page makes to the kit re-runs the route's loader.
  const reloadKit = useReloadRouteData();
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [copyTeamOpen, setCopyTeamOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [collectionOpen, setCollectionOpen] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [translateOpen, setTranslateOpen] = useState(false);
  const { items: similarKits, loading: loadingSimilar } = useSimilarPromptKits(
    kit.id,
  );
  const { hasIntegration: hasMenerio } = useMenerioIntegration(user?.id);

  const isAuthor = kit.author_id && user?.id === kit.author_id;
  // The author or a premium member of the kit's team, as row-level security
  // allows.
  const canEdit = useCanEditArtifact(kit);
  const hasTeams = teams && teams.length > 0;

  const { isPinned: isKitPinned, togglePin: toggleKitPin } =
    usePinnedPromptKits();
  const isPinned = isKitPinned(kit.id);

  const handleTogglePin = async () => {
    if (!user) {
      toast.error("Sign in to pin prompt kits");
      return;
    }
    if (!kit) return;
    setPinning(true);
    const { error } = await toggleKitPin(kit.id);
    setPinning(false);
    if (error) {
      toast.error("Failed to update pin");
      return;
    }
    toast.success(isPinned ? "Unpinned" : "Pinned!");
  };

  const {
    suggestions,
    loading: loadingSuggestions,
    openCount,
    createSuggestion,
    reviewSuggestion,
    requestChanges,
    updateSuggestionAfterChanges,
  } = useSuggestions("prompt_kit", kit.id);

  const handleApplySuggestion = async (
    suggestion: SuggestionWithAuthor,
  ): Promise<boolean> => {
    if (!kit) return false;

    const applied = await applySuggestionToArtifact(
      "prompt_kit",
      {
        id: kit.id,
        author_id: kit.author_id,
        title: kit.title,
        description: kit.description,
        content: kit.content,
        tags: kit.tags,
        isPublic: kit.published,
      },
      suggestion,
      user?.id,
    );
    if (!applied) return false;
    await reloadKit();
    return true;
  };

  const handleCopyAll = async () => {
    if (!kit) return;
    try {
      // The end-of-prompt markers are for the parser, not for the reader's
      // clipboard. Downloads keep them, so a re-import still parses.
      await navigator.clipboard.writeText(stripPromptEndMarkers(kit.content));
      recordItemUse("prompt_kit", kit.id, "copy");
      setCopiedAll(true);
      toast.success("Entire kit copied!");
      setTimeout(() => setCopiedAll(false), 2000);
    } catch {
      toast.error("Failed to copy");
    }
  };

  const handleCopyItem = async (body: string, index: number) => {
    try {
      await navigator.clipboard.writeText(body);
      recordItemUse("prompt_kit", kit.id, "copy");
      setCopiedIdx(index);
      toast.success(`Prompt #${index} copied!`);
      setTimeout(() => setCopiedIdx(null), 2000);
    } catch {
      toast.error("Failed to copy prompt");
    }
  };

  const getAuthorInitials = () => {
    if (kit?.author?.display_name) {
      return kit.author.display_name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2);
    }
    return "U";
  };

  const items = parsePromptKitItems(kit.content || "");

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
                  <Package className="h-3 w-3" />
                  Prompt Kit
                </Badge>
                <Badge variant="outline" className="text-sm">
                  {items.length} {items.length === 1 ? "prompt" : "prompts"}
                </Badge>
                {kit.tags?.slice(0, 5).map((tag, i) => (
                  <Badge
                    key={tag}
                    variant="outline"
                    className={`text-sm gap-1 ${i >= 2 ? "hidden sm:inline-flex" : ""}`}
                  >
                    <Tag className="h-3 w-3" />
                    {tag}
                  </Badge>
                ))}
              </div>

              <h1 className="mb-4 text-display-md font-bold text-foreground md:text-display-lg">
                {kit.title}
              </h1>
              {kit.description && (
                <p className="text-base text-muted-foreground sm:text-lg">
                  {kit.description}
                </p>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-6">
                {kit.author && (
                  <Link
                    to={`/u/${encodeURIComponent(kit.author.display_name || "")}`}
                    disabled={!kit.author.display_name}
                    className="flex items-center gap-3 hover:opacity-80 transition-opacity"
                  >
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={kit.author.avatar_url || undefined} />
                      <AvatarFallback className="bg-primary/10 text-primary">
                        {getAuthorInitials()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-medium text-foreground hover:text-primary transition-colors">
                        {kit.author.display_name || "Anonymous"}
                      </p>
                      <p className="text-xs text-muted-foreground">Author</p>
                    </div>
                  </Link>
                )}
              </div>
            </div>

            <div className="mb-8 flex flex-wrap gap-3">
              <Button
                size="lg"
                variant={copiedAll ? "success" : "default"}
                onClick={handleCopyAll}
                className="gap-2"
              >
                {copiedAll ? (
                  <>
                    <Check className="h-4 w-4" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copy entire kit
                  </>
                )}
              </Button>
              {canEdit && (
                <Link to={`/prompt-kits/${kit.slug}/edit`}>
                  <Button
                    data-author-edit=""
                    size="lg"
                    variant="outline"
                    className="gap-2"
                  >
                    <Pencil className="h-4 w-4" />
                    Edit Kit
                  </Button>
                </Link>
              )}
              {isAuthor && user && (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => duplicateArtifact("prompt_kit", kit, user.id)}
                  disabled={duplicating}
                  className="gap-2"
                >
                  <CopyPlus className="h-4 w-4" />
                  Duplicate
                </Button>
              )}
              {isAuthor && (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => setHistoryOpen(true)}
                  className="gap-2"
                >
                  <History className="h-4 w-4" />
                  History
                </Button>
              )}
              {user && !isAuthor && (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() =>
                    cloneKit(
                      {
                        id: kit.id,
                        title: kit.title,
                        description: kit.description,
                        content: kit.content,
                        category: kit.category,
                        tags: kit.tags,
                      },
                      user.id,
                    )
                  }
                  disabled={cloning}
                  className="gap-2"
                >
                  <GitFork className="h-4 w-4" />
                  {cloning ? "Cloning..." : "Clone to my library"}
                </Button>
              )}
              {user && hasTeams && (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => setCopyTeamOpen(true)}
                  className="gap-2"
                >
                  <Users className="h-4 w-4" />
                  Copy to team
                </Button>
              )}
              {user && !isAuthor && (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => setSuggestOpen(true)}
                  className="gap-2"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                  Suggest edit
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
              {user && (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => setCollectionOpen(true)}
                  className="gap-2"
                >
                  <FolderPlus className="h-4 w-4" />
                  Add to collection
                </Button>
              )}
              <DownloadMarkdownButton
                title={kit.title}
                type="prompt_kit"
                description={kit.description}
                tags={kit.tags}
                content={kit.content}
                size="lg"
                onDownloaded={() =>
                  recordItemUse("prompt_kit", kit.id, "download")
                }
              />
              {user && (
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => setTranslateOpen(true)}
                  className="gap-2"
                >
                  <Languages className="h-4 w-4" />
                  Translate
                </Button>
              )}
              {isAuthor && hasMenerio && (
                <MenerioSyncButton
                  artifactType="prompt_kit"
                  artifactId={kit.id}
                  menerioSynced={!!kit.menerio_synced}
                  menerioSyncedAt={kit.menerio_synced_at || null}
                  menerioNoteId={kit.menerio_note_id || null}
                  // Reload the kit, or the button kept saying "Sync to
                  // Menerio" after a sync (skills pass their refetch the
                  // same way).
                  onSyncComplete={() => void reloadKit()}
                />
              )}
            </div>

            <PromptKitArticleView
              content={kit.content || ""}
              onCopyItem={(body, idx) => handleCopyItem(body, idx)}
              copiedIdx={copiedIdx}
            />

            <CreatorLinkSection
              itemType="prompt_kit"
              itemId={kit.id}
              link={kit.creator_link}
              isAuthor={!!isAuthor}
              editPath={`/prompt-kits/${kit.slug}/edit`}
            />

            {/* Ratings & Reviews */}
            <PromptKitReviewSection
              kitId={kit.id}
              kitSlug={kit.slug || undefined}
              userId={user?.id}
              ratingAvg={kit.rating_avg || 0}
              ratingCount={kit.rating_count || 0}
              isPublic={kit.published}
            />

            {/* Tabbed Content Section */}
            <Tabs defaultValue="comments" className="mt-8">
              <TabsList className="h-auto max-w-full flex-wrap justify-start">
                <TabsTrigger value="comments" className="gap-2">
                  <MessageSquare className="h-4 w-4" />
                  Comments
                </TabsTrigger>
                <TabsTrigger value="suggestions" className="gap-2">
                  <MessageSquarePlus className="h-4 w-4" />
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
                {/* Events are readable only by whoever caused them and by team
                    members, so a signed-out visitor always saw "No activity yet". */}
                {user && (
                  <TabsTrigger value="activity" className="gap-2">
                    <ActivityIcon className="h-4 w-4" />
                    Activity
                  </TabsTrigger>
                )}
                {isAuthor && <TabsTrigger value="stats">Stats</TabsTrigger>}
              </TabsList>

              <TabsContent value="comments" className="mt-6">
                <CommentsSection
                  itemType="prompt_kit"
                  itemId={kit.id}
                  teamId={(kit as any).team_id}
                  isPublic={kit.published}
                />
              </TabsContent>

              <TabsContent value="suggestions" className="mt-6">
                <SuggestionsTab
                  suggestions={suggestions}
                  loading={loadingSuggestions}
                  itemType="prompt_kit"
                  itemId={kit.id}
                  originalTitle={kit.title}
                  originalDescription={kit.description || ""}
                  originalContent={kit.content}
                  isOwner={!!isAuthor}
                  onReviewSuggestion={reviewSuggestion}
                  onRequestChanges={requestChanges}
                  onUpdateSuggestion={updateSuggestionAfterChanges}
                  onApplySuggestion={handleApplySuggestion}
                />
              </TabsContent>

              {user && (
                <TabsContent value="activity" className="mt-6">
                  <ActivitySidebar itemId={kit.id} itemType="prompt_kit" />
                </TabsContent>
              )}
              {isAuthor && (
                <TabsContent value="stats" className="mt-6">
                  <ItemStatsPanel
                    itemType="prompt_kit"
                    itemId={kit.id}
                    isPublic={!!kit.published}
                    showSends={false}
                  />
                </TabsContent>
              )}
            </Tabs>

            <SimilarArtefactsSection
              type="prompt-kit"
              items={similarKits}
              loading={loadingSimilar}
            />
          </div>
        </main>

        <AIInsightsPanel
          itemType="prompt_kit"
          itemId={kit.id}
          isOwner={!!isAuthor}
        />
      </div>
      <Footer />

      <TranslateModal
        open={translateOpen}
        onOpenChange={setTranslateOpen}
        artifactType="prompt_kit"
        sourceLanguage={kit.language || "en"}
        title={kit.title}
        description={kit.description || ""}
        content={kit.content}
        tags={kit.tags || []}
        category={kit.category || undefined}
      />

      <AddToCollectionModal
        open={collectionOpen}
        onOpenChange={setCollectionOpen}
        itemType="prompt_kit"
        itemId={kit.id}
      />

      <SuggestEditModal
        open={suggestOpen}
        onOpenChange={setSuggestOpen}
        itemType="prompt_kit"
        currentTitle={kit.title}
        currentDescription={kit.description || ""}
        currentContent={kit.content}
        onSubmit={createSuggestion}
      />

      {isAuthor && (
        <PromptKitVersionHistoryPanel
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          promptKitId={kit.id}
          onRestoreComplete={() => void reloadKit()}
          currentKit={{
            id: kit.id,
            title: kit.title,
            description: kit.description,
            content: kit.content,
            tags: kit.tags,
          }}
        />
      )}

      {user && hasTeams && (
        <CopyPromptKitToTeamModal
          open={copyTeamOpen}
          onOpenChange={setCopyTeamOpen}
          promptKit={{
            id: kit.id,
            title: kit.title,
            description: kit.description,
            content: kit.content,
            category: kit.category,
            tags: kit.tags,
          }}
        />
      )}
    </div>
  );
}

/** The page's shape while its row is on the way. */
export function PromptKitDetailSkeleton() {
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
export function PromptKitNotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="flex-1 py-20">
        <div className="container mx-auto max-w-4xl px-4 text-center">
          <h1 className="mb-4 text-display-md font-bold text-foreground">
            Prompt Kit Not Found
          </h1>
          <p className="mb-8 text-lg text-muted-foreground">
            The prompt kit you're looking for doesn't exist or is no longer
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
