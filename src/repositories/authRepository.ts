import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { apiRequest } from '../lib/apiClient';
import { DriverProfile, UserProfile, UserRole } from '../types/domain';

export interface MeResponse {
  uid: string;
  email: string;
  isAdmin: boolean;
  userProfile: UserProfile | null;
  driverProfile: DriverProfile | null;
}

export interface RegisterProfilePayload {
  role: UserRole;
  fullName: string;
  phone: string;
  vehicleType?: string;
  plateNumber?: string;
  maxSeats?: number;
  governorateId?: string;
}

export const authRepository = {
  async signInWithGoogle() {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  },

  async signUpWithEmail(email: string, password: string) {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // Verification email trigger best-effort
    }
    return cred.user;
  },

  async signInWithEmail(email: string, password: string) {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return cred.user;
  },

  async resendVerificationEmail() {
    if (auth.currentUser) {
      await sendEmailVerification(auth.currentUser);
    }
  },

  async logout() {
    await signOut(auth);
  },

  async fetchMe(): Promise<MeResponse> {
    return apiRequest<MeResponse>('/api/v1/auth/me', { method: 'GET' });
  },

  async registerProfile(payload: RegisterProfilePayload) {
    return apiRequest<{
      message: string;
      userProfile: UserProfile;
      driverProfile: DriverProfile | null;
    }>('/api/v1/auth/register-profile', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
