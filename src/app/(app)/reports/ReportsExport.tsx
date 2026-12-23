"use client";
import { useState, useRef } from "react";
import type { ReportInvoice } from "./reportData";
import type { CreditNoteRow } from "@/lib/fetchAll";

export type ReportSummary = {
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  creditTotal: number;
  creditTaxable: number;
  creditCgst: number;
  creditSgst: number;
  creditIgst: number;
  netTaxable: number;
  netCgst: number;
  netSgst: number;
  netIgst: number;
  netTotal: number;
  collected: number;
  expensesTotal: number;
};

const r2 = (n: number) => Math.round((n || 0) * 100) / 100;

export default function ReportsExport({
  invoices,
  creditNotes,
  summary,
  from,
  to,
}: {
  invoices: ReportInvoice[];
  creditNotes: CreditNoteRow[];
  summary: ReportSummary;
  from: string;
  to: string;
}) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false); // synchronous double-submit guard (state updates are async)
  const [err, setErr] = useState("");

  async function exportExcel() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr("");
    try {
      // Loaded on click only — xlsx is heavy and most visits never export.
      const XLSX = await import("xlsx");
      const rows: Record<string, string | number>[] = invoices.map((i) => ({
        "Invoice No": i.no,
        Date: i.date,
        Customer: i.customer_name,
        GSTIN: i.customer_gstin || "",
        State: i.customer_state || "",
        Taxable: r2(i.taxable),
        CGST: r2(i.cgst),
        SGST: r2(i.sgst),
        IGST: r2(i.igst),
        "Round Off": r2(i.round),
        Total: r2(i.total),
        Paid: r2(i.paid),
        Mode: i.pay_mode,
      }));
      rows.push({
        "Invoice No": "TOTAL (invoices)",
        Date: "", Customer: "", GSTIN: "", State: "",
        Taxable: r2(summary.taxable), CGST: r2(summary.cgst), SGST: r2(summary.sgst),
        IGST: r2(summary.igst), "Round Off": r2(summary.roundOff),
        Total: r2(summary.total), Paid: "", Mode: "",
      });
      for (const cn of creditNotes) {
        rows.push({
          "Invoice No": cn.no || "Credit note",
          Date: cn.date,
          Customer: cn.reason || "Return",
          GSTIN: "", State: "",
          Taxable: "", CGST: "", SGST: "", IGST: "", "Round Off": "",
          Total: r2(-(cn.total || 0)), Paid: "", Mode: "Credit Note",
        });
      }
      if (creditNotes.length) {
        rows.push({
          "Invoice No": "TOTAL (credit notes)",
          Date: "", Customer: "", GSTIN: "", State: "",
          Taxable: r2(-summary.creditTaxable), CGST: r2(-summary.creditCgst),
          SGST: r2(-summary.creditSgst), IGST: r2(-summary.creditIgst),
          "Round Off": "", Total: r2(-summary.creditTotal), Paid: "", Mode: "",
        });
      }
      rows.push({
        "Invoice No": "NET TOTAL",
        Date: "", Customer: "", GSTIN: "", State: "",
        Taxable: r2(summary.netTaxable), CGST: r2(summary.netCgst), SGST: r2(summary.netSgst),
        IGST: r2(summary.netIgst), "Round Off": r2(summary.roundOff),
        Total: r2(summary.netTotal), Paid: r2(summary.collected), Mode: "Collected in range",
      });
      rows.push({
        "Invoice No": "EXPENSES (in range)",
        Date: "", Customer: "", GSTIN: "", State: "",
        Taxable: "", CGST: "", SGST: "", IGST: "", "Round Off": "",
        Total: r2(summary.expensesTotal), Paid: "", Mode: "",
      });

      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Invoices");
      ws["!cols"] = [
        { wch: 20 }, { wch: 12 }, { wch: 22 }, { wch: 18 }, { wch: 14 },
        { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 },
        { wch: 12 }, { wch: 12 }, { wch: 18 },
      ];
      const fileName = `Hisab_Report_${from || "all"}_to_${to || "all"}.xlsx`;
      XLSX.writeFile(wb, fileName);
    } catch {
      setErr("Excel export failed. Please try again.");
    } finally {
      busyRef.current = false; setBusy(false);
    }
  }

  function openPrint() {
    const url = `/reports/print?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
    window.open(url, "_blank");
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-end" }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button className="btn" onClick={exportExcel} disabled={busy} aria-busy={busy}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ marginRight: 6 }} aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          {busy ? "Preparing…" : "Excel"}
        </button>
        <button className="btn" onClick={openPrint}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ marginRight: 6 }} aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
          Print / PDF
        </button>
      </div>
      {err && <p role="alert" style={{ color: "var(--red)", fontSize: 12.5, fontWeight: 600 }}>{err}</p>}
    </div>
  );
}
