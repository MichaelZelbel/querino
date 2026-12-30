import { useEffect, useState, useMemo, useCallback } from "react";
import { signInPath } from "@/lib/authRedirect";
import { useNavigate, Link, useSearchParams } from "@/lib/router-compat";
import { useQueryClient } from "@tanstack/react-query";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuthContext } from "@/contexts/AuthContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { usePremiumCheck } from "@/components/premium/usePremiumCheck";
import { supabase } from "@/integrations/supabase/client";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { PromptCard } from "@/components/prompts/PromptCard";
import { SkillCard } from "@/components/skills/SkillCard";
import { WorkflowCard } from "@/components/workflows/WorkflowCard";
import { CollectionCard } from "@/components/collections/CollectionCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  Library as LibraryIcon,
  Sparkles,
  Search,
  Github,
  FileText,
  Workflow,
  Building2,
  Pin,
  FolderOpen,
  Plus,
  ExternalLink,
  CheckCircle2,
  Package,
  CheckSquare,
} from "lucide-react";
import { useDebounce } from "@/hooks/useDebounce";
import { useSkills } from "@/hooks/useSkills";
import { useWorkflows } from "@/hooks/useWorkflows";
import { usePromptKits } from "@/hooks/usePromptKits";
import { PromptKitCard } from "@/components/promptKits/PromptKitCard";
import { SectionHeader } from "@/components/library/SectionHeader";
import { BulkActionBar } from "@/components/library/BulkActionBar";
import {
  BulkAddToCollectionModal,
  type BulkSelectionItem,
} from "@/components/library/BulkAddToCollectionModal";
import { usePinnedPrompts } from "@/hooks/usePinnedPrompts";
import { useCollections } from "@/hooks/useCollections";
import { useMenerioIntegration } from "@/hooks/useMenerioIntegration";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Prompt } from "@/types/prompt";
import { EmptyState } from "@/components/ui/empty-state";
import { UpsellModal } from "@/components/premium/UpsellModal";
import { invalidateArtifactQueries } from "@/lib/invalidateArtifactQueries";
import { ARTIFACT_LIST_COLUMNS } from "@/lib/artifactListColumns";
import { ItemStatsLine } from "@/components/stats/ItemStatsLine";
import { useOwnItemStats } from "@/hooks/useItemStats";
import { itemStatsKey, type UsageItemType } from "@/lib/itemStats";

// What the prompt cards, the search box and the bulk actions read. These lists
// asked for select("*"), which carried every prompt's embedding vector: 3.7 MB
// per Library visit for the author with 174 prompts (2026-10-07).
const PROMPT_COLUMNS = ARTIFACT_LIST_COLUMNS.prompts.join(", ");

type ArtifactType = "prompt" | "skill" | "workflow" | "prompt_kit";
const TABLE_BY_TYPE: Record<
  ArtifactType,
  "prompts" | "skills" | "workflows" | "prompt_kits"
> = {
  prompt: "prompts",
  skill: "skills",
  workflow: "workflows",
  prompt_kit: "prompt_kits",
};

function SelectableCard({
  selectMode,
  selected,
  onToggle,
  children,
  label,
  selectable = true,
}: {
  selectMode: boolean;
  selected: boolean;
  onToggle: () => void;
  label: string;
  children: React.ReactNode;
  /** False for someone else's prompt: it cannot be deleted or synced from here. */
  selectable?: boolean;
}) {
  return (
    <div className="relative">
      <div
        className={cn(
          selectMode && "pointer-events-none",
          selectMode && !selectable && "opacity-50",
        )}
        aria-disabled={selectMode && !selectable ? true : undefined}
      >
        {children}
      </div>
      {selectMode && selectable && (
        <>
          <button
            type="button"
            onClick={onToggle}
            aria-pressed={selected}
            aria-label={`${selected ? "Deselect" : "Select"} ${label}`}
            className={cn(
              "absolute inset-0 rounded-xl border-2 transition-colors",
              selected
                ? "border-primary bg-primary/5"
                : "border-transparent hover:bg-foreground/[0.03]",
            )}
          />
          <div className="absolute left-3 top-3 z-10 rounded-md bg-card/90 p-1 shadow-sm backdrop-blur">
            <Checkbox
              checked={selected}
              onCheckedChange={onToggle}
              aria-label={`Select ${label}`}
            />
          </div>
        </>
      )}
    </div>
  );
}

interface UserRatings {
  [promptId: string]: number;
}

interface GithubSyncSettings {
  github_repo: string | null;
  github_branch: string | null;
  github_folder: string | null;
  github_sync_enabled: boolean | null;
}

