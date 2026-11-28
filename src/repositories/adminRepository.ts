import { apiRequest } from '../lib/apiClient';
import { AdminStats, DriverApprovalStatus, DriverProfile, UserProfile } from '../types/domain';

export const adminRepository = {
  async getStats(): Promise<AdminStats> {
    return apiRequest<AdminStats>('/api/v1/admin/stats', { method: 'GET' });
  },

  async listDrivers(params: { approvalStatus?: DriverApprovalStatus | ''; search?: string; page?: number; limit?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.approvalStatus) qs.set('approvalStatus', params.approvalStatus);
    if (params.search) qs.set('search', params.search);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    return apiRequest<{ items: DriverProfile[]; total: number; page: number; limit: number }>(
      `/api/v1/admin/drivers?${qs.toString()}`,
      { method: 'GET' }
    );
  },

  async listPassengers(params: { search?: string; page?: number; limit?: number } = {}) {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    return apiRequest<{ items: UserProfile[]; total: number; page: number; limit: number }>(
      `/api/v1/admin/passengers?${qs.toString()}`,
      { method: 'GET' }
    );
  },

  async setDriverApproval(driverId: string, approvalStatus: DriverApprovalStatus) {
    return apiRequest<{ driver: DriverProfile }>(
      `/api/v1/admin/drivers/${encodeURIComponent(driverId)}/approval`,
      {
        method: 'PATCH',
        body: JSON.stringify({ approvalStatus }),
      }
    );
  },
};
