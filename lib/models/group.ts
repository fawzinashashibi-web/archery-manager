export type Group = {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  level?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
};