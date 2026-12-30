import { useState, useEffect } from "react";
import { useNavigate } from "@/lib/router-compat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { ArrowLeft, Loader2 } from "lucide-react";
import { useAuthContext } from "@/contexts/AuthContext";
import { useCreateCollection } from "@/hooks/useCollections";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";

export default function CollectionNew() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuthContext();
  const createCollection = useCreateCollection();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);

  // Redirect if not authenticated. This runs from an effect: navigating in
  // the render body updates the router while React is still rendering.
  const notSignedIn = !authLoading && !user;

  useEffect(() => {
    if (notSignedIn) navigate("/auth?redirect=/collections/new");
  }, [notSignedIn, navigate]);

  // Leave-page warning once the user has typed something. The empty form of
  // the first render is the baseline.
  const { markSaved } = useUnsavedChanges({
    data: { title, description, isPublic },
    isSaving: createCollection.isPending,
    onSave: () => undefined,
    enableShortcut: false,
  });
  useEffect(() => {
    markSaved();
  }, [markSaved]);
  // After a create, navigate only once the guard has seen the clean state:
  // the hook reads "dirty" from a ref it updates in an effect, so navigating
  // in the same tick as markSaved() would still raise the leave prompt.
  const [createdPath, setCreatedPath] = useState<string | null>(null);
  useEffect(() => {
    if (createdPath) navigate(createdPath);
  }, [createdPath, navigate]);

  // The server cannot know who is asking, so until the session is known the page shows no form:
  // a signed-out visitor used to read the creation form before being sent to sign in.
  if (authLoading || notSignedIn) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <Header />
        <main className="flex flex-1 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </main>
        <Footer />
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !user || createCollection.isPending) return;

    try {
      const collection = await createCollection.mutateAsync({
        title: title.trim(),
        description: description.trim() || undefined,
        is_public: isPublic,
        owner_id: user.id,
      });
      markSaved();
      setCreatedPath(`/collections/${collection.id}/edit`);
    } catch (error) {
      console.error("Error creating collection:", error);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />

      <main className="flex-1 container mx-auto px-4 py-8 max-w-2xl">
        <Button
          variant="ghost"
          className="mb-6"
          onClick={() => navigate("/collections")}
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to Collections
        </Button>

        <Card>
          <CardHeader>
            <h1 className="text-xl font-semibold leading-none tracking-tight">
              Create New Collection
            </h1>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="title">Title *</Label>
                <Input
                  id="title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="My awesome collection"
                  required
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

              <Button
                type="submit"
                className="w-full"
                disabled={!title.trim() || createCollection.isPending}
              >
                {createCollection.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Creating...
                  </>
                ) : (
                  "Create Collection"
                )}
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>

      <Footer />
    </div>
  );
}
