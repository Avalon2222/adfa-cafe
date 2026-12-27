import type { ReactNode } from "react";
import { StaffBar } from "@/components/staff/StaffBar";
import { StaffToast } from "@/components/staff/StaffToast";
import "@/components/staff/staff.css";

export default function StaffLayout({ children }: { children: ReactNode }) {
  return (
    <div className="staff">
      <StaffBar />
      <main className="staff-main">{children}</main>
      <StaffToast />
    </div>
  );
}
