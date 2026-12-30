import { supabase } from "@/integrations/supabase/client";

/**
 * Saves the GitHub token a person (or, with a team, that person for the team)
 * syncs with. The database moves the value into its vault and never gives it
 * back, so no browser may read the column.
 *
 * Not an upsert: ON CONFLICT DO UPDATE has to read the column it writes, which
 * is refused, and its insert trigger empties the value before the update sees
 * it. Every save failed from 2026-08-21 to 2026-12-30.
 */
export async function saveGithubToken(
  userId: string,
  teamId: string | null,
  token: string,
): Promise<void> {
  const own = supabase
    .from("user_credentials")
    .select("id")
    .eq("user_id", userId)
    .eq("credential_type", "github_token");
  const { data: rows, error: readError } = await (teamId
    ? own.eq("team_id", teamId)
    : own.is("team_id", null));
  if (readError) throw readError;

  const { error } = rows.length
    ? await supabase
        .from("user_credentials")
        .update({ credential_value: token })
        .in(
          "id",
          rows.map((row) => row.id),
        )
    : await supabase.from("user_credentials").insert({
        user_id: userId,
        credential_type: "github_token",
        credential_value: token,
        team_id: teamId,
      });
  if (error) throw error;
}
