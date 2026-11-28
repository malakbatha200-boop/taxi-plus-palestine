import { doc, onSnapshot } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { apiRequest } from '../lib/apiClient';
import { DriverProfile } from '../types/domain';

export const driverRepository = {
  async updateAvailability(payload: {
    isAvailable: boolean;
    governorateId?: string;
    availableSeats?: number;
  }) {
    return apiRequest<{ driver: DriverProfile }>('/api/v1/driver/availability', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async updateLiveLocation(payload: { lat: number; lng: number; activeRideId?: string }) {
    return apiRequest<{ ok: boolean; lat: number; lng: number; updatedAt: string }>(
      '/api/v1/driver/location',
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  subscribeToDriverProfile(driverId: string, onData: (driver: DriverProfile | null) => void) {
    return onSnapshot(
      doc(db, 'drivers', driverId),
      (snap) => {
        onData(snap.exists() ? (snap.data() as DriverProfile) : null);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `drivers/${driverId}`)
    );
  },
};
