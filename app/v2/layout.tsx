import type { Metadata } from "next";
import "./v2.css";
import ArcherDashboardReturn from "./archer-dashboard-return";

export const metadata: Metadata = {
  title: "Archery Manager V2 — Portail",
  description: "Le portail Archery Manager : fédérations, organisations, archers et visiteurs.",
};

export default function V2Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <ArcherDashboardReturn />
      {children}
    </>
  );
}
