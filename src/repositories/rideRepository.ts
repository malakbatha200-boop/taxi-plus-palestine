import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { apiRequest } from '../lib/apiClient';
import { Ride, RideRequestBoardItem, RideStatus } from '../types/domain';

export interface CreateRideInput {
  governorateId: string;
  originName: string;
  originLat: number;
  originLng: number;
  destinationName: string;
  destLat: number;
  destLng: number;
  seatsRequested: number;
  scheduledTime?: string | null;
  notes?: string | null;
  distanceKm?: number | null;
  estimatedFare?: number | null;
}

export interface PaginatedRidesResponse {
  items: Ride[];
  total: number;
  page: number;
  limit: number;
}

export const rideRepository = {
  async createRide(input: CreateRideInput) {
    return apiRequest<{ ride: Ride }>('/api/v1/rides', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async listRides(params: {
    roleView?: 'passenger' | 'driver' | 'admin';
    status?: RideStatus | '';
    governorateId?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    page?: number;
    limit?: number;
  } = {}): Promise<PaginatedRidesResponse> {
    const qs = new URLSearchParams();
    if (params.roleView) qs.set('roleView', params.roleView);
    if (params.status) qs.set('status', params.status);
    if (params.governorateId) qs.set('governorateId', params.governorateId);
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    if (params.search) qs.set('search', params.search);
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    return apiRequest<PaginatedRidesResponse>(`/api/v1/rides?${qs.toString()}`, { method: 'GET' });
  },

  async listPendingRequests(page = 1, pageLimit = 15) {
    return apiRequest<{ items: RideRequestBoardItem[]; total: number; page: number; limit: number }>(
      `/api/v1/rides/pending?page=${page}&limit=${pageLimit}`,
      { method: 'GET' }
    );
  },

  async acceptRide(rideId: string) {
    return apiRequest<{ message: string; ride: Ride; passengerPhone: string | null }>(
      `/api/v1/rides/${encodeURIComponent(rideId)}/accept`,
      { method: 'POST' }
    );
  },

  async rejectRide(rideId: string, reason?: string) {
    return apiRequest<{ message: string; ride: Ride }>(
      `/api/v1/rides/${encodeURIComponent(rideId)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ reason: reason || '' }),
      }
    );
  },

  async startRide(rideId: string) {
    return apiRequest<{ message: string; ride: Ride }>(
      `/api/v1/rides/${encodeURIComponent(rideId)}/start`,
      { method: 'POST' }
    );
  },

  async completeRide(rideId: string) {
    return apiRequest<{ message: string; ride: Ride }>(
      `/api/v1/rides/${encodeURIComponent(rideId)}/complete`,
      { method: 'POST' }
    );
  },

  async cancelRide(rideId: string, reason?: string) {
    return apiRequest<{ message: string; ride: Ride }>(
      `/api/v1/rides/${encodeURIComponent(rideId)}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify({ reason: reason || '' }),
      }
    );
  },

  async getRideContact(rideId: string) {
    return apiRequest<{ contact: { passengerPhone: string } }>(
      `/api/v1/rides/${encodeURIComponent(rideId)}/contact`,
      { method: 'GET' }
    );
  },

  subscribeToPassengerRides(passengerId: string, onData: (rides: Ride[]) => void) {
    const q = query(collection(db, 'rides'), where('passengerId', '==', passengerId), limit(30));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Ride), id: d.id }))
          .sort((a, b) => {
            const aTime = (a.createdAt as any)?.seconds || 0;
            const bTime = (b.createdAt as any)?.seconds || 0;
            return bTime - aTime;
          });
        onData(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'rides')
    );
  },

  subscribeToDriverRides(driverId: string, onData: (rides: Ride[]) => void) {
    const q = query(collection(db, 'rides'), where('driverId', '==', driverId), limit(30));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Ride), id: d.id }))
          .sort((a, b) => {
            const aTime = (a.createdAt as any)?.seconds || 0;
            const bTime = (b.createdAt as any)?.seconds || 0;
            return bTime - aTime;
          });
        onData(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'rides')
    );
  },

  subscribeToPendingBoard(onData: (items: RideRequestBoardItem[]) => void) {
    const q = query(collection(db, 'ride_requests'), where('status', '==', 'pending'), limit(30));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as RideRequestBoardItem)
          .sort((a, b) => {
            const aTime = (a.createdAt as any)?.seconds || 0;
            const bTime = (b.createdAt as any)?.seconds || 0;
            return bTime - aTime;
          });
        onData(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'ride_requests')
    );
  },

  subscribeToRide(rideId: string, onData: (ride: Ride | null) => void) {
    return onSnapshot(
      doc(db, 'rides', rideId),
      (snap) => {
        onData(snap.exists() ? ({ ...(snap.data() as Ride), id: snap.id }) : null);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `rides/${rideId}`)
    );
  },
};
