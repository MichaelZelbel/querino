import { useState } from "react";
import { Link } from "@/lib/router-compat";
import { useAuthContext } from "@/contexts/AuthContext";
import { useCloneWorkflow } from "@/hooks/useCloneWorkflow";
import { useDuplicateArtifact } from "@/hooks/useDuplicateArtifact";
import { useSimilarWorkflows } from "@/hooks/useSimilarArtefacts";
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Copy,
  Check,
  ArrowLeft,
  Pencil,
  Tag,
  Files,
  Workflow as WorkflowIcon,
  ChevronDown,
  FolderPlus,
  GitPullRequest,
  FileText,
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
import { WorkflowReviewSection } from "@/components/workflows/WorkflowReviewSection";
import { CopyWorkflowToTeamModal } from "@/components/workflows/CopyWorkflowToTeamModal";
import { TranslateModal } from "@/components/shared/TranslateModal";
import { MenerioSyncButton } from "@/components/menerio/MenerioSyncButton";
import { SendToLLMButtons } from "@/components/prompts/SendToLLMButtons";
import { useMenerioIntegration } from "@/hooks/useMenerioIntegration";
import { toast } from "sonner";
import { applySuggestionToArtifact } from "@/lib/applySuggestion";
import type { SuggestionWithAuthor } from "@/types/suggestion";
import type { Workflow, WorkflowAuthor } from "@/types/workflow";
import { useCanEditArtifact } from "@/hooks/useCanEditArtifact";
import { useGoBack } from "@/components/shared/useGoBack";
import { useReloadRouteData } from "@/hooks/useRouteLoaderData";
import { CreatorLinkSection } from "@/components/creatorLinks/CreatorLinkSection";
import { ItemStatsPanel } from "@/components/stats/ItemStatsPanel";
import { useRecordItemView } from "@/hooks/useItemStats";
import { recordItemUse } from "@/lib/itemUsage";
import type { PublicCreatorLink } from "@/lib/creatorLink";
import { workflowText } from "@/components/workflows/workflowText";

export interface WorkflowWithAuthor extends Workflow {
  author?: WorkflowAuthor | null;
  creator_link?: PublicCreatorLink | null;
}

