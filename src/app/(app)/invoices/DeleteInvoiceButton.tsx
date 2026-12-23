"use client";
import { deleteInvoice } from "@/actions/invoices";
import { DeleteButton, Toast, useToast } from "@/components/ui";

export default function DeleteInvoiceButton({ id, no }: { id: string; no: string }) {
  const [toast, showToast] = useToast();
  return (
    <>
      <DeleteButton
        action={deleteInvoice}
        id={id}
        confirmText={
          `Delete invoice ${no}? Stock for its items will be restored and the invoice number will leave a gap in your GST series. ` +
          `Invoices with returns (credit notes) cannot be deleted. If goods came back, record a Return instead — that keeps your books correct. Delete anyway?`
        }
        onDone={() => showToast(`Invoice ${no} deleted.`)}
        onError={(m) => showToast(m, "err")}
      />
      <Toast msg={toast.msg} kind={toast.kind} />
    </>
  );
}