export default function Library() {
  const navigate = useNavigate();
  const { user, profile, loading: authLoading } = useAuthContext();
  const { data: ownStats, isSuccess: ownStatsLoaded } = useOwnItemStats(!!user);
  // Only an item's author sees its numbers, so a team item someone else
  // wrote gets no line. Until the numbers have loaded there is no line either:
  // a zero is only true once the query has answered.
  const statsLine = (
    itemType: UsageItemType,
    item: { id: string; author_id?: string | null },
  ) =>
    ownStatsLoaded && user && item.author_id === user.id ? (
      <ItemStatsLine summary={ownStats?.get(itemStatsKey(itemType, item.id))} />
    ) : null;
  const { currentWorkspace, currentTeam, isTeamWorkspace } = useWorkspace();
  // Premium is granted through user_roles, which is what usePremiumCheck reads.
  // profiles.plan_type is never written when an admin grants premium.
  const { isPremium } = usePremiumCheck();
  const [savedPrompts, setSavedPrompts] = useState<Prompt[]>([]);
  const [showPlanUpsell, setShowPlanUpsell] = useState(false);
  const [myPrompts, setMyPrompts] = useState<Prompt[]>([]);
  const [userRatings, setUserRatings] = useState<UserRatings>({});
  const [loading, setLoading] = useState(true);
  // Set when the prompt fetch fails, so a failed load is not shown as "Your
  // library is empty". reloadKey reruns the fetch from the Retry button.
  const [promptsLoadError, setPromptsLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearch = useDebounce(searchQuery, 300);

  // --- Sort / filter controls (state persisted in URL) ---
  const ALL_TYPES = [
    "prompts",
    "skills",
    "workflows",
    "kits",
    "saved",
    "collections",
  ] as const;
  type LibType = (typeof ALL_TYPES)[number];
  const [searchParams, setSearchParams] = useSearchParams();
  const sort = (searchParams.get("sort") || "recent") as
    "recent" | "oldest" | "az" | "za" | "rating";
  const typesParam = searchParams.get("types");
  const activeTypes: LibType[] = typesParam
    ? (typesParam
        .split(",")
        .filter((t) =>
          (ALL_TYPES as readonly string[]).includes(t),
        ) as LibType[])
    : [...ALL_TYPES];
  const menerioFilter = (searchParams.get("menerio") || "all") as
    "all" | "synced" | "unsynced";

  const updateParam = useCallback(
    (key: string, value: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (!value) next.delete(key);
          else next.set(key, value);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setSort = (value: string) =>
    updateParam("sort", value === "recent" ? null : value);
  const setTypes = (values: string[]) => {
    if (values.length === 0 || values.length === ALL_TYPES.length) {
      updateParam("types", null);
    } else {
      updateParam("types", values.join(","));
    }
  };
  const setMenerioFilter = (value: string) =>
    updateParam("menerio", value === "all" ? null : value);

  const isTypeVisible = (t: LibType) => activeTypes.includes(t);

  function sortItems<
    T extends { title: string; created_at: string; rating_avg?: number },
  >(items: T[]): T[] {
    const copy = [...items];
    switch (sort) {
      case "oldest":
        return copy.sort((a, b) => a.created_at.localeCompare(b.created_at));
      case "az":
        return copy.sort((a, b) => a.title.localeCompare(b.title));
      case "za":
        return copy.sort((a, b) => b.title.localeCompare(a.title));
      case "rating":
        return copy.sort((a, b) => (b.rating_avg || 0) - (a.rating_avg || 0));
      case "recent":
      default:
        return copy.sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
  }

  function applyMenerio<T extends { menerio_synced?: boolean }>(
    items: T[],
  ): T[] {
    if (menerioFilter === "all") return items;
    if (menerioFilter === "synced")
      return items.filter((i) => i.menerio_synced);
    return items.filter((i) => !i.menerio_synced);
  }
  const [githubSettings, setGithubSettings] =
    useState<GithubSyncSettings | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncSuccessDialogOpen, setSyncSuccessDialogOpen] = useState(false);

  // Fetch user's skills and workflows - filtered by workspace
  const {
    data: mySkills,
    isLoading: skillsLoading,
    isError: skillsError,
    refetch: refetchSkills,
  } = useSkills({
    authorId: isTeamWorkspace ? undefined : user?.id,
    teamId: isTeamWorkspace ? currentWorkspace : undefined,
  });
  const {
    data: myWorkflows,
    isLoading: workflowsLoading,
    isError: workflowsError,
    refetch: refetchWorkflows,
  } = useWorkflows({
    authorId: isTeamWorkspace ? undefined : user?.id,
    teamId: isTeamWorkspace ? currentWorkspace : undefined,
  });
  const {
    data: myKits,
    isLoading: kitsLoading,
    isError: kitsError,
    refetch: refetchKits,
  } = usePromptKits({
    authorId: isTeamWorkspace ? undefined : user?.id,
    teamId: isTeamWorkspace ? currentWorkspace : undefined,
  });

  // Fetch pinned prompts - filtered by workspace
  const {
    pinnedPromptIds,
    pinnedPrompts,
    loading: pinnedLoading,
    error: pinnedError,
    isPromptPinned,
    refetch: refetchPinned,
  } = usePinnedPrompts({
    teamId: isTeamWorkspace ? currentWorkspace : undefined,
    personalOnly: !isTeamWorkspace,
    withPrompts: true,
  });

  // Fetch user's collections
  const {
    data: myCollections,
    isLoading: collectionsLoading,
    isError: collectionsError,
    refetch: refetchCollections,
  } = useCollections(user?.id);
  // "Search your library" narrows My Collections too, by title and description.
  const shownCollections = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase();
    if (!needle) return myCollections ?? [];
    return (myCollections ?? []).filter((c) =>
      `${c.title} ${c.description ?? ""}`.toLowerCase().includes(needle),
    );
  }, [myCollections, debouncedSearch]);

  // Check Menerio integration
  const { hasIntegration: hasMenerio } = useMenerioIntegration(user?.id);

  const queryClient = useQueryClient();

  // --- Bulk selection state ---
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkSyncing, setBulkSyncing] = useState(false);
  const [bulkAddOpen, setBulkAddOpen] = useState(false);

  const selKey = (type: ArtifactType, id: string) => `${type}:${id}`;
  const isSelected = useCallback(
    (type: ArtifactType, id: string) => selected.has(selKey(type, id)),
    [selected],
  );
  const toggleSelect = useCallback((type: ArtifactType, id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      const key = selKey(type, id);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);
  const clearSelection = useCallback(() => setSelected(new Set()), []);
  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelected(new Set());
  }, []);

  // BulkSelectionItem also allows "claw", which the library grid never produces and
  // which TABLE_BY_TYPE has no row for. Keeping the narrower union here is what lets
  // groups[type] stay exhaustive. The array is still a valid BulkSelectionItem[].
  const selectedItems: { type: ArtifactType; id: string }[] = useMemo(
    () =>
      Array.from(selected).map((key) => {
        const [type, id] = key.split(":") as [ArtifactType, string];
        return { type, id };
      }),
    [selected],
  );

  const groupSelected = useMemo(() => {
    const groups: Record<ArtifactType, string[]> = {
      prompt: [],
      skill: [],
      workflow: [],
      prompt_kit: [],
    };
    for (const { type, id } of selectedItems) groups[type].push(id);
    return groups;
  }, [selectedItems]);

  const handleBulkDelete = async () => {
    if (!user || selectedItems.length === 0) return;
    setBulkDeleting(true);
    try {
      let totalDeleted = 0;
      let totalFailed = 0;
      const deletedIds = new Set<string>();
      for (const t of Object.keys(groupSelected) as ArtifactType[]) {
        const ids = groupSelected[t];
        if (ids.length === 0) continue;
        const table = TABLE_BY_TYPE[t];
        let q = (supabase.from(table) as any).delete().in("id", ids);
        if (isTeamWorkspace) {
          q = q.eq("team_id", currentWorkspace);
        } else {
          q = q.eq("author_id", user.id).is("team_id", null);
        }
        // Row-level security turns a delete of someone else's row into a
        // silent no-op, so count the rows that actually went, not the ids sent.
        const { data: deletedRows, error } = await q.select("id");
        if (error) {
          console.error(`Bulk delete ${table} failed:`, error);
          totalFailed += ids.length;
          continue;
        }
        const rows = (deletedRows ?? []) as { id: string }[];
        for (const row of rows) deletedIds.add(row.id);
        totalDeleted += rows.length;
        totalFailed += ids.length - rows.length;
        if (rows.length > 0) void invalidateArtifactQueries(queryClient, t);
      }
      if (totalDeleted > 0) {
        toast.success(
          `Deleted ${totalDeleted} item${totalDeleted === 1 ? "" : "s"}.`,
        );
      }
      if (totalFailed > 0) {
        toast.error(
          `Couldn't delete ${totalFailed} item${totalFailed === 1 ? "" : "s"}. You can only delete items you own.`,
        );
      }
      // Refresh local + cached lists
      setMyPrompts((prev) => prev.filter((p) => !deletedIds.has(p.id)));
      setSavedPrompts((prev) => prev.filter((p) => !deletedIds.has(p.id)));
      refetchPinned();
      exitSelectMode();
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleBulkSyncMenerio = async () => {
    if (!user || !hasMenerio) return;
    // Prompt kits sync to Menerio again since migration 20260908231000 (section
    // 23), so every selected type is queued.
    if (selectedItems.length === 0) return;
    // The queue takes only items the caller wrote, and the insert is one
    // statement, so a single team-mate's item in a team selection failed the
    // whole batch (2026-10-07). Queue the caller's own and say how many were
    // left out.
    const authorOf = new Map<string, string | null | undefined>();
    const note = (
      type: ArtifactType,
      rows: { id: string; author_id?: string | null }[] | undefined,
    ) => {
      for (const row of rows ?? [])
        authorOf.set(selKey(type, row.id), row.author_id);
    };
    note("prompt", myPrompts);
    note("prompt", pinnedPrompts);
    note("skill", mySkills);
    note("workflow", myWorkflows);
    note("prompt_kit", myKits);
    const syncable = selectedItems.filter(
      (i) => authorOf.get(selKey(i.type, i.id)) === user.id,
    );
    const skipped = selectedItems.length - syncable.length;
    const skippedNote =
      skipped > 0
        ? ` ${skipped} item${skipped === 1 ? "" : "s"} by team-mates left out: only an item's author can sync it.`
        : "";
    if (syncable.length === 0) {
      toast.error(`Nothing queued for Menerio sync.${skippedNote}`);
      return;
    }
    setBulkSyncing(true);
    try {
      const rows = syncable.map((i) => ({
        user_id: user.id,
        artifact_type: i.type,
        artifact_id: i.id,
        status: "pending" as const,
      }));
      const { error } = await supabase.from("menerio_sync_queue").insert(rows);
      if (error) {
        console.error("Bulk Menerio sync failed:", error);
        toast.error("Failed to queue Menerio sync");
      } else {
        toast.success(
          `${rows.length} item${rows.length === 1 ? "" : "s"} queued for Menerio sync.${skippedNote}`,
        );
        exitSelectMode();
      }
    } finally {
      setBulkSyncing(false);
    }
  };

  // Filter prompts based on search query (include ALL owned prompts, even pinned ones)
  const filteredMyPrompts = useMemo(() => {
    if (!debouncedSearch.trim()) return myPrompts;
    const search = debouncedSearch.toLowerCase();
    return myPrompts.filter(
      (prompt) =>
        prompt.title.toLowerCase().includes(search) ||
        prompt.description.toLowerCase().includes(search) ||
        prompt.content.toLowerCase().includes(search) ||
        (prompt.tags?.some((tag) => tag.toLowerCase().includes(search)) ??
          false),
    );
  }, [myPrompts, debouncedSearch]);

  // Filter pinned prompts based on search
  const filteredPinnedPrompts = useMemo(() => {
    if (!debouncedSearch.trim()) return pinnedPrompts;
    const search = debouncedSearch.toLowerCase();
    return pinnedPrompts.filter(
      (prompt) =>
        prompt.title.toLowerCase().includes(search) ||
        prompt.description.toLowerCase().includes(search) ||
        prompt.content.toLowerCase().includes(search) ||
        (prompt.tags?.some((tag) => tag.toLowerCase().includes(search)) ??
          false),
    );
  }, [pinnedPrompts, debouncedSearch]);

  const filteredSavedPrompts = useMemo(() => {
    if (!debouncedSearch.trim()) return savedPrompts;
    const search = debouncedSearch.toLowerCase();
    return savedPrompts.filter(
      (prompt) =>
        prompt.title.toLowerCase().includes(search) ||
        prompt.description.toLowerCase().includes(search) ||
        prompt.content.toLowerCase().includes(search) ||
        (prompt.tags?.some((tag) => tag.toLowerCase().includes(search)) ??
          false),
    );
  }, [savedPrompts, debouncedSearch]);

  const filteredMySkills = useMemo(() => {
    if (!debouncedSearch.trim() || !mySkills) return mySkills || [];
    const search = debouncedSearch.toLowerCase();
    return mySkills.filter(
      (skill) =>
        skill.title.toLowerCase().includes(search) ||
        (skill.description?.toLowerCase().includes(search) ?? false) ||
        skill.content.toLowerCase().includes(search) ||
        (skill.tags?.some((tag) => tag.toLowerCase().includes(search)) ??
          false),
    );
  }, [mySkills, debouncedSearch]);

  const filteredMyWorkflows = useMemo(() => {
    if (!debouncedSearch.trim() || !myWorkflows) return myWorkflows || [];
    const search = debouncedSearch.toLowerCase();
    return myWorkflows.filter(
      (workflow) =>
        workflow.title.toLowerCase().includes(search) ||
        (workflow.description?.toLowerCase().includes(search) ?? false) ||
        (workflow.tags?.some((tag) => tag.toLowerCase().includes(search)) ??
          false),
    );
  }, [myWorkflows, debouncedSearch]);

  const filteredMyKits = useMemo(() => {
    if (!debouncedSearch.trim() || !myKits) return myKits || [];
    const search = debouncedSearch.toLowerCase();
    return myKits.filter(
      (kit) =>
        kit.title.toLowerCase().includes(search) ||
        (kit.description?.toLowerCase().includes(search) ?? false) ||
        (kit.content?.toLowerCase().includes(search) ?? false) ||
        (kit.tags?.some((tag) => tag.toLowerCase().includes(search)) ?? false),
    );
  }, [myKits, debouncedSearch]);

  // Apply sort + Menerio filter on top of search-filtered lists
  const displayPinnedPrompts = useMemo(
    () => sortItems(applyMenerio(filteredPinnedPrompts)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredPinnedPrompts, sort, menerioFilter],
  );
  // Every owned prompt that survives search and filters, pinned ones included. This is
  // what the My Prompts count chip counts, so the number stays the true total.
  const displayMyPromptsAll = useMemo(
    () => sortItems(applyMenerio(filteredMyPrompts)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredMyPrompts, sort, menerioFilter],
  );
  // What the My Prompts grid renders. The Pinned grid above already shows the pinned
  // ones, and without this a pinned prompt you own appeared in both grids.
  const displayMyPrompts = useMemo(
    () =>
      displayMyPromptsAll.filter((prompt) => !pinnedPromptIds.has(prompt.id)),
    [displayMyPromptsAll, pinnedPromptIds],
  );
  const displayMySkills = useMemo(
    () => sortItems(applyMenerio(filteredMySkills)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredMySkills, sort, menerioFilter],
  );
  const displayMyWorkflows = useMemo(
    () => sortItems(applyMenerio(filteredMyWorkflows)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredMyWorkflows, sort, menerioFilter],
  );
  const displayMyKits = useMemo(
    // Kits carry menerio_synced too (and bulk sync queues them), so the
    // Menerio filter applies to them like to every other type.
    () => sortItems(applyMenerio(filteredMyKits)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredMyKits, sort, menerioFilter],
  );
  const displaySavedPrompts = useMemo(
    () => sortItems(applyMenerio(filteredSavedPrompts)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredSavedPrompts, sort, menerioFilter],
  );

  // A selection belongs to the workspace it was made in: after a switch its
  // items are not on screen, and Delete answered "You can only delete items
  // you own" for them.
  useEffect(() => {
    exitSelectMode();
  }, [currentWorkspace, exitSelectMode]);

  // Only what is on screen stays selected. An item hidden by the search, a
  // type filter or the Menerio filter used to stay selected and was deleted
  // with the rest.
  const visibleKeys = useMemo(() => {
    const keys = new Set<string>();
    if (isTypeVisible("prompts")) {
      for (const p of displayPinnedPrompts) keys.add(selKey("prompt", p.id));
      for (const p of displayMyPrompts) keys.add(selKey("prompt", p.id));
    }
    if (isTypeVisible("skills"))
      for (const x of displayMySkills) keys.add(selKey("skill", x.id));
    if (isTypeVisible("workflows"))
      for (const x of displayMyWorkflows) keys.add(selKey("workflow", x.id));
    if (isTypeVisible("kits"))
      for (const x of displayMyKits) keys.add(selKey("prompt_kit", x.id));
    return keys;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    displayPinnedPrompts,
    displayMyPrompts,
    displayMySkills,
    displayMyWorkflows,
    displayMyKits,
    typesParam,
  ]);
  useEffect(() => {
    setSelected((prev) => {
      const next = new Set([...prev].filter((k) => visibleKeys.has(k)));
      return next.size === prev.size ? prev : next;
    });
  }, [visibleKeys]);

  // Redirect to auth if not logged in
  useEffect(() => {
    if (!authLoading && !user) {
      // back to the address as bookmarked, with its query string and fragment
      navigate(
        signInPath(
          window.location.pathname +
            window.location.search +
            window.location.hash,
        ),
        { replace: true },
      );
    }
  }, [user, authLoading, navigate]);

  // Load GitHub sync settings - use team settings if in team workspace
  useEffect(() => {
    async function loadGithubSettings() {
      if (!user) return;

      if (isTeamWorkspace && currentTeam) {
        // Use team GitHub settings
        setGithubSettings({
          github_repo: currentTeam.github_repo,
          github_branch: currentTeam.github_branch,
          github_folder: currentTeam.github_folder,
          github_sync_enabled: !!currentTeam.github_repo,
        });
      } else {
        // Use personal GitHub settings
        // Own row only, through the RPC: the columns left the profiles grant
        // on 2026-09-16.
        const { data, error } = await supabase.rpc("get_my_github_settings");
        const own = data?.[0];

        if (!error && own) {
          setGithubSettings({
            github_repo: own.github_repo,
            github_branch: own.github_branch,
            github_folder: own.github_folder,
            github_sync_enabled: own.github_sync_enabled,
          });
        }
      }
    }

    if (user) {
      loadGithubSettings();
    }
  }, [user, isTeamWorkspace, currentTeam]);

  const handleSyncToGithub = async () => {
    if (!user || !githubSettings?.github_repo) return;

    setSyncing(true);

    try {
      const { data, error } = await supabase.functions.invoke("github-sync", {
        body: {
          teamId: isTeamWorkspace ? currentWorkspace : undefined,
        },
      });

      if (error) throw error;

      if (data?.success) {
        setSyncSuccessDialogOpen(true);
      } else {
        throw new Error(data?.error || "Sync failed");
      }
    } catch (error) {
      console.error("GitHub sync error:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "GitHub sync failed. Please check your settings.",
      );
    } finally {
      setSyncing(false);
    }
  };

  const getGithubFolderUrl = () => {
    if (!githubSettings?.github_repo) return "";
    const branch = githubSettings.github_branch || "main";
    const folder =
      githubSettings.github_folder?.replace(/^\/+|\/+$/g, "") || "";
    const baseUrl = `https://github.com/${githubSettings.github_repo}/tree/${branch}`;
    return folder ? `${baseUrl}/${folder}` : baseUrl;
  };

  const handleOpenGithub = () => {
    const url = getGithubFolderUrl();
    if (url) {
      window.open(url, "_blank", "noopener,noreferrer");
    }
    setSyncSuccessDialogOpen(false);
  };

  const canSyncToGithub =
    githubSettings?.github_sync_enabled && githubSettings?.github_repo;

  // github-sync exports kits too, so a library of kits alone can be synced.
  const hasContent =
    myPrompts.length > 0 ||
    (mySkills?.length || 0) > 0 ||
    (myWorkflows?.length || 0) > 0 ||
    (myKits?.length || 0) > 0;

  const libraryIsEmpty =
    myPrompts.length === 0 &&
    (mySkills?.length || 0) === 0 &&
    (myWorkflows?.length || 0) === 0 &&
    (myKits?.length || 0) === 0 &&
    savedPrompts.length === 0 &&
    pinnedPrompts.length === 0 &&
    (myCollections?.length || 0) === 0;

  // Fetch prompts - filtered by workspace
  useEffect(() => {
    // The workspace context starts as "personal" and switches in an effect, so
    // two fetches can be in flight at once. Without this flag the slower,
    // personal response could land under the team header.
    let cancelled = false;

    async function fetchLibraryData() {
      if (!user) return;

      setLoading(true);
      setPromptsLoadError(false);
      try {
        // Fetch prompts based on workspace
        let promptsQuery = supabase.from("prompts").select(PROMPT_COLUMNS);

        if (isTeamWorkspace) {
          // Team workspace: get prompts with this team_id
          promptsQuery = promptsQuery.eq("team_id", currentWorkspace);
        } else {
          // Personal workspace: get prompts with author_id = user and team_id = null
          promptsQuery = promptsQuery
            .eq("author_id", user.id)
            .is("team_id", null);
        }

        const { data: ownPrompts, error: ownError } = await promptsQuery.order(
          "created_at",
          { ascending: false },
        );
        if (cancelled) return;

        if (ownError) {
          console.error("Error fetching prompts:", ownError);
          setPromptsLoadError(true);
        } else {
          setMyPrompts((ownPrompts as unknown as Prompt[]) || []);
        }

        // Fetch saved prompts (only in personal workspace)
        if (!isTeamWorkspace) {
          const { data: savedData, error: savedError } = await supabase
            .from("user_saved_prompts")
            .select("prompt_id")
            .eq("user_id", user.id);
          if (cancelled) return;

          if (savedError) {
            console.error("Error fetching saved prompts:", savedError);
            setPromptsLoadError(true);
          }

          if (savedData && savedData.length > 0) {
            const promptIds = savedData.map((s) => s.prompt_id);
            const { data: promptsData, error: promptsError } = await supabase
              .from("prompts")
              .select(PROMPT_COLUMNS)
              .in("id", promptIds);
            if (cancelled) return;

            if (promptsError) {
              console.error("Error fetching prompts:", promptsError);
              setPromptsLoadError(true);
            } else {
              setSavedPrompts((promptsData as unknown as Prompt[]) || []);
            }

            // Fetch user's ratings for saved prompts
            const { data: ratingsData, error: ratingsError } = await supabase
              .from("prompt_reviews")
              .select("prompt_id, rating")
              .eq("user_id", user.id)
              .in("prompt_id", promptIds);
            if (cancelled) return;

            if (ratingsError) {
              console.error("Error fetching ratings:", ratingsError);
            } else if (ratingsData) {
              const ratings: UserRatings = {};
              ratingsData.forEach((r) => {
                ratings[r.prompt_id] = r.rating;
              });
              setUserRatings(ratings);
            }
          } else {
            setSavedPrompts([]);
          }
        } else {
          // Clear saved prompts in team workspace
          setSavedPrompts([]);
        }
      } catch (err) {
        console.error("Error fetching library data:", err);
        if (!cancelled) setPromptsLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    // The pinned prompts are a query keyed by the workspace, so a switch loads
    // them on its own.
    if (user) {
      fetchLibraryData();
    }

    return () => {
      cancelled = true;
    };
  }, [user, currentWorkspace, isTeamWorkspace, reloadKey]);

  const loadFailed =
    promptsLoadError ||
    !!pinnedError ||
    skillsError ||
    workflowsError ||
    kitsError ||
    collectionsError;

  useEffect(() => {
    if (loadFailed) toast.error("Couldn't load your library.");
  }, [loadFailed]);

  const retryLoad = () => {
    setReloadKey((k) => k + 1);
    void refetchPinned();
    void refetchSkills();
    void refetchWorkflows();
    void refetchKits();
    void refetchCollections();
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return null; // Will redirect
  }

  const isLoading =
    loading ||
    skillsLoading ||
    workflowsLoading ||
    kitsLoading ||
    pinnedLoading ||
    collectionsLoading;

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />

      <main className="flex-1">
        <div className="container mx-auto px-4 py-12">
          {/* Page Header */}
          <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-display-md font-bold text-foreground">
                  {isTeamWorkspace ? currentTeam?.name : "My Library"}
                </h1>
                {isTeamWorkspace && (
                  <Badge variant="secondary" className="gap-1">
                    <Building2 className="h-3 w-3" />
                    Team
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-muted-foreground">
                {isTeamWorkspace
                  ? "Team shared prompts, skills, and workflows"
                  : `Welcome back${profile?.display_name ? `, ${profile.display_name}` : ""}!`}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {canSyncToGithub && (
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={handleSyncToGithub}
                  disabled={syncing || !hasContent}
                >
                  {syncing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Github className="h-4 w-4" />
                  )}
                  {syncing ? "Syncing..." : "Sync to GitHub"}
                </Button>
              )}
              <Button
                className="gap-2"
                onClick={() => navigate("/prompts/new")}
              >
                <Plus className="h-4 w-4" />
                Create
              </Button>
            </div>
          </div>

          {/* Search + sort/filter controls */}
          <div className="mb-8 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="relative w-full max-w-md">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search your library..."
                aria-label="Search your library"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Select value={sort} onValueChange={setSort}>
                <SelectTrigger
                  className="h-9 w-[170px]"
                  aria-label="Sort library"
                >
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="recent">Most recent</SelectItem>
                  <SelectItem value="oldest">Oldest first</SelectItem>
                  <SelectItem value="az">Title A to Z</SelectItem>
                  <SelectItem value="za">Title Z to A</SelectItem>
                  <SelectItem value="rating">Top rated</SelectItem>
                </SelectContent>
              </Select>

              <ToggleGroup
                type="multiple"
                value={activeTypes}
                onValueChange={(v) => setTypes(v)}
                variant="outline"
                size="sm"
                aria-label="Filter by type"
                className="flex-wrap"
              >
                <ToggleGroupItem value="prompts" aria-label="Show prompts">
                  <Sparkles className="mr-1 h-3.5 w-3.5" />
                  Prompts
                </ToggleGroupItem>
                <ToggleGroupItem value="skills" aria-label="Show skills">
                  <FileText className="mr-1 h-3.5 w-3.5" />
                  Skills
                </ToggleGroupItem>
                <ToggleGroupItem value="workflows" aria-label="Show workflows">
                  <Workflow className="mr-1 h-3.5 w-3.5" />
                  Workflows
                </ToggleGroupItem>
                <ToggleGroupItem value="kits" aria-label="Show prompt kits">
                  <Package className="mr-1 h-3.5 w-3.5" />
                  Kits
                </ToggleGroupItem>
                {!isTeamWorkspace && (
                  <>
                    <ToggleGroupItem
                      value="saved"
                      aria-label="Show saved prompts"
                    >
                      <LibraryIcon className="mr-1 h-3.5 w-3.5" />
                      Saved
                    </ToggleGroupItem>
                    <ToggleGroupItem
                      value="collections"
                      aria-label="Show collections"
                    >
                      <FolderOpen className="mr-1 h-3.5 w-3.5" />
                      Collections
                    </ToggleGroupItem>
                  </>
                )}
              </ToggleGroup>

              {hasMenerio && (
                <Select value={menerioFilter} onValueChange={setMenerioFilter}>
                  <SelectTrigger
                    className="h-9 w-[180px]"
                    aria-label="Filter by Menerio sync"
                  >
                    <SelectValue placeholder="Menerio" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All items</SelectItem>
                    <SelectItem value="synced">Synced to Menerio</SelectItem>
                    <SelectItem value="unsynced">Not synced</SelectItem>
                  </SelectContent>
                </Select>
              )}

              <Button
                type="button"
                variant={selectMode ? "secondary" : "outline"}
                size="sm"
                onClick={() => {
                  if (selectMode) exitSelectMode();
                  else setSelectMode(true);
                }}
                className="gap-2"
                aria-pressed={selectMode}
              >
                <CheckSquare className="h-4 w-4" />
                {selectMode ? "Done" : "Select"}
              </Button>
            </div>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : loadFailed && libraryIsEmpty ? (
            <EmptyState
              icon={LibraryIcon}
              title="Couldn't load your library"
              description="Something went wrong while loading. Your items are not lost; try again."
              primaryAction={{ label: "Retry", onClick: retryLoad }}
            />
          ) : libraryIsEmpty ? (
            <EmptyState
              icon={LibraryIcon}
              title={
                isTeamWorkspace
                  ? "This team's library is empty"
                  : "Your library is empty"
              }
              description="Create your first prompt, or explore the community to find something worth saving."
              primaryAction={{
                label: "Create Prompt",
                to: "/prompts/new",
                icon: Plus,
              }}
              secondaryAction={{
                label: "Explore Discover",
                to: "/discover",
                icon: Sparkles,
              }}
            />
          ) : (
            <div className="space-y-12">
              {loadFailed && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm"
                >
                  <span>Part of your library couldn't be loaded.</span>
                  <Button size="sm" variant="outline" onClick={retryLoad}>
                    Retry
                  </Button>
                </div>
              )}
              {/* Pinned Section - only show if user has pinned items */}
              {isTypeVisible("prompts") && pinnedPrompts.length > 0 && (
                <section>
                  <SectionHeader
                    iconNode={<Pin className="h-5 w-5 text-warning" />}
                    title="📌 Pinned"
                    count={displayPinnedPrompts.length}
                    total={pinnedPrompts.length}
                    showFraction={!!debouncedSearch}
                  />
                  {displayPinnedPrompts.length === 0 ? (
                    <p className="py-8 text-center text-muted-foreground">
                      No pinned prompts match your search.
                    </p>
                  ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {displayPinnedPrompts.map((prompt) => (
                        <SelectableCard
                          key={prompt.id}
                          selectMode={selectMode}
                          // A pinned prompt can be someone else's; only the
                          // ones this workspace owns can be bulk-selected.
                          selectable={
                            isTeamWorkspace
                              ? prompt.team_id === currentWorkspace
                              : prompt.author_id === user.id && !prompt.team_id
                          }
                          selected={isSelected("prompt", prompt.id)}
                          onToggle={() => toggleSelect("prompt", prompt.id)}
                          label={prompt.title}
                        >
                          <PromptCard
                            prompt={prompt}
                            showAuthorBadge
                            currentUserId={user?.id}
                            editPath="library"
                            showSendToLLM
                            isPinned
                            showMenerioStatus={hasMenerio}
                          />
                        </SelectableCard>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* My Prompts Section - count includes ALL owned prompts, but renders only unpinned to avoid duplication */}
              {isTypeVisible("prompts") && myPrompts.length > 0 && (
                <section>
                  <SectionHeader
                    icon={Sparkles}
                    title={isTeamWorkspace ? "Team Prompts" : "My Prompts"}
                    count={displayMyPromptsAll.length}
                    total={myPrompts.length}
                    showFraction={!!debouncedSearch}
                  />
                  {displayMyPrompts.length === 0 &&
                  displayMyPromptsAll.length > 0 ? (
                    // Everything that matched is already in the Pinned grid above, so
                    // the "no prompts yet" empty state would be a lie here.
                    <p className="text-sm text-muted-foreground">
                      Every prompt here is pinned above.
                    </p>
                  ) : displayMyPrompts.length === 0 ? (
                    <EmptyState
                      variant="compact"
                      icon={Search}
                      title={
                        debouncedSearch
                          ? "No prompts match your search"
                          : "No prompts yet"
                      }
                      description={
                        debouncedSearch
                          ? "Try a different keyword or clear your search."
                          : "Create your first prompt to see it here."
                      }
                      primaryAction={
                        debouncedSearch
                          ? {
                              label: "Clear search",
                              onClick: () => setSearchQuery(""),
                            }
                          : {
                              label: "New Prompt",
                              to: "/prompts/new",
                              icon: Plus,
                            }
                      }
                    />
                  ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {displayMyPrompts.map((prompt) => (
                        <SelectableCard
                          key={prompt.id}
                          selectMode={selectMode}
                          selected={isSelected("prompt", prompt.id)}
                          onToggle={() => toggleSelect("prompt", prompt.id)}
                          label={prompt.title}
                        >
                          <PromptCard
                            prompt={prompt}
                            showAuthorBadge
                            currentUserId={user?.id}
                            editPath="library"
                            showSendToLLM
                            isPinned={isPromptPinned(prompt.id)}
                            showMenerioStatus={hasMenerio}
                          />
                          {statsLine("prompt", prompt)}
                        </SelectableCard>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* My Skills Section */}
              {isTypeVisible("skills") && (mySkills?.length || 0) > 0 && (
                <section>
                  <SectionHeader
                    icon={FileText}
                    title={isTeamWorkspace ? "Team Skills" : "My Skills"}
                    count={displayMySkills.length}
                    total={mySkills?.length}
                    showFraction={!!debouncedSearch}
                  />
                  {displayMySkills.length === 0 ? (
                    <EmptyState
                      variant="compact"
                      icon={Search}
                      title="No skills match your search"
                      description="Try a different keyword or clear your search."
                      primaryAction={{
                        label: "Clear search",
                        onClick: () => setSearchQuery(""),
                      }}
                    />
                  ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {displayMySkills.map((skill) => (
                        <SelectableCard
                          key={skill.id}
                          selectMode={selectMode}
                          selected={isSelected("skill", skill.id)}
                          onToggle={() => toggleSelect("skill", skill.id)}
                          label={skill.title}
                        >
                          <SkillCard
                            skill={skill}
                            showEditButton
                            currentUserId={user?.id}
                            showMenerioStatus={hasMenerio}
                          />
                          {statsLine("skill", skill)}
                        </SelectableCard>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* My Workflows Section */}
              {isTypeVisible("workflows") && (myWorkflows?.length || 0) > 0 && (
                <section>
                  <SectionHeader
                    icon={Workflow}
                    title={isTeamWorkspace ? "Team Workflows" : "My Workflows"}
                    count={displayMyWorkflows.length}
                    total={myWorkflows?.length}
                    showFraction={!!debouncedSearch}
                  />
                  {displayMyWorkflows.length === 0 ? (
                    <EmptyState
                      variant="compact"
                      icon={Search}
                      title="No workflows match your search"
                      description="Try a different keyword or clear your search."
                      primaryAction={{
                        label: "Clear search",
                        onClick: () => setSearchQuery(""),
                      }}
                    />
                  ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {displayMyWorkflows.map((workflow) => (
                        <SelectableCard
                          key={workflow.id}
                          selectMode={selectMode}
                          selected={isSelected("workflow", workflow.id)}
                          onToggle={() => toggleSelect("workflow", workflow.id)}
                          label={workflow.title}
                        >
                          <WorkflowCard
                            workflow={workflow}
                            showEditButton
                            currentUserId={user?.id}
                            showMenerioStatus={hasMenerio}
                          />
                          {statsLine("workflow", workflow)}
                        </SelectableCard>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* My Prompt Kits Section */}
              {isTypeVisible("kits") && (myKits?.length || 0) > 0 && (
                <section>
                  <SectionHeader
                    icon={Package}
                    title={
                      isTeamWorkspace ? "Team Prompt Kits" : "My Prompt Kits"
                    }
                    count={displayMyKits.length}
                    total={myKits?.length}
                    showFraction={!!debouncedSearch}
                  />
                  {displayMyKits.length === 0 ? (
                    <EmptyState
                      variant="compact"
                      icon={Search}
                      title="No prompt kits match your search"
                      description="Try a different keyword or clear your search."
                      primaryAction={{
                        label: "Clear search",
                        onClick: () => setSearchQuery(""),
                      }}
                    />
                  ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {displayMyKits.map((kit) => (
                        <SelectableCard
                          key={kit.id}
                          selectMode={selectMode}
                          selected={isSelected("prompt_kit", kit.id)}
                          onToggle={() => toggleSelect("prompt_kit", kit.id)}
                          label={kit.title}
                        >
                          <PromptKitCard
                            kit={kit}
                            showEditButton
                            currentUserId={user?.id}
                          />
                          {statsLine("prompt_kit", kit)}
                        </SelectableCard>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Saved Prompts Section - only show in personal workspace */}
              {!isTeamWorkspace && isTypeVisible("saved") && (
                <section>
                  <SectionHeader
                    icon={LibraryIcon}
                    title="Saved Prompts"
                    count={displaySavedPrompts.length}
                    total={savedPrompts.length}
                    showFraction={!!debouncedSearch}
                  />
                  {savedPrompts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center rounded-xl border border-dashed border-border">
                      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                        <LibraryIcon className="h-8 w-8 text-primary" />
                      </div>
                      <h3 className="mb-2 text-lg font-semibold text-foreground">
                        No saved prompts yet
                      </h3>
                      <p className="mb-6 max-w-md text-muted-foreground">
                        Discover and save prompts you love to build your
                        collection.
                      </p>
                      <Link to="/discover">
                        <Button variant="secondary" className="gap-2">
                          <Sparkles className="h-4 w-4" />
                          Discover prompts
                        </Button>
                      </Link>
                    </div>
                  ) : displaySavedPrompts.length === 0 ? (
                    <p className="py-8 text-center text-muted-foreground">
                      No saved prompts match your search.
                    </p>
                  ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {displaySavedPrompts.map((prompt) => (
                        <PromptCard
                          key={prompt.id}
                          prompt={prompt}
                          currentUserId={user?.id}
                          userRating={userRatings[prompt.id]}
                          showSendToLLM
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Collections Section - only show in personal workspace */}
              {!isTeamWorkspace && isTypeVisible("collections") && (
                <section>
                  <SectionHeader
                    icon={FolderOpen}
                    title="My Collections"
                    count={shownCollections.length}
                    action={
                      <Link to="/collections/new">
                        <Button size="sm" variant="outline" className="gap-2">
                          <Plus className="h-4 w-4" />
                          New Collection
                        </Button>
                      </Link>
                    }
                  />
                  {!myCollections || myCollections.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center rounded-xl border border-dashed border-border">
                      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                        <FolderOpen className="h-8 w-8 text-primary" />
                      </div>
                      <h3 className="mb-2 text-lg font-semibold text-foreground">
                        No collections yet
                      </h3>
                      <p className="mb-6 max-w-md text-muted-foreground">
                        Create collections to organize your prompts, skills, and
                        workflows.
                      </p>
                      <Link to="/collections/new">
                        <Button variant="secondary" className="gap-2">
                          <Plus className="h-4 w-4" />
                          Create Collection
                        </Button>
                      </Link>
                    </div>
                  ) : shownCollections.length === 0 ? (
                    <p className="py-8 text-center text-muted-foreground">
                      No collection matches your search.
                    </p>
                  ) : (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {shownCollections.map((collection) => (
                        <CollectionCard
                          key={collection.id}
                          collection={collection}
                          showOwner={false}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* Plan Info */}
          <div className="mt-12 rounded-lg border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Current Plan:{" "}
                  <span className="capitalize">
                    {isPremium ? "Premium" : "Free"}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {!isPremium
                    ? "Premium adds AI insights, the Kickstart wizard, semantic search, GitHub sync and team workspaces."
                    : "You have access to all premium features"}
                </p>
              </div>
              {!isPremium && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPlanUpsell(true)}
                >
                  See what Premium includes
                </Button>
              )}
            </div>
          </div>

          <UpsellModal open={showPlanUpsell} onOpenChange={setShowPlanUpsell} />
        </div>
      </main>

      <Footer />

      <BulkActionBar
        count={selected.size}
        onClear={clearSelection}
        onAddToCollection={() => setBulkAddOpen(true)}
        onSyncMenerio={hasMenerio ? handleBulkSyncMenerio : undefined}
        onDelete={handleBulkDelete}
        deleting={bulkDeleting}
        syncing={bulkSyncing}
      />

      <BulkAddToCollectionModal
        open={bulkAddOpen}
        onOpenChange={setBulkAddOpen}
        items={selectedItems}
        onDone={exitSelectMode}
      />

      {/* GitHub Sync Success Dialog */}
      <Dialog
        open={syncSuccessDialogOpen}
        onOpenChange={setSyncSuccessDialogOpen}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-success" />
              Sync Successful
            </DialogTitle>
            <DialogDescription>
              Your {isTeamWorkspace ? "team" : "library"} has been successfully
              synced to GitHub.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              onClick={() => setSyncSuccessDialogOpen(false)}
            >
              Close
            </Button>
            <Button onClick={handleOpenGithub} className="gap-2">
              <Github className="h-4 w-4" />
              Open GitHub
              <ExternalLink className="h-3 w-3" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
