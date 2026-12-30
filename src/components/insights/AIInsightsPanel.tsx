import { useState } from "react";
import { Link } from "@/lib/router-compat";
import {
  ChevronRight,
  ChevronLeft,
  RefreshCw,
  Sparkles,
  Lock,
  Crown,
} from "lucide-react";
import { UserMarkdown } from "@/components/markdown/UserMarkdown";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useAIInsights } from "@/hooks/useAIInsights";
import { useAuthContext } from "@/contexts/AuthContext";
import { useAICreditsGate } from "@/hooks/useAICreditsGate";
import { usePremiumCheck } from "@/components/premium/usePremiumCheck";
import { canWriteInsights } from "./insightsAccess";

type ItemType = "prompt" | "skill" | "workflow" | "prompt_kit";

interface AIInsightsPanelProps {
  itemType: ItemType;
  itemId: string;
  teamId?: string | null;
  /** Whether the viewer owns the item. Writing an insights row is owner,
   *  team-member or admin only under row-level security, so the control that
   *  generates or refreshes one is hidden for everyone else. Without it a
   *  visitor spent credits on a call whose result the database then refused.
   *  Undefined keeps the old behaviour. */
  isOwner?: boolean;
}

export function AIInsightsPanel({
  itemType,
  itemId,
  teamId,
  isOwner,
}: AIInsightsPanelProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [openedByUser, setOpenedByUser] = useState(false);
  const { user } = useAuthContext();
  const {
    insights,
    loading,
    generating,
    error,
    generateInsights,
    refreshInsights,
    hasInsights,
  } = useAIInsights(itemType, itemId);
  const { checkCredits } = useAICreditsGate();

  // Premium is granted through user_roles, which is what usePremiumCheck reads.
  const { isPremium } = usePremiumCheck();

  // Gated generate/refresh functions
  const handleGenerate = () => {
    if (!checkCredits()) return;
    generateInsights();
  };

  const handleRefresh = () => {
    if (!checkCredits()) return;
    refreshInsights();
  };

  const canWrite = canWriteInsights(isOwner);
  const itemLabel = itemType === "prompt_kit" ? "prompt kit" : itemType;

  // Don't render anything for anonymous users
  if (!user) {
    return null;
  }

  const openPanel = () => {
    setIsOpen(true);
    setOpenedByUser(true);
  };

  const tabIcons = (
    <>
      <ChevronLeft className="h-4 w-4" />
      {isPremium ? (
        <Sparkles className="h-4 w-4" />
      ) : (
        <Lock className="h-4 w-4" />
      )}
    </>
  );

  // From md up: the tab floats at the right edge of the screen, as it always has.
  const desktopTab = (
    <Button
      variant="outline"
      size="sm"
      onClick={openPanel}
      aria-label="Open AI Insights"
      className="fixed right-0 top-1/2 -translate-y-1/2 rounded-l-lg rounded-r-none border-r-0 z-40 hidden md:inline-flex"
    >
      {tabIcons}
    </Button>
  );

  // Below md a floating tab sat over the right edge of the text (issue #40).
  // There the tab gets a narrow column of its own beside the page's <main>
  // (this component is <main>'s sibling in the detail pages' flex row), so the
  // text wraps before it instead of running under it. The column eats into the
  // page's own right padding (-ml-2), and the tab sticks to the middle of the
  // screen only inside that row, so it never reaches the header or the footer.
  const mobileTab = (
    <div className="md:hidden relative -ml-2 w-9 shrink-0">
      <Button
        variant="outline"
        onClick={openPanel}
        aria-label="Open AI Insights"
        className="sticky top-[50vh] -translate-y-1/2 h-auto w-9 flex-col gap-1.5 px-0 py-2.5 rounded-l-lg rounded-r-none border-r-0"
      >
        {tabIcons}
      </Button>
    </div>
  );

  const close = () => {
    setIsOpen(false);
    setOpenedByUser(false);
  };

  // Below md the open panel is a full-screen overlay, so there it appears only
  // after a tap on the tab; open by default, it covered every detail page.
  const panelClass = cn(
    "fixed inset-y-0 right-0 z-50 w-full max-w-sm shadow-xl md:static md:z-auto md:w-80 md:max-w-none md:shadow-none border-l bg-card flex flex-col h-full",
    !openedByUser && "hidden md:flex",
  );
  const mobileTabUnlessOpen = openedByUser ? null : mobileTab;

  // Closed: the tab alone, in the form that fits the screen width.
  if (!isOpen)
    return (
      <>
        {mobileTab}
        {desktopTab}
      </>
    );

  // Locked state for free users
  if (!isPremium) {
    return (
      <>
        {mobileTabUnlessOpen}
        <div className={panelClass}>
          {/* Header */}
          <div className="p-4 border-b flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-muted-foreground" />
              <h3 className="font-semibold text-sm">AI Insights</h3>
              <Badge variant="secondary" className="text-xs gap-1">
                <Crown className="h-3 w-3" />
                Premium
              </Badge>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={close}
              aria-label="Close insights"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>

          {/* Locked Content */}
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
              <Lock className="h-8 w-8 text-primary" />
            </div>
            <h4 className="font-semibold text-foreground mb-2">
              Premium Feature
            </h4>
            <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
              AI Insights is a Premium feature. Contact support to learn more.
            </p>
            <a href="mailto:support@querino.ai">
              <Button variant="outline" className="gap-2">
                Contact Support
              </Button>
            </a>
          </div>
        </div>
      </>
    );
  }

  // Full access for premium/team users
  return (
    <>
      {mobileTabUnlessOpen}
      <div className={panelClass}>
        {/* Header */}
        <div className="p-4 border-b flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" />
            <h3 className="font-semibold text-sm">AI Insights</h3>
          </div>
          <div className="flex items-center gap-1">
            {canWrite && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={hasInsights ? handleRefresh : handleGenerate}
                disabled={generating}
                aria-label={
                  hasInsights ? "Refresh insights" : "Generate insights"
                }
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", generating && "animate-spin")}
                />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={close}
              aria-label="Close insights"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-4 space-y-4">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ) : !hasInsights ? (
            <div className="p-6 text-center">
              <Sparkles className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
              {canWrite ? (
                <>
                  <p className="text-sm text-muted-foreground mb-4">
                    Generate AI-powered insights for this {itemLabel}
                  </p>
                  <Button
                    onClick={handleGenerate}
                    disabled={generating}
                    size="sm"
                  >
                    {generating ? (
                      <>
                        <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-4 w-4 mr-2" />
                        Generate Insights
                      </>
                    )}
                  </Button>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No insights yet for this {itemLabel}. Its author can generate
                  them.
                </p>
              )}
              {error && (
                <p className="text-xs text-destructive mt-3">{error}</p>
              )}
            </div>
          ) : (
            <ScrollArea className="h-full">
              <div className="p-4">
                {insights?.summary ? (
                  <div className="text-sm space-y-3 [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-foreground [&_h1]:mt-4 [&_h1]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-foreground [&_h2]:mt-3 [&_h2]:mb-2 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-foreground [&_h3]:mt-2 [&_h3]:mb-1 [&_p]:text-muted-foreground [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-muted-foreground [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:text-muted-foreground [&_li]:my-1 [&_strong]:text-foreground [&_strong]:font-medium [&_code]:text-primary [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-xs">
                    <UserMarkdown>{insights.summary}</UserMarkdown>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground italic">
                    No insights available
                  </p>
                )}
              </div>
            </ScrollArea>
          )}

          {generating && hasInsights && (
            <div className="p-4 text-center">
              <RefreshCw className="h-6 w-6 mx-auto animate-spin text-primary mb-2" />
              <p className="text-xs text-muted-foreground">
                Refreshing insights...
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
