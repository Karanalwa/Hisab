import { isMissingTableError } from "@/lib/fetchAll";

/**
 * Banner shown when a page's DB query fails, instead of silently rendering
 * an empty state ("No invoices yet") that looks like data loss.
 */
export default function DbError({
  error,
  what,
}: {
  error: { message: string } | null | undefined;
  what: string;
}) {
  if (!error) return null;
  const missing = isMissingTableError(error);
  return (
    <div
      role="alert"
      className="card"
      style={{
        padding: "14px 18px",
        marginBottom: 18,
        background: "var(--red-soft)",
        borderColor: "var(--red)",
      }}
    >
      <div style={{ fontWeight: 800, color: "var(--red)", fontSize: 14, marginBottom: 4 }}>
        {missing
          ? `${what} table missing — run the latest database migration`
          : `Could not load ${what.toLowerCase()}`}
      </div>
      <p style={{ fontSize: 13, color: "var(--txt)" }}>
        {missing
          ? "This part of the database has not been set up yet. Ask your admin to run the pending Supabase migration, then refresh."
          : "Something went wrong while loading. Please refresh; if it keeps happening, contact support."}
      </p>
      <p style={{ fontSize: 12, color: "var(--mut)", marginTop: 6, wordBreak: "break-word" }}>
        {error.message}
      </p>
    </div>
  );
}
