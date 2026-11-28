export type UserRole = 'passenger' | 'driver';
export type DriverApprovalStatus = 'pending' | 'approved' | 'suspended';
export type RideStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type RegionType = 'governorate' | 'city' | 'town' | 'village' | 'station';

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DriverProfile {
  driverId: string;
  fullName: string;
  vehicleType: string;
  plateNumber: string;
  maxSeats: number;
  availableSeats: number;
  approvalStatus: DriverApprovalStatus;
  isAvailable: boolean;
  governorateId?: string;
  currentLat?: number | null;
  currentLng?: number | null;
  locationUpdatedAt?: unknown;
  phone?: string;
  email?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Region {
  id: string;
  nameAr: string;
  nameEn: string;
  governorateAr: string;
  type: RegionType;
  lat: number;
  lng: number;
  isActive: boolean;
}

export interface Ride {
  id: string;
  passengerId: string;
  passengerName: string;
  driverId?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  vehicleType?: string | null;
  plateNumber?: string | null;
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
  status: RideStatus;
  driverLat?: number | null;
  driverLng?: number | null;
  driverLocationUpdatedAt?: unknown;
  rejectedByDriverIds?: string[];
  cancellationReason?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RideRequestBoardItem {
  rideId: string;
  passengerId: string;
  governorateId: string;
  originName: string;
  originLat: number;
  originLng: number;
  destinationName: string;
  destLat: number;
  destLng: number;
  seatsRequested: number;
  distanceKm?: number | null;
  estimatedFare?: number | null;
  scheduledTime?: string | null;
  notes?: string | null;
  status: 'pending' | 'closed';
  createdAt?: unknown;
}

export interface AppNotification {
  id: string;
  recipientId: string;
  rideId?: string | null;
  title: string;
  body: string;
  type:
    | 'ride_created'
    | 'ride_accepted'
    | 'ride_rejected'
    | 'ride_started'
    | 'ride_completed'
    | 'ride_cancelled'
    | 'driver_approved'
    | 'driver_suspended';
  isRead: boolean;
  createdAt?: unknown;
}

export interface AdminStats {
  totalUsers: number;
  totalPassengers: number;
  totalDrivers: number;
  pendingDrivers: number;
  approvedDrivers: number;
  availableDrivers: number;
  totalRides: number;
  ridesByStatus: Record<RideStatus, number>;
  totalRegionsInDb: number;
}

export interface GeoPointSelection {
  name: string;
  lat: number;
  lng: number;
  governorateId?: string;
}

export const RIDE_STATUS_LABELS: Record<RideStatus, string> = {
  pending: 'قيد الانتظار',
  accepted: 'مقبولة',
  rejected: 'مرفوضة',
  in_progress: 'جارية الآن',
  completed: 'مكتملة',
  cancelled: 'ملغاة',
};

export const DRIVER_STATUS_LABELS: Record<DriverApprovalStatus, string> = {
  pending: 'بانتظار موافقة الإدارة',
  approved: 'مفعّل ومعتمد',
  suspended: 'موقوف من الإدارة',
};

export const REGION_TYPE_LABELS: Record<RegionType, string> = {
  governorate: 'محافظة',
  city: 'مدينة',
  town: 'بلدة',
  village: 'قرية',
  station: 'مجمع سرفيس',
};

// Validation constants synchronized with firebase-blueprint.json
export const FIELD_LIMITS = {
  FULL_NAME_MIN: 2,
  FULL_NAME_MAX: 100,
  PHONE_REGEX: /^[+0-9\-\s]{7,24}$/,
  VEHICLE_MIN: 2,
  VEHICLE_MAX: 80,
  PLATE_MIN: 2,
  PLATE_MAX: 30,
  SEATS_MIN: 1,
  SEATS_MAX: 7,
  NOTES_MAX: 400,
};

export function formatTimestampAr(val: unknown): string {
  if (!val) return '—';
  let date: Date | null = null;
  if (typeof val === 'string') {
    const parsed = new Date(val);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  } else if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as any).toDate === 'function') {
    date = (val as any).toDate();
  } else if (typeof val === 'object' && val !== null && 'seconds' in val) {
    date = new Date(Number((val as any).seconds) * 1000);
  }
  if (!date) return '—';
  return new Intl.DateTimeFormat('ar-PS', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
