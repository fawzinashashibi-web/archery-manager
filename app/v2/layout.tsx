import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Archery Manager V2 — Portail",
  description: "Le portail Archery Manager : fédérations, organisations, archers et visiteurs.",
};

export default function V2Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
