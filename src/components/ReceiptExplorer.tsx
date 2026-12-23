"use client";
import { useState } from "react";
import Image from "next/image";

const steps = [
  { label: "Item", amount: "₹100.00", detail: "One item at its pre-tax price." },
  { label: "GST", amount: "₹18.00", detail: "On this local sale, CGST and SGST are ₹9 each." },
  { label: "Total", amount: "₹118.00", detail: "The item price plus GST, ready to collect." },
];

export default function ReceiptExplorer() {
  const [step, setStep] = useState(0);
  return (
    <figure className="receipt-explorer" aria-label="Explore a sample GST invoice">
      <figcaption>Sample GST invoice</figcaption>
      <div className="receipt-object" onPointerMove={event => {
        if (event.pointerType !== "mouse") return;
        const box = event.currentTarget.getBoundingClientRect();
        setStep(Math.max(0, Math.min(2, Math.floor(3 * (event.clientY - box.top) / box.height))));
      }}>
        <Image src={`/receipt-step-${step}.svg`} alt="A folded receipt with item, tax and total lines" width={336} height={304} priority />
      </div>
      <div className="receipt-tabs" role="group" aria-label="Invoice breakdown">
        {steps.map((s, i) => <button type="button" key={s.label} aria-pressed={step === i} onClick={() => setStep(i)}>{s.label}</button>)}
      </div>
      <div className="receipt-readout"><strong>{steps[step].amount}</strong><p>{steps[step].detail}</p></div>
    </figure>
  );
}
