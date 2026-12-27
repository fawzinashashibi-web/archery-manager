
export type OrganizationFederationAffiliation = {
  id: string;

  organizationId: string;

  federationId: string;

  startDate?: string;
  endDate?: string;

  status: "active" | "inactive" | "ended";

  createdAt: string;
  updatedAt?: string;
};
