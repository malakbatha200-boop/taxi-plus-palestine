import { apiRequest } from '../lib/apiClient';
import { Region, RegionType } from '../types/domain';

export interface RegionsResponse {
  items: Region[];
  total: number;
  page: number;
  limit: number;
  seededInFirestore: boolean;
}

export const regionRepository = {
  async listRegions(params: {
    search?: string;
    type?: RegionType | '';
    includeInactive?: boolean;
    page?: number;
    limit?: number;
  } = {}): Promise<RegionsResponse> {
    const qs = new URLSearchParams();
    if (params.search) qs.set('search', params.search);
    if (params.type) qs.set('type', params.type);
    if (params.includeInactive) qs.set('includeInactive', 'true');
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    return apiRequest<RegionsResponse>(`/api/v1/regions?${qs.toString()}`, {
      method: 'GET',
      requireAuth: false,
    });
  },

  async seedReferenceRegions() {
    return apiRequest<{ message: string; inserted: number }>('/api/v1/regions/seed', {
      method: 'POST',
    });
  },

  async createRegion(payload: Omit<Region, 'id'>) {
    return apiRequest<{ region: Region }>('/api/v1/regions', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateRegion(id: string, payload: Partial<Region>) {
    return apiRequest<{ region: Region }>(`/api/v1/regions/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async searchPlaces(query: string) {
    const qs = new URLSearchParams({ q: query });
    return apiRequest<{ items: { name: string; lat: number; lng: number; type: string }[]; cached: boolean }>(
      `/api/v1/geocode/search?${qs.toString()}`,
      { method: 'GET', requireAuth: false }
    );
  },

  async reverseGeocode(lat: number, lng: number) {
    const qs = new URLSearchParams({ lat: String(lat), lng: String(lng) });
    return apiRequest<{ name: string; lat: number; lng: number; approximate: boolean }>(
      `/api/v1/geocode/reverse?${qs.toString()}`,
      { method: 'GET', requireAuth: false }
    );
  },

  async calculateRoute(fromLat: number, fromLng: number, toLat: number, toLng: number, seats: number) {
    const qs = new URLSearchParams({
      fromLat: String(fromLat),
      fromLng: String(fromLng),
      toLat: String(toLat),
      toLng: String(toLng),
      seats: String(seats),
    });
    return apiRequest<{
      available: boolean;
      message?: string;
      distanceKm: number;
      durationMin: number | null;
      coordinates: [number, number][];
      estimatedFare: number;
    }>(`/api/v1/route?${qs.toString()}`, { method: 'GET', requireAuth: false });
  },
};
