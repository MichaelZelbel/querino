import { useState, useEffect } from "react";
import { useParams, useNavigate } from "@/lib/router-compat";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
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
import { EmptyState } from "@/components/ui/empty-state";
import {
  ArrowLeft,
  Loader2,
  Plus,
  Trash2,
  FileText,
  Code,
  Workflow,
  ArrowUp,
  ArrowDown,
  Save,
  Package,
} from "lucide-react";
import { useAuthContext } from "@/contexts/AuthContext";
import {
  useCollection,
  useCollectionItems,
  useUpdateCollection,
  useDeleteCollection,
  useAddToCollection,
  useRemoveFromCollection,
  useUpdateItemOrder,
  useCollectionItemDetails,
  useOwnItemsForPicker,
} from "@/hooks/useCollections";
import { itemTypeLabel } from "@/components/activity/activityLabels";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

// A collection holds prompts, skills, workflows and prompt kits. They are different
// types, but this view reads only the fields all four share. Naming that shape stops
// `data` being inferred as null-only, which is what made every read of it an error.
type CollectionItemData =
  { id: string; title: string; description: string | null } | null | undefined;

type PickerType = "prompt" | "skill" | "workflow" | "prompt_kit";

export default function CollectionEdit() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuthContext();

  const { data: collection, isLoading: loadingCollection } = useCollection(
    id || "",
  );
  const { data: items, isLoading: loadingItems } = useCollectionItems(id || "");
  // The picker lists the owner's own prompts, private ones included, by id and
  // title like the other types. useMyPrompts downloaded every column of every
  // own prompt (embedding included) to show their titles (2026-10-07).
  const { data: myPrompts } = useOwnItemsForPicker("prompt", user?.id);
  const { data: mySkills } = useOwnItemsForPicker("skill", user?.id);
  const { data: myWorkflows } = useOwnItemsForPicker("workflow", user?.id);
  // collection_items accepts prompt_kit (check constraint of migration
  // 20260916120000); the picker simply never offered it.
  const { data: myKits } = useOwnItemsForPicker("prompt_kit", user?.id);
  // Items already in the collection are resolved by id, whatever their
  // visibility; the public catalogue showed private ones as "Unknown".
  const { data: itemDetails } = useCollectionItemDetails(items);

  const updateCollection = useUpdateCollection();
  const deleteCollection = useDeleteCollection();
  const addToCollection = useAddToCollection();
  const removeFromCollection = useRemoveFromCollection();
  const updateItemOrder = useUpdateItemOrder();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [initialized, setInitialized] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [addItemType, setAddItemType] = useState<PickerType>("prompt");
  const [searchQuery, setSearchQuery] = useState("");

  // Initialize form when collection loads
  if (collection && !initialized) {
    setTitle(collection.title);
    setDescription(collection.description || "");
    setIsPublic(collection.is_public);
    setInitialized(true);
  }

  const handleSave = async () => {
    if (!id || !title.trim()) return;

    try {
      await updateCollection.mutateAsync({
        id,
        title: title.trim(),
        // null, not undefined: JSON drops undefined, so an emptied description
        // could never be cleared.
        description: description.trim() || null,
        is_public: isPublic,
      });
      markSaved();
    } catch {
      // The mutation hook already shows the error toast.
    }
  };

  // The leave-page warning and Ctrl+S every other editor has (2026-10-07):
  // a renamed collection used to be lost without a word on the way out.
  const { markSaved } = useUnsavedChanges({
    data: { title, description, isPublic },
    isSaving: updateCollection.isPending,
    onSave: handleSave,
  });

  useEffect(() => {
    if (initialized && collection) {
      markSaved({
        title: collection.title,
        description: collection.description || "",
        isPublic: collection.is_public,
      });
    }
    // Only the first load sets the baseline; later saves call markSaved.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialized]);

  // Authorization check. The redirect runs from an effect: navigating in the
  // render body updates the router while React is still rendering.
  const notAllowed =
    !authLoading && (!user || (collection && user.id !== collection.owner_id));

  useEffect(() => {
    if (notAllowed) navigate("/collections");
  }, [notAllowed, navigate]);

  if (notAllowed) {
    return null;
  }

  const handleDelete = async () => {
    if (!id) return;
    try {
      await deleteCollection.mutateAsync(id);
      markSaved();
      navigate("/collections");
    } catch {
      // The mutation hook already shows the error toast.
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!id) return;
    try {
      await removeFromCollection.mutateAsync({
        collectionId: id,
        itemId,
      });
    } catch {
      // The mutation hook already shows the error toast.
    }
  };

  // Get user's artefacts for adding
  const userPrompts = myPrompts || [];
  const userSkills = mySkills || [];
  const userWorkflows = myWorkflows || [];
  const userKits = myKits || [];

  const getAvailableItems = () => {
    const existingIds = new Set(items?.map((i) => i.item_id) || []);
    let available: any[] = [];

    if (addItemType === "prompt") {
      available = userPrompts.filter((p) => !existingIds.has(p.id));
    } else if (addItemType === "skill") {
      available = userSkills.filter((s) => !existingIds.has(s.id));
    } else if (addItemType === "prompt_kit") {
      available = userKits.filter((k) => !existingIds.has(k.id));
    } else {
      available = userWorkflows.filter((w) => !existingIds.has(w.id));
    }

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      available = available.filter((item) =>
        item.title.toLowerCase().includes(query),
      );
    }

    return available;
  };

  const handleAddItem = async (itemId: string) => {
    if (!id) return;
    try {
      await addToCollection.mutateAsync({
        collection_id: id,
        item_type: addItemType,
        item_id: itemId,
      });
    } catch {
      // The mutation hook already shows the error toast.
    }
  };

  // The list is ordered by sort_order. The grab handle that used to sit here had
  // no drag behaviour behind it, so reordering is done with explicit move
  // buttons. The whole run of sort_order values is rewritten, because rows saved
  // with the same value would otherwise keep an undefined order.
  const handleMoveItem = async (index: number, direction: -1 | 1) => {
    if (!id || !items) return;
    const target = index + direction;
    if (target < 0 || target >= items.length) return;

    const reordered = [...items];
    [reordered[index], reordered[target]] = [
      reordered[target],
      reordered[index],
    ];

    try {
      await updateItemOrder.mutateAsync({
        collectionId: id,
        items: reordered.map((item, position) => ({
          id: item.id,
          sort_order: position,
        })),
      });
    } catch {
      // The mutation hook already shows the error toast.
    }
  };

  // Get full item data
  const itemsWithData = items?.map((item) => {
    const data: CollectionItemData =
      itemDetails?.[`${item.item_type}:${item.item_id}`] ?? null;
    return { ...item, data };
  });

  const getItemIcon = (type: string) => {
    switch (type) {
      case "prompt":
        return <FileText className="h-4 w-4" />;
      case "skill":
        return <Code className="h-4 w-4" />;
      case "workflow":
        return <Workflow className="h-4 w-4" />;
      case "prompt_kit":
        return <Package className="h-4 w-4" />;
      default:
        return null;
    }
  };

  if (loadingCollection || loadingItems) {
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

  if (!collection) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        <main className="flex-1 flex flex-col items-center justify-center gap-4">
          <h1 className="text-2xl font-bold">Collection not found</h1>
          <Button onClick={() => navigate("/collections")}>
            Back to Collections
          </Button>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-4xl">
        <Button
          variant="ghost"
          className="mb-6"
          onClick={() => navigate(`/collections/${id}`)}
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Collection
        </Button>

        <h1 className="mb-6 text-3xl font-bold">Edit collection</h1>

        <div className="grid gap-6 md:grid-cols-2">
          {/* Settings */}
          <Card>
            <CardHeader>
              <CardTitle>Collection Settings</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="title">Title *</Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Collection title"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What's this collection about?"
                  rows={3}
                />
              </div>

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label htmlFor="public">Make Public</Label>
                  <p className="text-sm text-muted-foreground">
                    Public collections can be viewed by anyone
                  </p>
                </div>
                <Switch
                  id="public"
                  checked={isPublic}
                  onCheckedChange={setIsPublic}
                />
              </div>

              <div className="flex gap-2 pt-4">
                <Button
                  onClick={handleSave}
                  disabled={!title.trim() || updateCollection.isPending}
                  className="flex-1"
                >
                  {updateCollection.isPending ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  Save Changes
                </Button>

                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="destructive">
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete Collection?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This action cannot be undone. This will permanently
                        delete the collection and remove all items from it.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={handleDelete}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      >
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </CardContent>
          </Card>

          {/* Items */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Items ({itemsWithData?.length || 0})</CardTitle>
              <Button size="sm" onClick={() => setShowAddModal(true)}>
                <Plus className="h-4 w-4 mr-2" />
                Add Item
              </Button>
            </CardHeader>
            <CardContent>
              {itemsWithData && itemsWithData.length > 0 ? (
                <div className="space-y-2">
                  {itemsWithData.map((item, index) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 p-3 border rounded-lg"
                    >
                      <div className="flex flex-col">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 sm:h-5 sm:w-5"
                          onClick={() => handleMoveItem(index, -1)}
                          disabled={index === 0 || updateItemOrder.isPending}
                          aria-label={`Move ${item.data?.title || "item"} up`}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 sm:h-5 sm:w-5"
                          onClick={() => handleMoveItem(index, 1)}
                          disabled={
                            index === itemsWithData.length - 1 ||
                            updateItemOrder.isPending
                          }
                          aria-label={`Move ${item.data?.title || "item"} down`}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="p-2 bg-muted rounded">
                        {getItemIcon(item.item_type)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium truncate">
                            {item.data?.title ||
                              (itemDetails ? "No longer available" : "…")}
                          </span>
                          <Badge variant="outline" className="text-xs">
                            {itemTypeLabel(item.item_type)}
                          </Badge>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveItem(item.id)}
                        aria-label="Remove item from collection"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  variant="compact"
                  icon={FileText}
                  title="No items in this collection yet"
                  description="Add prompts, skills, workflows or prompt kits from your library to organise them here."
                  primaryAction={{
                    label: "Add item",
                    icon: Plus,
                    onClick: () => setShowAddModal(true),
                  }}
                  secondaryAction={{ label: "Open my library", to: "/library" }}
                />
              )}
            </CardContent>
          </Card>
        </div>
      </main>

      {/* Add Item Modal */}
      <Dialog open={showAddModal} onOpenChange={setShowAddModal}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add Item to Collection</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Type</Label>
              <Select
                value={addItemType}
                onValueChange={(v) => setAddItemType(v as PickerType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="prompt">Prompt</SelectItem>
                  <SelectItem value="skill">Skill</SelectItem>
                  <SelectItem value="workflow">Workflow</SelectItem>
                  <SelectItem value="prompt_kit">Prompt Kit</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Search</Label>
              <Input
                placeholder="Search your items..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <ScrollArea className="max-h-[300px]">
              <div className="space-y-2">
                {getAvailableItems().map((item) => (
                  <Button
                    key={item.id}
                    variant="ghost"
                    className="w-full justify-start gap-2"
                    onClick={() => {
                      handleAddItem(item.id);
                      setShowAddModal(false);
                      setSearchQuery("");
                    }}
                  >
                    {getItemIcon(addItemType)}
                    <span className="truncate">{item.title}</span>
                  </Button>
                ))}
                {getAvailableItems().length === 0 && (
                  <p className="text-center text-sm text-muted-foreground py-4">
                    No items available to add
                  </p>
                )}
              </div>
            </ScrollArea>
          </div>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
