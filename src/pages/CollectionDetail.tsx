import { useState, useMemo } from "react";
import { useParams, useNavigate, Link } from "@/lib/router-compat";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ArrowLeft,
  Loader2,
  Pencil,
  Copy,
  Globe,
  Lock,
  FileText,
  BookOpen,
  Workflow,
  Package,
  Trash2,
} from "lucide-react";
import { useAuthContext } from "@/contexts/AuthContext";
import {
  useCollection,
  useCollectionItems,
  useCreateCollection,
  useAddItemsToCollection,
  useRemoveFromCollection,
  useCollectionItemDetails,
} from "@/hooks/useCollections";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { toast } from "sonner";
import { CommentsSection } from "@/components/comments";
import { itemTypeLabel } from "@/components/activity/activityLabels";
import type { CollectionWithOwner } from "@/types/collection";

// A collection holds prompts, skills, workflows and prompt kits. They are different
// types, but this view reads only the fields all four share. Naming that shape stops
// `data` being inferred as null-only, which is what made every read of it an error.
type CollectionItemData =
  { id: string; title: string; description: string | null } | null | undefined;

/** Shown while the collection loads, and while a signed-in visitor's private collection is asked for again. */
export function CollectionDetailSkeleton() {
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </main>
      <Footer />
    </div>
  );
}

/** The route's not-found view: an unknown or malformed collection address (HTTP 404). */
export function CollectionNotFound() {
  const navigate = useNavigate();
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 flex flex-col items-center justify-center gap-4">
        <h1 className="text-2xl font-bold">Collection not found</h1>
        <p className="text-muted-foreground">
          This collection does not exist, or it is private.
        </p>
        <Button onClick={() => navigate("/collections")}>
          Back to Collections
        </Button>
      </main>
      <Footer />
    </div>
  );
}

