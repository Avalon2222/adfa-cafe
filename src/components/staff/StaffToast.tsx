"use client";

import { useUi } from "@/lib/ui";

export function StaffToast() {
  const ui = useUi();
  return ui.toast ? (
    <div className="toast" role="status" data-tone={ui.toast.tone} key={ui.toast.id}>
      {ui.toast.text}
    </div>
  ) : null;
}
