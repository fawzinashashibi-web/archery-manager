
export type Membership = {
  id: string;

  archerProfileId: string;

  organizationId: string;

  startDate?: string;
  endDate?: string;

  season?: string;

  status: "active" | "inactive" | "ended";

  createdAt: string;
  updatedAt?: string;
};