export default function CollectionDetail({
  initial,
}: {
  /** The route loader's row, which the page shows from its first render. */
  initial?: CollectionWithOwner;
}) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthContext();
  const [activeFilter, setActiveFilter] = useState<string>("all");

  const { data: collection, isLoading: loadingCollection } = useCollection(
    id || "",
    initial,
  );
  const { data: items, isLoading: loadingItems } = useCollectionItems(id || "");
  // Items are resolved by id, whatever their visibility. Looking them up in the
  // public catalogue hooks showed the owner's private items as "Unknown item".
  const { data: itemDetails, isPending: loadingDetails } =
    useCollectionItemDetails(items);
  // Neither the numbers nor the cards are known before both answers are in:
  // until then the page said "All Items (0)", then named every item "Unknown".
  const loadingList =
    loadingItems || (loadingDetails && !!items && items.length > 0);

  const createCollection = useCreateCollection();
  const addItemsToCollection = useAddItemsToCollection();
  const removeFromCollection = useRemoveFromCollection();
  // Busy for the whole clone (create, then add the items), not only while the
  // collection row is created: a second click in between cloned twice.
  const [cloning, setCloning] = useState(false);

  const isOwner = user?.id === collection?.owner_id;

  // Get full item data
  const itemsWithData = useMemo(() => {
    return (
      items?.map((item) => {
        const data: CollectionItemData =
          itemDetails?.[`${item.item_type}:${item.item_id}`] ?? null;
        return { ...item, data };
      }) || []
    );
  }, [items, itemDetails]);

  // Filter items by type
  const filteredItems = useMemo(() => {
    if (activeFilter === "all") return itemsWithData;
    return itemsWithData.filter((item) => item.item_type === activeFilter);
  }, [itemsWithData, activeFilter]);

  // Count items by type
  const itemCounts = useMemo(() => {
    const counts = { prompt: 0, skill: 0, workflow: 0, prompt_kit: 0 };
    itemsWithData.forEach((item) => {
      if (item.item_type in counts) {
        counts[item.item_type as keyof typeof counts]++;
      }
    });
    return counts;
  }, [itemsWithData]);

  const handleCloneCollection = async () => {
    if (cloning) return;
    if (!user || !collection || !items) {
      toast.error("Please sign in to clone this collection");
      return;
    }

    setCloning(true);
    try {
      const newCollection = await createCollection.mutateAsync({
        title: `Copy of ${collection.title}`,
        description: collection.description || undefined,
        is_public: false,
        owner_id: user.id,
      });

      // Add all items to the new collection in one insert, in their order.
      await addItemsToCollection.mutateAsync({
        collectionId: newCollection.id,
        items: items.map((item) => ({
          item_type: item.item_type,
          item_id: item.item_id,
        })),
      });

      toast.success("Collection cloned to your library!");
      navigate(`/collections/${newCollection.id}/edit`);
    } catch (error) {
      console.error("Error cloning collection:", error);
      toast.error("Failed to clone collection");
    } finally {
      setCloning(false);
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!id) return;

    try {
      await removeFromCollection.mutateAsync({
        collectionId: id,
        itemId: itemId,
      });
    } catch (error) {
      console.error("Error removing item:", error);
    }
  };

  // Only the collection row decides the page: it comes from the route loader,
  // so the server renders the heading. The items load in the browser and have
  // their own spinner below; waiting for them here sent crawlers a spinner.
  if (loadingCollection) {
    return <CollectionDetailSkeleton />;
  }

  // Deleted or made private while the page was open.
  if (!collection) {
    return <CollectionNotFound />;
  }

  // A profile page exists only for a named owner; an unnamed one gets no link.
  const ownerDisplayName = collection.owner?.display_name || null;
  const ownerName = ownerDisplayName || "Anonymous";
  const ownerInitial = ownerName.charAt(0).toUpperCase();
  const ownerBlock = (
    <>
      <Avatar className="h-8 w-8">
        <AvatarImage src={collection.owner?.avatar_url || undefined} />
        <AvatarFallback>{ownerInitial}</AvatarFallback>
      </Avatar>
      <span className="text-sm text-muted-foreground">by {ownerName}</span>
    </>
  );

  const getItemIcon = (type: string) => {
    switch (type) {
      case "prompt":
        return <FileText className="h-4 w-4" />;
      case "skill":
        return <BookOpen className="h-4 w-4" />;
      case "workflow":
        return <Workflow className="h-4 w-4" />;
      case "prompt_kit":
        return <Package className="h-4 w-4" />;
      default:
        return null;
    }
  };

  const getItemLink = (item: any) => {
    switch (item.item_type) {
      case "prompt":
        return `/prompts/${item.data?.slug || item.item_id}`;
      case "skill":
        return `/skills/${item.data?.slug || item.item_id}`;
      case "workflow":
        return `/workflows/${item.data?.slug || item.item_id}`;
      case "prompt_kit":
        return `/prompt-kits/${item.data?.slug || item.item_id}`;
      default:
        return "#";
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
        <Button
          variant="ghost"
          className="mb-6"
          onClick={() => navigate("/collections")}
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Collections
        </Button>

        {/* Header */}
        <div className="mb-8">
          <div className="flex flex-col items-start gap-4 mb-4 sm:flex-row sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-2">
                <h1 className="min-w-0 break-words text-3xl font-bold">
                  {collection.title}
                </h1>
                {collection.is_public ? (
                  <Globe className="h-5 w-5 text-muted-foreground" />
                ) : (
                  <Lock className="h-5 w-5 text-muted-foreground" />
                )}
              </div>

              {collection.description && (
                <p className="break-words text-muted-foreground">
                  {collection.description}
                </p>
              )}
            </div>

            <div className="flex gap-2">
              {isOwner ? (
                <Button asChild>
                  <Link to={`/collections/${collection.id}/edit`}>
                    <Pencil className="h-4 w-4 mr-2" />
                    Edit
                  </Link>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={handleCloneCollection}
                  disabled={cloning || loadingItems}
                >
                  {cloning ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Copy className="h-4 w-4 mr-2" />
                  )}
                  Clone Collection
                </Button>
              )}
            </div>
          </div>

          {/* Owner info */}
          {ownerDisplayName ? (
            <Link
              to={`/u/${encodeURIComponent(ownerDisplayName)}`}
              className="inline-flex items-center gap-2 hover:opacity-80"
            >
              {ownerBlock}
            </Link>
          ) : (
            <span className="inline-flex items-center gap-2">{ownerBlock}</span>
          )}
        </div>

        {/* Filter Tabs */}
        <Tabs
          value={activeFilter}
          onValueChange={setActiveFilter}
          className="mb-6"
        >
          {/* Five filters with icons are wider than a phone; they wrap. */}
          <TabsList className="h-auto flex-wrap justify-start">
            <TabsTrigger value="all" className="gap-2">
              All
              {!loadingList && (
                <Badge variant="secondary" className="h-5 px-1.5">
                  {itemsWithData.length}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="prompt" className="gap-2">
              <FileText className="h-3.5 w-3.5" />
              Prompts
              {itemCounts.prompt > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5">
                  {itemCounts.prompt}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="skill" className="gap-2">
              <BookOpen className="h-3.5 w-3.5" />
              Skills
              {itemCounts.skill > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5">
                  {itemCounts.skill}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="workflow" className="gap-2">
              <Workflow className="h-3.5 w-3.5" />
              Workflows
              {itemCounts.workflow > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5">
                  {itemCounts.workflow}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="prompt_kit" className="gap-2">
              <Package className="h-3.5 w-3.5" />
              Prompt Kits
              {itemCounts.prompt_kit > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5">
                  {itemCounts.prompt_kit}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Items */}
        <div className="space-y-3">
          <h2 className="text-lg font-semibold">
            {activeFilter === "all"
              ? "All Items"
              : (() => {
                  const label = itemTypeLabel(activeFilter);
                  return `${label.charAt(0).toUpperCase() + label.slice(1)}s`;
                })()}
            {!loadingList && ` (${filteredItems.length})`}
          </h2>

          {loadingList ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : filteredItems.length > 0 ? (
            <div className="space-y-2">
              {filteredItems.map((item) => (
                <Card
                  key={item.id}
                  className="hover:shadow-md transition-shadow"
                >
                  <CardContent className="p-4">
                    <div className="flex items-center gap-3">
                      <Link
                        to={getItemLink(item)}
                        className="flex items-center gap-3 flex-1 min-w-0"
                      >
                        <div className="p-2 bg-muted rounded">
                          {getItemIcon(item.item_type)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2">
                            <span className="min-w-0 break-words font-medium">
                              {item.data?.title ||
                                (itemDetails
                                  ? "No longer available"
                                  : "Could not load this item")}
                            </span>
                            <Badge
                              variant="outline"
                              className="text-xs capitalize"
                            >
                              {itemTypeLabel(item.item_type)}
                            </Badge>
                          </div>
                          {item.data?.description && (
                            <p className="line-clamp-3 break-words text-sm text-muted-foreground">
                              {item.data.description}
                            </p>
                          )}
                        </div>
                      </Link>
                      {isOwner && (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={removeFromCollection.isPending}
                              className="text-muted-foreground hover:text-destructive"
                              aria-label={`Remove ${item.data?.title || "item"} from collection`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>
                                Remove from collection?
                              </AlertDialogTitle>
                              <AlertDialogDescription>
                                &ldquo;{item.data?.title || "This item"}&rdquo;
                                will be removed from this collection. The item
                                itself is not deleted.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => handleRemoveItem(item.id)}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                Remove
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card>
              <CardContent className="py-12 text-center">
                <p className="text-muted-foreground">
                  {activeFilter === "all"
                    ? "This collection is empty"
                    : `No ${itemTypeLabel(activeFilter)}s in this collection`}
                </p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Comments & Discussion */}
        <div className="mt-8">
          <CommentsSection
            itemType="collection"
            itemId={collection.id}
            teamId={(collection as any).team_id}
            isPublic={collection.is_public}
          />
        </div>
      </main>

      <Footer />
    </div>
  );
}
