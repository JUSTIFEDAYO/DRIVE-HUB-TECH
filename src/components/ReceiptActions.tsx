"use client";

export function ReceiptActions() {
  return (
    <button
      type="button"
      className="primary-button no-print"
      onClick={() => window.print()}
    >
      Print Receipt
    </button>
  );
}
