export type Group = {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  level?: string;
  category?: string;
  responsibleArcherId?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
};