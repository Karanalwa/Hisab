"use client";
import { Toast, useToast } from "@/components/ui";

export default function PublicBar() {
  const [toast, showToast] = useToast();

  async function copyLink() {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      showToast("Invoice link copied.");
    } catch {
      showToast("Could not copy automatically — copy the address from your browser.", "err");
    }
  }

  return (
    <>
      <div className="no-print" style={{ display: "flex", justifyContent: "center", gap: 10, flexWrap: "wrap", margin: "18px 0" }}>
        <button className="btn btn-primary" onClick={() => window.print()}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
          Save as PDF
        </button>
        <button className="btn" onClick={copyLink}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          Copy link
        </button>
      </div>
      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}
