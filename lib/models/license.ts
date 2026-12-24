
export type License = {
  id: string;

  membershipId: string;

  federationId: string;

  number: string;

  season?: string;

  startDate?: string;
  endDate?: string;

  status: "active" | "inactive" | "expired";

  createdAt: string;
  updatedAt?: string;
};
