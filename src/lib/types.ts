export type PricingMode = 'fixed' | 'negotiable';
export type TripStatus = 'active' | 'full' | 'cancelled';
export type TripOption = 'one_way' | 'return';
export type RequestStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled';

export type DriverPlanId = 'monthly_100' | 'weekly_30';
export type DriverPlanState = 'trial' | 'monthly_100' | 'weekly_30' | 'expired' | 'none';
export type PaymentProvider = 'payfast' | 'eft' | 'admin';
export type PaymentStatus = 'pending' | 'pending_eft' | 'paid' | 'rejected';
export type PopiaErasureStatus = 'pending' | 'completed' | 'rejected';

export interface DriverPassInfo {
  isActive: boolean;
  status: 'active' | 'trial' | 'expired' | 'none';
  planLabel: string;
  daysLeft: number;
  expiresAt: string | null;
}

export interface Payment {
  id: string;
  userId: string | null;
  userName: string;
  planId: DriverPlanId;
  amountZar: number;
  provider: PaymentProvider;
  reference: string;
  status: PaymentStatus;
  note: string;
  createdAt: string;
  paidAt: string | null;
}

export interface PopiaErasureRequest {
  id: string;
  userId: string | null;
  userName: string;
  userPhone: string | null;
  isDriver: boolean;
  vehiclePlate: string | null;
  reason: string;
  status: PopiaErasureStatus;
  requestedAt: string;
  processedAt: string | null;
  processedBy: string | null;
  auditSummary: string;
}

export interface User {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  googleLinked?: boolean;
  bio: string;
  isDriver: boolean;
  idVerified: boolean;
  licenseVerified: boolean;
  rating: number;
  ridesCount: number;
  vehicleMake: string | null;
  vehicleModel: string | null;
  vehicleColor: string | null;
  vehiclePlate: string | null;
  driverPlan: DriverPlanState;
  driverPassUntil: string | null;
  trialUsed: boolean;
  popiaConsentAt: string | null;
  termsAcceptedAt: string | null;
  deletionRequestedAt: string | null;
  deletionReason: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  createdAt: string;
}

export type SafetyReportCategory =
  | 'unsafe_driving'
  | 'under_the_influence'
  | 'harassment'
  | 'fake_listing'
  | 'pricing_dispute'
  | 'no_show'
  | 'other';

export type SafetyReportSeverity = 'standard' | 'serious';
export type SafetyReportStatus = 'open' | 'reviewed' | 'resolved' | 'dismissed';

export interface SafetyReport {
  id: string;
  reporterId: string | null;
  reporterName: string;
  reportedUserId: string | null;
  reportedUserName: string;
  tripId: string | null;
  requestId: string | null;
  category: SafetyReportCategory;
  severity: SafetyReportSeverity;
  details: string;
  status: SafetyReportStatus;
  adminNote: string;
  createdAt: string;
  resolvedAt: string | null;
  reportedUserReportCount?: number;
}

export interface Review {
  id: string;
  requestId: string;
  tripId: string;
  reviewerId: string;
  reviewerName: string;
  revieweeId: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface TripWithDriver {
  id: string;
  driverId: string;
  origin: string;
  destination: string;
  tripDate: string;
  departureTime: string;
  isReturn: boolean;
  returnTime: string | null;
  totalSeats: number;
  seatsAvailable: number;
  pricingMode: PricingMode;
  priceOneWay: number | null;
  priceReturn: number | null;
  pickupPoint: string;
  pickupLat: number | null;
  pickupLng: number | null;
  destLat: number | null;
  destLng: number | null;
  distanceKm?: number | null;
  notes: string;
  status: TripStatus;
  shareToFacebook: boolean;
  facebookPostId: string | null;
  facebookPostedAt: string | null;
  facebookReelId?: string | null;
  instagramReelId?: string | null;
  reelSlug?: string | null;
  exactPickupUnlocked?: boolean;
  createdAt: string;
  driver: {
    id: string;
    name: string;
    phone: string;
    bio: string;
    idVerified: boolean;
    licenseVerified: boolean;
    rating: number;
    ridesCount: number;
    vehicleMake: string | null;
    vehicleModel: string | null;
    vehicleColor: string | null;
    vehiclePlate: string | null;
    createdAt: string;
  };
}

export interface ChatMessage {
  id: string;
  requestId: string;
  senderId: string;
  senderName: string;
  body: string;
  isSystem: boolean;
  locationLat: number | null;
  locationLng: number | null;
  locationLabel: string | null;
  createdAt: string;
}

export interface RideRequestWithDetails {
  id: string;
  tripId: string;
  passengerId: string;
  tripOption: TripOption;
  seatsRequested: number;
  agreedFee: number | null;
  status: RequestStatus;
  createdAt: string;
  updatedAt: string;
  trip: TripWithDriver;
  passenger: User;
  lastMessage: ChatMessage | null;
}

export interface TripFilters {
  origin?: string;
  destination?: string;
  date?: string;
  tripType?: 'all' | 'one_way' | 'return';
  onlyAvailable?: boolean;
  sort?: 'soonest' | 'price_asc' | 'seats_desc' | 'nearest';
  q?: string;
  lat?: number;
  lng?: number;
}
