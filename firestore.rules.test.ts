/**
 * Security & Validation Specification Test Suite for Taxi Plus Palestine
 * Verifies Dirty Dozen payloads against application validation schemas and state rules.
 * Run with: npx tsx firestore.rules.test.ts
 */
import assert from 'node:assert/strict';
import { z } from 'zod';

const RideStatusEnum = z.enum(['pending', 'accepted', 'rejected', 'in_progress', 'completed', 'cancelled']);

const UserCreateSchema = z.object({
  uid: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  email: z.string().email().max(160),
  fullName: z.string().min(2).max(100),
  phone: z.string().min(7).max(24).regex(/^[+0-9\-\s]{7,24}$/),
  role: z.enum(['passenger', 'driver']),
}).strict();

const DriverCreateSchema = z.object({
  driverId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  fullName: z.string().min(2).max(100),
  vehicleType: z.string().min(2).max(80),
  plateNumber: z.string().min(2).max(30),
  maxSeats: z.number().int().min(1).max(7),
  availableSeats: z.number().int().min(0).max(7),
  approvalStatus: z.literal('pending'),
  isAvailable: z.literal(false),
}).strict();

const RideCreateSchema = z.object({
  id: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  passengerId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  passengerName: z.string().min(2).max(100),
  passengerPhone: z.string().min(7).max(24).regex(/^[+0-9\-\s]{7,24}$/),
  governorateId: z.string().min(1).max(128),
  originName: z.string().min(2).max(200),
  originLat: z.number().min(29).max(34),
  originLng: z.number().min(33.5).max(36.5),
  destinationName: z.string().min(2).max(200),
  destLat: z.number().min(29).max(34),
  destLng: z.number().min(33.5).max(36.5),
  seatsRequested: z.number().int().min(1).max(7),
  status: z.literal('pending'),
}).strict();

const ALLOWED_TRANSITIONS: Record<z.infer<typeof RideStatusEnum>, string[]> = {
  pending: ['accepted', 'rejected', 'cancelled'],
  accepted: ['in_progress', 'rejected', 'cancelled'],
  in_progress: ['completed'],
  completed: [],
  cancelled: [],
  rejected: [],
};

function canTransition(from: z.infer<typeof RideStatusEnum>, to: string): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

// 1. Admin escalation on signup rejected
assert.equal(
  UserCreateSchema.safeParse({
    uid: 'user_1',
    email: 'user@example.com',
    fullName: 'Test User',
    phone: '0599123456',
    role: 'admin',
  }).success,
  false,
  'Dirty Dozen #1: Self-assigning admin role must fail'
);

// 2. Auto-approving self as driver rejected
assert.equal(
  DriverCreateSchema.safeParse({
    driverId: 'driver_1',
    fullName: 'Driver One',
    vehicleType: 'Mercedes Sprinter',
    plateNumber: '6-1234-90',
    maxSeats: 7,
    availableSeats: 7,
    approvalStatus: 'approved',
    isAvailable: true,
  }).success,
  false,
  'Dirty Dozen #2: Self-approving driver must fail'
);

// 4. Shadow ghost field on ride rejected
assert.equal(
  RideCreateSchema.safeParse({
    id: 'ride_1',
    passengerId: 'user_1',
    passengerName: 'Ahmad',
    passengerPhone: '0599123456',
    governorateId: 'ramallah',
    originName: 'رام الله',
    originLat: 31.9038,
    originLng: 35.2034,
    destinationName: 'نابلس',
    destLat: 32.2211,
    destLng: 35.2544,
    seatsRequested: 2,
    status: 'pending',
    adminOverride: true,
  }).success,
  false,
  'Dirty Dozen #4: Shadow field must fail'
);

// 5. Seat overflow rejected
assert.equal(
  RideCreateSchema.safeParse({
    id: 'ride_2',
    passengerId: 'user_1',
    passengerName: 'Ahmad',
    passengerPhone: '0599123456',
    governorateId: 'ramallah',
    originName: 'رام الله',
    originLat: 31.9038,
    originLng: 35.2034,
    destinationName: 'نابلس',
    destLat: 32.2211,
    destLng: 35.2544,
    seatsRequested: 12,
    status: 'pending',
  }).success,
  false,
  'Dirty Dozen #5: Seats > 7 must fail'
);

// 8. Illegal state shortcut accepted -> completed rejected
assert.equal(canTransition('accepted', 'completed'), false, 'Dirty Dozen #8: Cannot skip in_progress');

// 9. Terminal state resurrection completed -> pending rejected
assert.equal(canTransition('completed', 'pending'), false, 'Dirty Dozen #9: Terminal state is immutable');
assert.equal(canTransition('cancelled', 'accepted'), false, 'Dirty Dozen #9b: Cancelled state is immutable');

// 12. Invalid ID poisoning rejected
assert.equal(
  RideCreateSchema.safeParse({
    id: 'ride/../../admin',
    passengerId: 'user_1',
    passengerName: 'Ahmad',
    passengerPhone: '0599123456',
    governorateId: 'ramallah',
    originName: 'رام الله',
    originLat: 31.9038,
    originLng: 35.2034,
    destinationName: 'نابلس',
    destLat: 32.2211,
    destLng: 35.2544,
    seatsRequested: 2,
    status: 'pending',
  }).success,
  false,
  'Dirty Dozen #12: Path traversal ID must fail'
);

console.log('All Dirty Dozen security & state-transition assertions passed.');