// The route loader is the one source of this record (2026-10-07): on the
// server for the first request, in the browser for later visits, and once more
// with the session when a private workflow was not visible to the server
// (useSignedInRetry). The page no longer fetches the row a second time.
export default function WorkflowDetail({
  workflow,
}: {
  workflow: WorkflowWithAuthor;
}) {
  const goBack = useGoBack("/discover?type=workflows");
  const { user } = useAuthContext();
  useRecordItemView("workflow", workflow.id);
  const { cloneWorkflow, cloning } = useCloneWorkflow();
  const { duplicateArtifact, duplicating } = useDuplicateArtifact();
  // A change this page makes to the workflow re-runs the route's loader.
  const reloadWorkflow = useReloadRouteData();
  const [copied, setCopied] = useState(false);
  const [isContentOpen, setIsContentOpen] = useState(true);
  const [showCollectionModal, setShowCollectionModal] = useState(false);
  const [showSuggestModal, setShowSuggestModal] = useState(false);
  const [showCopyToTeamModal, setShowCopyToTeamModal] = useState(false);
  const [showTranslateModal, setShowTranslateModal] = useState(false);
  const { items: similarWorkflows, loading: loadingSimilar } =
    useSimilarWorkflows(workflow.id);
  const {
    suggestions,
    loading: loadingSuggestions,
    openCount,
    createSuggestion,
    reviewSuggestion,
    requestChanges,
    updateSuggestionAfterChanges,
  } = useSuggestions("workflow", workflow.id);
  const isAuthor = workflow.author_id && user?.id === workflow.author_id;
  // The author or a premium member of the workflow's team, as row-level
  // security allows.
  const canEdit = useCanEditArtifact(workflow);

  // Menerio integration
  const { hasIntegration: hasMenerio } = useMenerioIntegration(user?.id);

  // Premium and team checks for "Copy to team" feature
  const { isPremium } = usePremiumCheck();
  const { teams, currentWorkspace } = useWorkspace();
  const isPersonalWorkspace = currentWorkspace === "personal";
  const hasTeams = teams.length > 0;
  // Show "Copy to team" only for personal workflows the user owns (no team_id)
  const isPersonalWorkflow = !workflow.team_id;
  const canCopyToTeam =
    isAuthor &&
    isPremium &&
    hasTeams &&
    isPersonalWorkspace &&
    isPersonalWorkflow;

  // Get workflow content - use new content field, or fall back to json for legacy
  const getWorkflowContent = (): string => {
    if (!workflow) return "";
    return workflowText(workflow.content, workflow.json);
  };

  const workflowContent = getWorkflowContent();

  const handleCopy = async () => {
    if (!workflow) return;

    try {
      await navigator.clipboard.writeText(workflowContent);
      recordItemUse("workflow", workflow.id, "copy");
      setCopied(true);
      toast.success("Workflow content copied!");
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      toast.error("Failed to copy workflow");
    }
  };

  const handleApplySuggestion = async (
    suggestion: SuggestionWithAuthor,
  ): Promise<boolean> => {
    if (!workflow) return false;

    const applied = await applySuggestionToArtifact(
      "workflow",
      {
        id: workflow.id,
        author_id: workflow.author_id,
        title: workflow.title,
        description: workflow.description,
        content: workflow.content ?? "",
        tags: workflow.tags,
        isPublic: workflow.published,
      },
      suggestion,
      user?.id,
    );
    if (!applied) return false;

    await reloadWorkflow();
    return true;
  };

  const getAuthorInitials = () => {
    if (workflow?.author?.display_name) {
      return workflow.author.display_name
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
                  <WorkflowIcon className="h-3 w-3" />
                  Workflow
                </Badge>
                {workflow.tags && workflow.tags.length > 0 && (
                  <>
                    {workflow.tags.slice(0, 5).map((tag, i) => (
                      <Link
                        key={tag}
                        className={i >= 2 ? "hidden sm:inline-flex" : undefined}
                        to={`/discover?type=workflows&tag=${encodeURIComponent(tag)}`}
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
                {workflow.title}
              </h1>

              {workflow.description && (
                <p className="text-base text-muted-foreground sm:text-lg">
                  {workflow.description}
                </p>
              )}

              {/* Filename display */}
              {workflow.filename && (
                <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
                  <FileText className="h-4 w-4" />
                  <code className="font-mono bg-muted px-2 py-0.5 rounded break-all">
                    {workflow.filename}
                  </code>
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-6">
                {workflow.author && (
                  <Link
                    to={`/u/${encodeURIComponent(workflow.author.display_name || "")}`}
                    disabled={!workflow.author.display_name}
                    className="flex items-center gap-3 hover:opacity-80 transition-opacity"
                  >
                    <Avatar className="h-10 w-10">
                      <AvatarImage
                        src={workflow.author.avatar_url || undefined}
                      />
                      <AvatarFallback className="bg-primary/10 text-primary">
                        {getAuthorInitials()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-medium text-foreground hover:text-primary transition-colors">
                        {workflow.author.display_name || "Anonymous"}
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
                    Copy Workflow
                  </>
                )}
              </Button>

              <SendToLLMButtons
                title={workflow.title}
                content={getWorkflowContent()}
                item={{ type: "workflow", id: workflow.id }}
              />

              {canEdit && (
                <Link to={`/workflows/${workflow.slug}/edit`}>
                  <Button
                    data-author-edit=""
                    size="lg"
                    variant="outline"
                    className="gap-2"
                  >
                    <Pencil className="h-4 w-4" />
                    Edit Workflow
                  </Button>
                </Link>
              )}

              {isAuthor && (
                <>
                  <Button
                    size="lg"
                    variant="outline"
                    onClick={() =>
                      duplicateArtifact("workflow", workflow, user!.id)
                    }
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
                    onClick={() => cloneWorkflow(workflow, user.id)}
                    disabled={cloning}
                    className="gap-2"
                  >
                    <Files className="h-4 w-4" />
                    {cloning ? "Cloning..." : "Clone Workflow"}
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

              {isAuthor && hasMenerio && workflow && (
                <MenerioSyncButton
                  artifactType="workflow"
                  artifactId={workflow.id}
                  menerioSynced={(workflow as any).menerio_synced || false}
                  menerioSyncedAt={(workflow as any).menerio_synced_at || null}
                  menerioNoteId={(workflow as any).menerio_note_id || null}
                  onSyncComplete={() => void reloadWorkflow()}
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
                title={workflow.title}
                type="workflow"
                description={workflow.description}
                tags={workflow.tags}
                content={workflowContent}
                onDownloaded={() =>
                  recordItemUse("workflow", workflow.id, "download")
                }
              />
            </div>

            {/* Workflow Content */}
            <div className="mb-8">
              <Collapsible open={isContentOpen} onOpenChange={setIsContentOpen}>
                <CollapsibleTrigger asChild>
                  <Button
                    variant="outline"
                    className="w-full justify-between mb-4"
                  >
                    <span className="text-lg font-semibold">
                      Workflow Content
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${isContentOpen ? "rotate-180" : ""}`}
                    />
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="relative rounded-xl border border-border bg-muted/30 p-6 max-h-[500px] overflow-auto">
                    <button
                      onClick={handleCopy}
                      className="absolute top-3 right-3 z-10 p-1.5 rounded-md bg-background/80 border border-border text-muted-foreground hover:text-foreground transition-colors"
                      title="Copy to clipboard"
                    >
                      {copied ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                    <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] font-mono text-sm text-foreground leading-relaxed">
                      {workflowContent}
                    </pre>
                  </div>
                </CollapsibleContent>
              </Collapsible>
            </div>

            <CreatorLinkSection
              itemType="workflow"
              itemId={workflow.id}
              link={workflow.creator_link}
              isAuthor={!!isAuthor}
              editPath={`/workflows/${workflow.slug}/edit`}
            />

            {/* Modals */}
            <AddToCollectionModal
              open={showCollectionModal}
              onOpenChange={setShowCollectionModal}
              itemType="workflow"
              itemId={workflow.id}
            />

            <SuggestEditModal
              open={showSuggestModal}
              onOpenChange={setShowSuggestModal}
              itemType="workflow"
              currentTitle={workflow.title}
              currentDescription={workflow.description || ""}
              currentContent={workflowContent}
              onSubmit={createSuggestion}
            />

            {canCopyToTeam && (
              <CopyWorkflowToTeamModal
                open={showCopyToTeamModal}
                onOpenChange={setShowCopyToTeamModal}
                workflow={workflow}
              />
            )}

            <TranslateModal
              open={showTranslateModal}
              onOpenChange={setShowTranslateModal}
              artifactType="workflow"
              sourceLanguage={(workflow as any).language || "en"}
              title={workflow.title}
              description={workflow.description || ""}
              content={workflowContent}
              tags={workflow.tags || []}
              category={workflow.category || undefined}
            />

            {/* Ratings & Reviews Section */}
            <WorkflowReviewSection
              workflowId={workflow.id}
              workflowSlug={workflow.slug || undefined}
              userId={user?.id}
              ratingAvg={workflow.rating_avg || 0}
              ratingCount={workflow.rating_count || 0}
              isPublic={workflow.published}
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
                    <ActivitySidebar itemId={workflow.id} itemType="workflow" />
                  </div>
                )}
              </TabsContent>

              <TabsContent value="comments" className="mt-6">
                <CommentsSection
                  itemType="workflow"
                  itemId={workflow.id}
                  teamId={(workflow as any).team_id}
                  isPublic={workflow.published}
                />
              </TabsContent>

              <TabsContent value="suggestions" className="mt-6">
                <SuggestionsTab
                  suggestions={suggestions}
                  loading={loadingSuggestions}
                  itemType="workflow"
                  itemId={workflow.id}
                  originalTitle={workflow.title}
                  originalDescription={workflow.description || ""}
                  originalContent={workflowContent}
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
                    itemType="workflow"
                    itemId={workflow.id}
                    isPublic={!!workflow.published}
                  />
                </TabsContent>
              )}
            </Tabs>

            <SimilarArtefactsSection
              type="workflow"
              items={similarWorkflows}
              loading={loadingSimilar}
            />
          </div>
        </main>

        {/* AI Insights Panel */}
        <AIInsightsPanel
          itemType="workflow"
          itemId={workflow.id}
          isOwner={!!isAuthor}
          teamId={(workflow as any).team_id}
        />
      </div>
      <Footer />
    </div>
  );
}

/** The page's shape while its row is on the way. */
export function WorkflowDetailSkeleton() {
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
export function WorkflowNotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="flex-1 py-20">
        <div className="container mx-auto max-w-4xl px-4 text-center">
          <h1 className="mb-4 text-display-md font-bold text-foreground">
            Workflow Not Found
          </h1>
          <p className="mb-8 text-lg text-muted-foreground">
            The workflow you're looking for doesn't exist or is no longer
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
