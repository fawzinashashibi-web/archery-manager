
export type ArcherProfile = {
  id: string;

  personId: string;

  status: "active" | "inactive";

  createdAt: string;
  updatedAt?: string;
};
