import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  ReactNode,
} from "react";
import sessionStorageKeys from "@/lib/sessionStorageKeys.json";
import { safeStorage } from "@/lib/safeStorage";
import { useAuthContext } from "@/contexts/AuthContext";
import { useUserTeams } from "@/hooks/useTeams";
import type { TeamWithRole } from "@/types/team";

interface WorkspaceContextType {
  currentWorkspace: string; // Personal workspace or team ID
  currentTeam: TeamWithRole | null;
  teams: TeamWithRole[];
  isLoading: boolean;
  switchWorkspace: (workspaceId: string) => void;
  isTeamWorkspace: boolean;
  canManageTeam: boolean; // owner or admin
  canPublish: boolean; // owner or admin only
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(
  undefined,
);

const { PERSONAL_WORKSPACE, WORKSPACE_STORAGE_KEY } = sessionStorageKeys;
const NO_TEAMS: TeamWithRole[] = [];

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuthContext();
  const { data: teamsData, isLoading, isSuccess: teamsLoaded } = useUserTeams();
  // A stable empty list while loading: a fresh [] each render would defeat the
  // memoised context value below.
  const teams = teamsData ?? NO_TEAMS;
  // The user id seen on the previous render, so a real logout (a user that
  // WAS there and is now gone) can be told apart from the first render, when
  // auth has not resolved yet and `user` is null for everyone.
  const previousUserIdRef = useRef<string | null>(null);
  const [currentWorkspace, setCurrentWorkspace] = useState(PERSONAL_WORKSPACE);

  // Load saved workspace on mount
  useEffect(() => {
    const saved = safeStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (saved && saved !== PERSONAL_WORKSPACE) {
      setCurrentWorkspace(saved);
    }
  }, []);

  // Validate workspace once the signed-in user's teams are known. Before auth
  // resolves, useUserTeams answers [] for a null user, which used to look like
  // "the saved team no longer exists" and wiped the saved workspace on every
  // page load. Known means loaded: a failed load also leaves the list empty,
  // and until 2026-10-07 that reset a saved team workspace to personal and
  // saved the reset, so one network hiccup lost the choice for good.
  useEffect(() => {
    if (authLoading || !user || !teamsLoaded) return;
    if (currentWorkspace !== PERSONAL_WORKSPACE) {
      const teamExists = teams.some((t) => t.id === currentWorkspace);
      if (!teamExists) {
        setCurrentWorkspace(PERSONAL_WORKSPACE);
        safeStorage.setItem(WORKSPACE_STORAGE_KEY, PERSONAL_WORKSPACE);
      }
    }
  }, [teams, teamsLoaded, currentWorkspace, authLoading, user]);

  // Reset to personal on a real logout: a user that was there and is now gone.
  useEffect(() => {
    const previousUserId = previousUserIdRef.current;
    previousUserIdRef.current = user?.id ?? null;
    if (previousUserId && !user) {
      setCurrentWorkspace(PERSONAL_WORKSPACE);
      safeStorage.removeItem(WORKSPACE_STORAGE_KEY);
    }
  }, [user]);

  const switchWorkspace = useCallback((workspaceId: string) => {
    setCurrentWorkspace(workspaceId);
    safeStorage.setItem(WORKSPACE_STORAGE_KEY, workspaceId);
  }, []);

  const currentTeam =
    currentWorkspace === PERSONAL_WORKSPACE
      ? null
      : teams.find((t) => t.id === currentWorkspace) || null;

  const isTeamWorkspace = currentWorkspace !== PERSONAL_WORKSPACE;
  const canManageTeam =
    currentTeam?.role === "owner" || currentTeam?.role === "admin";
  const canPublish =
    currentTeam?.role === "owner" || currentTeam?.role === "admin";

  // Memoised so the many useWorkspace() consumers re-render only when the
  // workspace really changes, not on every render of this provider.
  const value = useMemo<WorkspaceContextType>(
    () => ({
      currentWorkspace,
      currentTeam,
      teams,
      isLoading,
      switchWorkspace,
      isTeamWorkspace,
      canManageTeam,
      canPublish,
    }),
    [
      currentWorkspace,
      currentTeam,
      teams,
      isLoading,
      switchWorkspace,
      isTeamWorkspace,
      canManageTeam,
      canPublish,
    ],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (context === undefined) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }
  return context;
}
