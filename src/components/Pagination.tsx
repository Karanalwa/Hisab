import Link from "next/link";

/**
 * Server-rendered prev/next pagination. `params` are the current
 * searchParams to preserve (filters etc.); `page` is 1-based.
 */
export default function Pagination({
  basePath,
  page,
  pageSize,
  total,
  params = {},
}: {
  basePath: string;
  page: number;
  pageSize: number;
  total: number;
  params?: Record<string, string | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const href = (p: number) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    if (p > 1) qs.set("page", String(p));
    const s = qs.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav
      aria-label="Pagination"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        marginTop: 16,
      }}
    >
      <span style={{ fontSize: 13, color: "var(--mut)" }}>
        Showing {from}–{to} of {total}
      </span>
      <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
        {page > 1 ? (
          <Link href={href(page - 1)} className="btn btn-sm" style={{ textDecoration: "none" }}>
            ← Prev
          </Link>
        ) : (
          <span className="btn btn-sm" aria-disabled="true" style={{ opacity: 0.45 }}>
            ← Prev
          </span>
        )}
        <span style={{ fontSize: 13, color: "var(--mut)", fontWeight: 600 }}>
          Page {page} of {pages}
        </span>
        {page < pages ? (
          <Link href={href(page + 1)} className="btn btn-sm" style={{ textDecoration: "none" }}>
            Next →
          </Link>
        ) : (
          <span className="btn btn-sm" aria-disabled="true" style={{ opacity: 0.45 }}>
            Next →
          </span>
        )}
      </span>
    </nav>
  );
}
