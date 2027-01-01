import crypto from 'node:crypto';
import { Pool, type PoolClient } from 'pg';
import {
  addDaysIso,
  calculateExtendedExpiry,
  DRIVER_PLANS,
} from './billing';
import {
  getTownCoords,
  haversineKm,
  PICKUP_LANDMARKS,
} from './location';
import { formatPublicDriverName } from './privacy';
import { getRelativeIsoDate } from './towns';
import { DRIVER_TRIAL_DAYS } from './passInfo';
import type {
  ChatMessage,
  DriverPlanId,
  DriverPlanState,
  Payment,
  PaymentProvider,
  PaymentStatus,
  PopiaErasureRequest,
  PopiaErasureStatus,
  PricingMode,
  RequestStatus,
  Review,
  RideRequestWithDetails,
  SafetyReport,
  SafetyReportCategory,
  SafetyReportSeverity,
  SafetyReportStatus,
  TripFilters,
  TripOption,
  TripStatus,
  TripWithDriver,
  User,
} from './types';

declare global {
  // eslint-disable-next-line no-var
  var __liftsharePgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __liftsharePgInitPromise: Promise<void> | undefined;
}

function getPool(): Pool {
  if (!globalThis.__liftsharePgPool) {
    const connectionString =
      process.env.DATABASE_URL?.trim() ||
      'postgresql://liftshare:liftshare_dev_pass@localhost:5432/liftshare';
    globalThis.__liftsharePgPool = new Pool({
      connectionString,
      max: 10,
    });
  }
  return globalThis.__liftsharePgPool;
}

async function ensureDbInitialized(): Promise<Pool> {
  const pool = getPool();
  if (!globalThis.__liftsharePgInitPromise) {
    globalThis.__liftsharePgInitPromise = (async () => {
      const client = await pool.connect();
      try {
        await initSchema(client);
        await seedIfEmpty(client);
        await migrateAndSeedBilling(client);
        await migrateAndSeedLocations(client);
        await syncExpiredDriverPassesWithQueryable(client);
        await backfillTrialClaimsWithQueryable(client);
      } finally {
        client.release();
      }
    })().catch((err) => {
      globalThis.__liftsharePgInitPromise = undefined;
      throw err;
    });
  }
  await globalThis.__liftsharePgInitPromise;
  return pool;
}

async function syncExpiredDriverPassesWithQueryable(
  db: Pick<Pool, 'query'>,
  userId?: string
): Promise<void> {
  const params: string[] = [new Date().toISOString()];
  let userClause = '';
  if (userId) {
    params.push(userId);
    userClause = ' AND id = $2';
  }
  await db.query(
    `
    UPDATE users
    SET is_driver = 0, driver_plan = 'expired'
    WHERE (
      (
        driver_plan IN ('trial', 'monthly_100', 'weekly_30')
        AND driver_pass_until IS NOT NULL
        AND driver_pass_until <> ''
        AND driver_pass_until::timestamptz <= $1::timestamptz
      )
      OR (driver_plan = 'expired' AND is_driver = 1)
    )${userClause}
  `,
    params
  );
}

export async function syncExpiredDriverPasses(userId?: string): Promise<void> {
  const pool = await ensureDbInitialized();
  await syncExpiredDriverPassesWithQueryable(pool, userId);
}

async function initSchema(client: PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      bio TEXT NOT NULL DEFAULT '',
      is_driver INTEGER NOT NULL DEFAULT 0,
      id_verified INTEGER NOT NULL DEFAULT 0,
      license_verified INTEGER NOT NULL DEFAULT 0,
      rating DOUBLE PRECISION NOT NULL DEFAULT 5.0,
      rides_count INTEGER NOT NULL DEFAULT 0,
      vehicle_make TEXT,
      vehicle_model TEXT,
      vehicle_color TEXT,
      vehicle_plate TEXT,
      driver_plan TEXT NOT NULL DEFAULT 'none',
      driver_pass_until TEXT,
      trial_used INTEGER NOT NULL DEFAULT 0,
      popia_consent_at TEXT,
      popia_consent_version TEXT,
      deletion_requested_at TEXT,
      deletion_reason TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      driver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      trip_date TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      is_return INTEGER NOT NULL DEFAULT 0,
      return_time TEXT,
      total_seats INTEGER NOT NULL,
      seats_available INTEGER NOT NULL,
      pricing_mode TEXT NOT NULL DEFAULT 'fixed',
      price_one_way INTEGER,
      price_return INTEGER,
      pickup_point TEXT NOT NULL DEFAULT '',
      pickup_lat DOUBLE PRECISION,
      pickup_lng DOUBLE PRECISION,
      dest_lat DOUBLE PRECISION,
      dest_lng DOUBLE PRECISION,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ride_requests (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      passenger_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      trip_option TEXT NOT NULL DEFAULT 'one_way',
      seats_requested INTEGER NOT NULL DEFAULT 1,
      agreed_fee INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES ride_requests(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0,
      location_lat DOUBLE PRECISION,
      location_lng DOUBLE PRECISION,
      location_label TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      plan_id TEXT NOT NULL,
      amount_zar INTEGER NOT NULL,
      provider TEXT NOT NULL,
      reference TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL DEFAULT 'pending',
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS popia_erasure_requests (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      user_name_snapshot TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      requested_at TEXT NOT NULL,
      processed_at TEXT,
      processed_by TEXT,
      audit_summary TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON push_subscriptions(user_id);

    CREATE TABLE IF NOT EXISTS trial_claims (
      claim_hash TEXT PRIMARY KEY,
      claim_type TEXT NOT NULL,
      claimed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS safety_reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      reported_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      trip_id TEXT REFERENCES trips(id) ON DELETE SET NULL,
      request_id TEXT REFERENCES ride_requests(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'standard',
      details TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      admin_note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS banned_identifiers (
      identifier_hash TEXT PRIMARY KEY,
      identifier_type TEXT NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      banned_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      request_id TEXT NOT NULL REFERENCES ride_requests(id) ON DELETE CASCADE,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      reviewer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reviewee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
      comment TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE (request_id, reviewer_id)
    );
  `);

  // Safe idempotent alters if tables pre-existed
  await client.query(`
    ALTER TABLE users ADD COLUMN IF NOT EXISTS popia_consent_at TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS popia_consent_version TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_requested_at TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS deletion_reason TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'local';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;
    ALTER TABLE safety_reports ADD COLUMN IF NOT EXISTS severity TEXT NOT NULL DEFAULT 'standard';
    ALTER TABLE trips ADD COLUMN IF NOT EXISTS share_to_facebook INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE trips ADD COLUMN IF NOT EXISTS facebook_post_id TEXT;
    ALTER TABLE trips ADD COLUMN IF NOT EXISTS facebook_posted_at TEXT;
    ALTER TABLE trips ADD COLUMN IF NOT EXISTS facebook_last_error TEXT;
    ALTER TABLE trips ADD COLUMN IF NOT EXISTS facebook_reel_id TEXT;
    ALTER TABLE trips ADD COLUMN IF NOT EXISTS instagram_reel_id TEXT;
    ALTER TABLE trips ADD COLUMN IF NOT EXISTS reel_slug TEXT;
  `);
}

async function seedIfEmpty(client: PoolClient): Promise<void> {
  const now = new Date().toISOString();
  const seedFlagRes = await client.query<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'initial_seed_completed' LIMIT 1"
  );
  if (seedFlagRes.rows.length > 0) {
    return;
  }

  const [usersRes, paymentsRes, popiaRes] = await Promise.all([
    client.query<{ cnt: string }>('SELECT COUNT(*) AS cnt FROM users'),
    client.query<{ cnt: string }>('SELECT COUNT(*) AS cnt FROM payments'),
    client.query<{ cnt: string }>('SELECT COUNT(*) AS cnt FROM popia_erasure_requests'),
  ]);
  const hasExistingData =
    Number(usersRes.rows[0]?.cnt ?? 0) > 0 ||
    Number(paymentsRes.rows[0]?.cnt ?? 0) > 0 ||
    Number(popiaRes.rows[0]?.cnt ?? 0) > 0;

  if (hasExistingData) {
    await client.query(
      `
      INSERT INTO app_settings (key, value, updated_at)
      VALUES ('initial_seed_completed', '1', $1)
      ON CONFLICT (key) DO NOTHING
    `,
      [now]
    );
    return;
  }

  const today = getRelativeIsoDate(0);
  const tomorrow = getRelativeIsoDate(1);
  const inTwoDays = getRelativeIsoDate(2);

  const seedUsers = [
    [
      'user-pieter',
      'Pieter van der Merwe',
      '082 419 3304',
      'Daily R62 commuter between Montagu and Robertson. Always punctual, non-smoker, space for small parcels or work bags.',
      1,
      1,
      1,
      4.9,
      24,
      'Toyota',
      'Corolla Cross',
      'White',
      'CEY 4821',
      now,
      '2026-v1',
      now,
    ],
    [
      'user-thabo',
      'Thabo Mokoena',
      '073 882 1190',
      'Driving to Robertson mornings for work at the clinic. Happy to discuss pickup spots along Bath St or Ashton main road.',
      1,
      1,
      1,
      4.8,
      15,
      'VW',
      'Polo Vivo',
      'Silver',
      'CEY 7714',
      now,
      '2026-v1',
      now,
    ],
    [
      'user-annelize',
      'Annelize Botha',
      '083 512 6409',
      'Teacher commuting Robertson ↔ Montagu. Neat car, chilled music, ladies & students welcome.',
      1,
      1,
      1,
      5.0,
      31,
      'Suzuki',
      'Swift',
      'Charcoal',
      'CCD 3190',
      now,
      '2026-v1',
      now,
    ],
    [
      'user-johan',
      'Johan Marais',
      '079 340 8821',
      'Twice-weekly trip to Worcester via Robertson. Double-cab bakkie with lots of boot space.',
      1,
      1,
      1,
      4.7,
      9,
      'Ford',
      'Ranger',
      'Blue',
      'CCD 9042',
      now,
      '2026-v1',
      now,
    ],
    [
      'user-zanele',
      'Zanele Khumalo',
      '071 605 4492',
      'Montagu resident working part-time in Robertson. Verified phone & SA ID.',
      0,
      1,
      0,
      4.9,
      7,
      null,
      null,
      null,
      null,
      now,
      '2026-v1',
      now,
    ],
  ];

  for (const u of seedUsers) {
    await client.query(
      `
      INSERT INTO users (
        id, name, phone, bio, is_driver, id_verified, license_verified,
        rating, rides_count, vehicle_make, vehicle_model, vehicle_color, vehicle_plate,
        popia_consent_at, popia_consent_version, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
    `,
      u
    );
  }

  const seedTrips = [
    [
      'trip-montagu-robertson-0700',
      'user-pieter',
      'Montagu',
      'Robertson',
      today,
      '07:00',
      1,
      '17:00',
      4,
      3,
      'fixed',
      50,
      90,
      'Montagu Spar parking (Bath St)',
      'Leaving 07:00 sharp, returning from Robertson Checkers at 17:00. Can drop off along Voortrekker Rd.',
      'active',
      now,
    ],
    [
      'trip-montagu-robertson-0830',
      'user-thabo',
      'Montagu',
      'Robertson',
      today,
      '08:30',
      0,
      null,
      3,
      2,
      'negotiable',
      null,
      null,
      'Montagu Engen Garage',
      'One-way lift to Robertson Hospital / town centre. Message me to agree on fuel contribution.',
      'active',
      now,
    ],
    [
      'trip-robertson-montagu-1630',
      'user-annelize',
      'Robertson',
      'Montagu',
      today,
      '16:30',
      0,
      null,
      3,
      3,
      'fixed',
      45,
      null,
      'Robertson Checkers Centre',
      'Heading straight back to Montagu via Ashton. Space for 2 shopping bags each.',
      'active',
      now,
    ],
    [
      'trip-montagu-robertson-tmrw',
      'user-pieter',
      'Montagu',
      'Robertson',
      tomorrow,
      '07:00',
      1,
      '17:00',
      4,
      4,
      'fixed',
      50,
      90,
      'Montagu Spar parking (Bath St)',
      'Regular weekday commute. Book one-way or return seat.',
      'active',
      now,
    ],
    [
      'trip-montagu-worcester-0645',
      'user-johan',
      'Montagu',
      'Worcester',
      tomorrow,
      '06:45',
      1,
      '16:00',
      3,
      2,
      'fixed',
      110,
      190,
      'Montagu Bath St / Ashton Shell',
      'Stopping briefly in Robertson at 07:15 if anyone needs a lift from there to Worcester.',
      'active',
      now,
    ],
    [
      'trip-robertson-montagu-day2',
      'user-annelize',
      'Robertson',
      'Montagu',
      inTwoDays,
      '07:30',
      1,
      '15:30',
      3,
      1,
      'fixed',
      45,
      80,
      'Robertson Mall entrance',
      'Only 1 seat left. Returning from Montagu Primary at 15:30.',
      'active',
      now,
    ],
  ];

  for (const t of seedTrips) {
    await client.query(
      `
      INSERT INTO trips (
        id, driver_id, origin, destination, trip_date, departure_time, is_return, return_time,
        total_seats, seats_available, pricing_mode, price_one_way, price_return, pickup_point, notes, status, created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
    `,
      t
    );
  }

  await client.query(
    `
    INSERT INTO ride_requests (
      id, trip_id, passenger_id, trip_option, seats_requested, agreed_fee, status, created_at, updated_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
  `,
    [
      'req-seed-1',
      'trip-montagu-robertson-0700',
      'user-zanele',
      'return',
      1,
      90,
      'pending',
      now,
      now,
    ]
  );

  await client.query(
    `
    INSERT INTO messages (id, request_id, sender_id, body, is_system, created_at)
    VALUES ($1,$2,$3,$4,$5,$6)
  `,
    [
      'msg-seed-1',
      'req-seed-1',
      'user-zanele',
      'Hi Pieter! Could I please book 1 return seat for Montagu ↔ Robertson today (07:00 / 17:00)? I can meet at Montagu Spar at 06:50.',
      0,
      now,
    ]
  );

  await client.query(
    `
    INSERT INTO messages (id, request_id, sender_id, body, is_system, created_at)
    VALUES ($1,$2,$3,$4,$5,$6)
  `,
    [
      'msg-seed-2',
      'req-seed-1',
      'user-pieter',
      'Hi Zanele, yes there is space! Spar parking at 06:50 works great. R90 return fuel share via cash or EFT when we meet.',
      0,
      now,
    ]
  );

  await client.query(
    `
    INSERT INTO app_settings (key, value, updated_at)
    VALUES ('initial_seed_completed', '1', $1)
    ON CONFLICT (key) DO NOTHING
  `,
    [now]
  );
}

async function migrateAndSeedBilling(client: PoolClient): Promise<void> {
  const nowDate = new Date();
  const nowIso = nowDate.toISOString();

  const driverSeedPlans: Array<[string, DriverPlanState, string, number]> = [
    ['user-pieter', 'monthly_100', addDaysIso(nowDate, 28), 1],
    ['user-thabo', 'trial', addDaysIso(nowDate, 5), 1],
    ['user-annelize', 'weekly_30', addDaysIso(nowDate, 5), 1],
    ['user-johan', 'expired', addDaysIso(nowDate, -2), 1],
  ];

  for (const [uid, plan, until, trialUsed] of driverSeedPlans) {
    await client.query(
      `
      UPDATE users
      SET is_driver = $1, driver_plan = $2, driver_pass_until = $3, trial_used = $4
      WHERE id = $5 AND driver_plan = 'none' AND is_driver = 1
    `,
      [plan === 'expired' ? 0 : 1, plan, until, trialUsed, uid]
    );
  }

  await client.query(
    `
    UPDATE users
    SET driver_plan = 'trial', driver_pass_until = $1, trial_used = 1
    WHERE is_driver = 1 AND driver_plan = 'none'
  `,
    [addDaysIso(nowDate, DRIVER_TRIAL_DAYS)]
  );

  const payRes = await client.query<{ cnt: string }>(
    'SELECT COUNT(*) AS cnt FROM payments'
  );
  if (Number(payRes.rows[0]?.cnt ?? 0) === 0) {
    const existingUsers = await client.query<{ id: string }>(
      "SELECT id FROM users WHERE id IN ('user-pieter', 'user-annelize', 'user-johan')"
    );
    const idSet = new Set(existingUsers.rows.map((r) => r.id));

    if (idSet.has('user-pieter')) {
      await client.query(
        `
        INSERT INTO payments (id, user_id, plan_id, amount_zar, provider, reference, status, note, created_at, paid_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      `,
        [
          'pay-seed-pieter',
          'user-pieter',
          'monthly_100',
          100,
          'payfast',
          'LS-PIETER-9001',
          'paid',
          'Monthly Unlimited Driver Pass (PayFast)',
          addDaysIso(nowDate, -2),
          addDaysIso(nowDate, -2),
        ]
      );
    }

    if (idSet.has('user-annelize')) {
      await client.query(
        `
        INSERT INTO payments (id, user_id, plan_id, amount_zar, provider, reference, status, note, created_at, paid_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      `,
        [
          'pay-seed-annelize',
          'user-annelize',
          'weekly_30',
          30,
          'eft',
          'LS-ANNEL-7002',
          'paid',
          '7-Day Occasional Driver Pass (EFT approved)',
          addDaysIso(nowDate, -2),
          addDaysIso(nowDate, -2),
        ]
      );
    }

    if (idSet.has('user-johan')) {
      await client.query(
        `
        INSERT INTO payments (id, user_id, plan_id, amount_zar, provider, reference, status, note, created_at, paid_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
      `,
        [
          'pay-seed-johan',
          'user-johan',
          'monthly_100',
          100,
          'eft',
          'LS-JOHAN-1001',
          'pending_eft',
          'Awaiting EFT confirmation from Johan',
          nowIso,
          null,
        ]
      );
    }
  }
}

async function migrateAndSeedLocations(client: PoolClient): Promise<void> {
  const res = await client.query<{
    id: string;
    origin: string;
    destination: string;
    pickup_point: string;
    pickup_lat: number | null;
    pickup_lng: number | null;
    dest_lat: number | null;
    dest_lng: number | null;
  }>(
    'SELECT id, origin, destination, pickup_point, pickup_lat, pickup_lng, dest_lat, dest_lng FROM trips'
  );

  for (const row of res.rows) {
    if (
      row.pickup_lat !== null &&
      row.pickup_lng !== null &&
      row.dest_lat !== null &&
      row.dest_lng !== null
    ) {
      continue;
    }

    const landmark = PICKUP_LANDMARKS.find(
      (lm) =>
        lm.name.toLowerCase() === row.pickup_point.trim().toLowerCase() ||
        (lm.town.toLowerCase() === row.origin.trim().toLowerCase() &&
          row.pickup_point
            .toLowerCase()
            .includes(lm.name.split(' ')[1]?.toLowerCase() ?? '___'))
    );
    const originCoords = landmark
      ? { lat: landmark.lat, lng: landmark.lng }
      : getTownCoords(row.origin);
    const destCoords = getTownCoords(row.destination);

    const pLat = row.pickup_lat ?? originCoords?.lat ?? null;
    const pLng = row.pickup_lng ?? originCoords?.lng ?? null;
    const dLat = row.dest_lat ?? destCoords?.lat ?? null;
    const dLng = row.dest_lng ?? destCoords?.lng ?? null;

    if (pLat !== null || pLng !== null || dLat !== null || dLng !== null) {
      await client.query(
        'UPDATE trips SET pickup_lat = $1, pickup_lng = $2, dest_lat = $3, dest_lng = $4 WHERE id = $5',
        [pLat, pLng, dLat, dLng, row.id]
      );
    }
  }
}

type RawUserRow = {
  id: string;
  name: string;
  phone: string;
  bio: string;
  is_driver: number;
  id_verified: number;
  license_verified: number;
  rating: number;
  rides_count: number;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_color: string | null;
  vehicle_plate: string | null;
  driver_plan: DriverPlanState;
  driver_pass_until: string | null;
  trial_used: number;
  popia_consent_at: string | null;
  terms_accepted_at?: string | null;
  deletion_requested_at: string | null;
  deletion_reason: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  google_sub?: string | null;
  email?: string | null;
  auth_provider?: string | null;
  password_hash?: string | null;
  created_at: string;
};

export function mapUserRow(r: RawUserRow): User {
  return {
    id: r.id,
    name: r.name,
    phone: r.phone,
    email: r.email ?? null,
    googleLinked: Boolean(r.google_sub),
    bio: r.bio,
    isDriver: Boolean(r.is_driver),
    idVerified: Boolean(r.id_verified),
    licenseVerified: Boolean(r.license_verified),
    rating: Number(r.rating),
    ridesCount: Number(r.rides_count),
    vehicleMake: r.vehicle_make,
    vehicleModel: r.vehicle_model,
    vehicleColor: r.vehicle_color,
    vehiclePlate: r.vehicle_plate,
    driverPlan: r.driver_plan ?? 'none',
    driverPassUntil: r.driver_pass_until ?? null,
    trialUsed: Boolean(r.trial_used),
    popiaConsentAt: r.popia_consent_at ?? null,
    termsAcceptedAt: r.terms_accepted_at ?? null,
    deletionRequestedAt: r.deletion_requested_at ?? null,
    deletionReason: r.deletion_reason ?? null,
    emergencyContactName: r.emergency_contact_name ?? null,
    emergencyContactPhone: r.emergency_contact_phone ?? null,
    createdAt: r.created_at,
  };
}

type RawTripJoinRow = {
  id: string;
  driver_id: string;
  origin: string;
  destination: string;
  trip_date: string;
  departure_time: string;
  is_return: number;
  return_time: string | null;
  total_seats: number;
  seats_available: number;
  pricing_mode: PricingMode;
  price_one_way: number | null;
  price_return: number | null;
  pickup_point: string;
  pickup_lat: number | null;
  pickup_lng: number | null;
  dest_lat: number | null;
  dest_lng: number | null;
  notes: string;
  status: TripStatus;
  share_to_facebook?: number;
  facebook_post_id?: string | null;
  facebook_posted_at?: string | null;
  facebook_reel_id?: string | null;
  instagram_reel_id?: string | null;
  reel_slug?: string | null;
  created_at: string;
  driver_name: string;
  driver_phone: string;
  driver_bio: string;
  driver_id_verified: number;
  driver_license_verified: number;
  driver_rating: number;
  driver_rides_count: number;
  vehicle_make: string | null;
  vehicle_model: string | null;
  vehicle_color: string | null;
  vehicle_plate: string | null;
  driver_created_at: string;
};

function mapTripJoinRow(r: RawTripJoinRow): TripWithDriver {
  return {
    id: r.id,
    driverId: r.driver_id,
    origin: r.origin,
    destination: r.destination,
    tripDate: r.trip_date,
    departureTime: r.departure_time,
    isReturn: Boolean(r.is_return),
    returnTime: r.return_time,
    totalSeats: Number(r.total_seats),
    seatsAvailable: Number(r.seats_available),
    pricingMode: r.pricing_mode,
    priceOneWay: r.price_one_way !== null ? Number(r.price_one_way) : null,
    priceReturn: r.price_return !== null ? Number(r.price_return) : null,
    pickupPoint: r.pickup_point,
    pickupLat:
      r.pickup_lat !== null && r.pickup_lat !== undefined
        ? Number(r.pickup_lat)
        : null,
    pickupLng:
      r.pickup_lng !== null && r.pickup_lng !== undefined
        ? Number(r.pickup_lng)
        : null,
    destLat:
      r.dest_lat !== null && r.dest_lat !== undefined ? Number(r.dest_lat) : null,
    destLng:
      r.dest_lng !== null && r.dest_lng !== undefined ? Number(r.dest_lng) : null,
    notes: r.notes,
    status: r.status,
    shareToFacebook: r.share_to_facebook !== 0,
    facebookPostId: r.facebook_post_id ?? null,
    facebookPostedAt: r.facebook_posted_at ?? null,
    facebookReelId: r.facebook_reel_id ?? null,
    instagramReelId: r.instagram_reel_id ?? null,
    reelSlug: r.reel_slug ?? null,
    createdAt: r.created_at,
    driver: {
      id: r.driver_id,
      name: r.driver_name,
      phone: r.driver_phone,
      bio: r.driver_bio,
      idVerified: Boolean(r.driver_id_verified),
      licenseVerified: Boolean(r.driver_license_verified),
      rating: Number(r.driver_rating),
      ridesCount: Number(r.driver_rides_count),
      vehicleMake: r.vehicle_make,
      vehicleModel: r.vehicle_model,
      vehicleColor: r.vehicle_color,
      vehiclePlate: r.vehicle_plate,
      createdAt: r.driver_created_at,
    },
  };
}

const TRIP_SELECT_SQL = `
  SELECT
    t.*,
    u.name AS driver_name,
    u.phone AS driver_phone,
    u.bio AS driver_bio,
    u.id_verified AS driver_id_verified,
    u.license_verified AS driver_license_verified,
    u.rating AS driver_rating,
    u.rides_count AS driver_rides_count,
    u.vehicle_make,
    u.vehicle_model,
    u.vehicle_color,
    u.vehicle_plate,
    u.created_at AS driver_created_at
  FROM trips t
  JOIN users u ON u.id = t.driver_id
`;

export async function checkDbHealth(): Promise<void> {
  const pool = await ensureDbInitialized();
  await pool.query('SELECT 1 AS ok');
}

export async function listUsers(): Promise<User[]> {
  const pool = await ensureDbInitialized();
  await syncExpiredDriverPassesWithQueryable(pool);
  const res = await pool.query<RawUserRow>(
    'SELECT * FROM users ORDER BY is_driver DESC, name ASC'
  );
  return res.rows.map(mapUserRow);
}

export async function getUserById(id: string): Promise<User | null> {
  const pool = await ensureDbInitialized();
  await syncExpiredDriverPassesWithQueryable(pool, id);
  const res = await pool.query<RawUserRow>('SELECT * FROM users WHERE id = $1', [id]);
  return res.rows[0] ? mapUserRow(res.rows[0]) : null;
}

export function normalizeSaPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('27') && digits.length === 11) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

export function normalizeVehiclePlate(plate: string | null | undefined): string {
  return (plate ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function hashTrialClaim(
  claimType: 'phone' | 'plate',
  normalizedValue: string
): string {
  return crypto
    .createHash('sha256')
    .update(`liftshare-sa-trial:${claimType}:${normalizedValue}`)
    .digest('hex');
}

async function recordTrialClaimsWithQueryable(
  db: Pick<Pool, 'query'>,
  phone: string,
  vehiclePlate?: string | null
): Promise<void> {
  const now = new Date().toISOString();
  const normPhone = normalizeSaPhone(phone);
  const normPlate = normalizeVehiclePlate(vehiclePlate);

  if (normPhone.length >= 9) {
    await db.query(
      `
      INSERT INTO trial_claims (claim_hash, claim_type, claimed_at)
      VALUES ($1, 'phone', $2)
      ON CONFLICT (claim_hash) DO NOTHING
    `,
      [hashTrialClaim('phone', normPhone), now]
    );
  }

  if (normPlate.length >= 3) {
    await db.query(
      `
      INSERT INTO trial_claims (claim_hash, claim_type, claimed_at)
      VALUES ($1, 'plate', $2)
      ON CONFLICT (claim_hash) DO NOTHING
    `,
      [hashTrialClaim('plate', normPlate), now]
    );
  }
}

async function backfillTrialClaimsWithQueryable(
  db: Pick<Pool, 'query'>
): Promise<void> {
  const res = await db.query<{ phone: string; vehicle_plate: string | null }>(
    'SELECT phone, vehicle_plate FROM users WHERE trial_used = 1'
  );
  for (const row of res.rows) {
    await recordTrialClaimsWithQueryable(db, row.phone, row.vehicle_plate);
  }
}

export async function recordTrialClaims(
  phone: string,
  vehiclePlate?: string | null
): Promise<void> {
  const pool = await ensureDbInitialized();
  await recordTrialClaimsWithQueryable(pool, phone, vehiclePlate);
}

export async function hasUsedDriverTrialBefore(
  phone: string,
  vehiclePlate?: string | null
): Promise<{ used: boolean; matchedBy: 'phone' | 'plate' | null }> {
  const pool = await ensureDbInitialized();
  const normPhone = normalizeSaPhone(phone);
  const normPlate = normalizeVehiclePlate(vehiclePlate);

  const hashes: Array<{ type: 'phone' | 'plate'; hash: string }> = [];
  if (normPhone.length >= 9) {
    hashes.push({ type: 'phone', hash: hashTrialClaim('phone', normPhone) });
  }
  if (normPlate.length >= 3) {
    hashes.push({ type: 'plate', hash: hashTrialClaim('plate', normPlate) });
  }

  if (hashes.length > 0) {
    const res = await pool.query<{ claim_hash: string; claim_type: string }>(
      'SELECT claim_hash, claim_type FROM trial_claims WHERE claim_hash = ANY($1::text[])',
      [hashes.map((h) => h.hash)]
    );
    if (res.rows.length > 0) {
      const firstType = res.rows[0].claim_type === 'plate' ? 'plate' : 'phone';
      return { used: true, matchedBy: firstType };
    }
  }

  const usersRes = await pool.query<{ phone: string; vehicle_plate: string | null }>(
    'SELECT phone, vehicle_plate FROM users WHERE trial_used = 1'
  );
  for (const row of usersRes.rows) {
    if (normPhone.length >= 9 && normalizeSaPhone(row.phone) === normPhone) {
      await recordTrialClaimsWithQueryable(pool, row.phone, row.vehicle_plate);
      return { used: true, matchedBy: 'phone' };
    }
    if (
      normPlate.length >= 3 &&
      normalizeVehiclePlate(row.vehicle_plate) === normPlate
    ) {
      await recordTrialClaimsWithQueryable(pool, row.phone, row.vehicle_plate);
      return { used: true, matchedBy: 'plate' };
    }
  }

  return { used: false, matchedBy: null };
}

export async function findDuplicateUserByPhoneOrPlate(
  phone: string,
  vehiclePlate?: string | null,
  excludeUserId?: string
): Promise<{ conflict: 'phone' | 'plate' | null }> {
  const pool = await ensureDbInitialized();
  const normPhone = normalizeSaPhone(phone);
  const normPlate = normalizeVehiclePlate(vehiclePlate);

  const res = await pool.query<{
    id: string;
    phone: string;
    vehicle_plate: string | null;
  }>('SELECT id, phone, vehicle_plate FROM users');

  for (const row of res.rows) {
    if (excludeUserId && row.id === excludeUserId) continue;
    if (normPhone.length >= 9 && normalizeSaPhone(row.phone) === normPhone) {
      return { conflict: 'phone' };
    }
    if (
      normPlate.length >= 3 &&
      normalizeVehiclePlate(row.vehicle_plate) === normPlate
    ) {
      return { conflict: 'plate' };
    }
  }

  return { conflict: null };
}

export async function getUserAuthByPhone(phone: string): Promise<{
  user: User;
  passwordHash: string | null;
} | null> {
  const pool = await ensureDbInitialized();
  const normPhone = normalizeSaPhone(phone);
  if (normPhone.length < 9) return null;

  const res = await pool.query<RawUserRow>('SELECT * FROM users');
  const match = res.rows.find((r) => normalizeSaPhone(r.phone) === normPhone);
  if (!match) return null;

  await syncExpiredDriverPassesWithQueryable(pool, match.id);
  const refreshed = await pool.query<RawUserRow>('SELECT * FROM users WHERE id = $1', [
    match.id,
  ]);
  const row = refreshed.rows[0];
  if (!row) return null;
  return {
    user: mapUserRow(row),
    passwordHash: row.password_hash ?? null,
  };
}

export async function setUserPasswordHash(
  userId: string,
  passwordHash: string
): Promise<void> {
  const pool = await ensureDbInitialized();
  await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [
    passwordHash,
    userId,
  ]);
}

export async function getUserByGoogleSub(googleSub: string): Promise<User | null> {
  const clean = googleSub.trim();
  if (!clean) return null;
  const pool = await ensureDbInitialized();
  const res = await pool.query<RawUserRow>(
    'SELECT * FROM users WHERE google_sub = $1 LIMIT 1',
    [clean]
  );
  const row = res.rows[0];
  if (!row) return null;
  await syncExpiredDriverPassesWithQueryable(pool, row.id);
  const refreshed = await pool.query<RawUserRow>('SELECT * FROM users WHERE id = $1', [
    row.id,
  ]);
  return refreshed.rows[0] ? mapUserRow(refreshed.rows[0]) : null;
}

export async function linkGoogleAccountToUser(
  userId: string,
  googleSub: string,
  email: string
): Promise<{ ok: boolean; error?: string; user?: User }> {
  const cleanSub = googleSub.trim();
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanSub || !cleanEmail) {
    return { ok: false, error: 'Invalid Google account details.' };
  }
  const pool = await ensureDbInitialized();
  const existing = await pool.query<{ id: string }>(
    'SELECT id FROM users WHERE google_sub = $1 LIMIT 1',
    [cleanSub]
  );
  if (existing.rows[0] && existing.rows[0].id !== userId) {
    return {
      ok: false,
      error: 'This Google account is already linked to another LiftShare SA profile.',
    };
  }
  await pool.query(
    'UPDATE users SET google_sub = $1, email = COALESCE(NULLIF(email, \'\'), $2) WHERE id = $3',
    [cleanSub, cleanEmail, userId]
  );
  const updated = await getUserById(userId);
  return updated ? { ok: true, user: updated } : { ok: false, error: 'User not found.' };
}

export async function createUser(input: {
  name: string;
  phone: string;
  bio: string;
  passwordHash: string | null;
  googleSub?: string | null;
  email?: string | null;
  authProvider?: 'local' | 'google';
  isDriver: boolean;
  registrationPlan?: 'trial' | 'monthly_100' | 'weekly_30';
  vehicleMake: string | null;
  vehicleModel: string | null;
  vehicleColor: string | null;
  vehiclePlate: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  popiaConsentAt: string;
  termsAcceptedAt?: string | null;
}): Promise<User> {
  const pool = await ensureDbInitialized();
  const id = `user-${crypto.randomUUID().slice(0, 8)}`;
  const nowDate = new Date();
  const now = nowDate.toISOString();
  const hasVehicle = Boolean(input.vehicleMake && input.vehicleModel && input.vehiclePlate);
  const becomingDriver = input.isDriver || hasVehicle;
  const wantsPaidPlan =
    becomingDriver &&
    (input.registrationPlan === 'monthly_100' || input.registrationPlan === 'weekly_30');
  const driverPlan: DriverPlanState = !becomingDriver
    ? 'none'
    : wantsPaidPlan
      ? 'expired'
      : 'trial';
  const driverPassUntil =
    !becomingDriver || wantsPaidPlan ? null : addDaysIso(nowDate, DRIVER_TRIAL_DAYS);
  const trialUsed = becomingDriver ? 1 : 0;

  await pool.query(
    `
    INSERT INTO users (
      id, name, phone, email, google_sub, auth_provider, bio, password_hash, is_driver, id_verified, license_verified,
      rating, rides_count, vehicle_make, vehicle_model, vehicle_color, vehicle_plate,
      driver_plan, driver_pass_until, trial_used,
      emergency_contact_name, emergency_contact_phone,
      popia_consent_at, popia_consent_version, terms_accepted_at, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26)
  `,
    [
      id,
      input.name,
      input.phone,
      input.email ? input.email.trim().toLowerCase() : null,
      input.googleSub ? input.googleSub.trim() : null,
      input.authProvider ?? 'local',
      input.bio,
      input.passwordHash,
      becomingDriver && !wantsPaidPlan ? 1 : 0,
      0,
      0,
      5.0,
      0,
      input.vehicleMake,
      input.vehicleModel,
      input.vehicleColor,
      input.vehiclePlate,
      driverPlan,
      driverPassUntil,
      trialUsed,
      input.emergencyContactName ?? null,
      input.emergencyContactPhone ?? null,
      input.popiaConsentAt,
      '2026-v1',
      input.termsAcceptedAt ?? input.popiaConsentAt,
      now,
    ]
  );

  if (becomingDriver && driverPlan === 'trial') {
    await recordTrialClaimsWithQueryable(pool, input.phone, input.vehiclePlate);
  }

  const created = await getUserById(id);
  if (!created) throw new Error('Failed to load created user');
  return created;
}

export async function updateUserProfile(
  userId: string,
  input: {
    name: string;
    phone: string;
    bio: string;
    isDriver: boolean;
    idVerified: boolean;
    licenseVerified: boolean;
    vehicleMake: string | null;
    vehicleModel: string | null;
    vehicleColor: string | null;
    vehiclePlate: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
  }
): Promise<User | null> {
  const pool = await ensureDbInitialized();
  await pool.query(
    `
    UPDATE users
    SET name = $1, phone = $2, bio = $3, is_driver = $4, id_verified = $5, license_verified = $6,
        vehicle_make = $7, vehicle_model = $8, vehicle_color = $9, vehicle_plate = $10,
        emergency_contact_name = $11, emergency_contact_phone = $12
    WHERE id = $13
  `,
    [
      input.name,
      input.phone,
      input.bio,
      input.isDriver ? 1 : 0,
      input.idVerified ? 1 : 0,
      input.licenseVerified ? 1 : 0,
      input.vehicleMake,
      input.vehicleModel,
      input.vehicleColor,
      input.vehiclePlate,
      input.emergencyContactName ?? null,
      input.emergencyContactPhone ?? null,
      userId,
    ]
  );

  const hasVehicle = Boolean(input.vehicleMake && input.vehicleModel && input.vehiclePlate);
  if (input.isDriver || hasVehicle) {
    await grantDriverTrialIfEligible(userId);
  }
  return getUserById(userId);
}

export async function grantDriverTrialIfEligible(userId: string): Promise<User | null> {
  const pool = await ensureDbInitialized();
  const user = await getUserById(userId);
  if (!user) return null;
  if (!user.trialUsed && user.driverPlan === 'none') {
    const prior = await hasUsedDriverTrialBefore(user.phone, user.vehiclePlate);
    if (prior.used) {
      await pool.query(
        `
        UPDATE users
        SET is_driver = 0, driver_plan = 'expired', trial_used = 1
        WHERE id = $1
      `,
        [userId]
      );
      return getUserById(userId);
    }

    const until = addDaysIso(new Date(), DRIVER_TRIAL_DAYS);
    await pool.query(
      `
      UPDATE users
      SET is_driver = 1, driver_plan = 'trial', driver_pass_until = $1, trial_used = 1
      WHERE id = $2
    `,
      [until, userId]
    );
    await recordTrialClaimsWithQueryable(pool, user.phone, user.vehiclePlate);
  }
  return getUserById(userId);
}

export async function listTrips(filters: TripFilters = {}): Promise<TripWithDriver[]> {
  const pool = await ensureDbInitialized();
  const clauses: string[] = ["t.status != 'cancelled'"];
  const params: (string | number)[] = [];
  const pushParam = (val: string | number) => {
    params.push(val);
    return `$${params.length}`;
  };

  if (filters.origin?.trim()) {
    const p = pushParam(`%${filters.origin.trim().toLowerCase()}%`);
    clauses.push(`LOWER(t.origin) LIKE ${p}`);
  }
  if (filters.destination?.trim()) {
    const p = pushParam(`%${filters.destination.trim().toLowerCase()}%`);
    clauses.push(`LOWER(t.destination) LIKE ${p}`);
  }
  if (filters.date?.trim()) {
    const p = pushParam(filters.date.trim());
    clauses.push(`t.trip_date = ${p}`);
  }
  if (filters.tripType === 'one_way') {
    clauses.push('t.is_return = 0');
  } else if (filters.tripType === 'return') {
    clauses.push('t.is_return = 1');
  }
  if (filters.onlyAvailable) {
    clauses.push('t.seats_available > 0');
  }
  if (filters.q?.trim()) {
    const p = pushParam(`%${filters.q.trim().toLowerCase()}%`);
    clauses.push(
      `(LOWER(t.origin) LIKE ${p} OR LOWER(t.destination) LIKE ${p} OR LOWER(t.pickup_point) LIKE ${p} OR LOWER(t.notes) LIKE ${p} OR LOWER(u.name) LIKE ${p})`
    );
  }

  let orderBy = 't.trip_date ASC, t.departure_time ASC';
  if (filters.sort === 'price_asc') {
    orderBy =
      "CASE WHEN t.pricing_mode = 'fixed' THEN COALESCE(t.price_one_way, 999999) ELSE 999999 END ASC, t.trip_date ASC, t.departure_time ASC";
  } else if (filters.sort === 'seats_desc') {
    orderBy = 't.seats_available DESC, t.trip_date ASC, t.departure_time ASC';
  }

  const sql = `${TRIP_SELECT_SQL} WHERE ${clauses.join(' AND ')} ORDER BY ${orderBy}`;
  const res = await pool.query<RawTripJoinRow>(sql, params);
  let mapped = res.rows.map(mapTripJoinRow);

  if (
    typeof filters.lat === 'number' &&
    Number.isFinite(filters.lat) &&
    typeof filters.lng === 'number' &&
    Number.isFinite(filters.lng)
  ) {
    const userLat = filters.lat;
    const userLng = filters.lng;
    mapped = mapped.map((t) => ({
      ...t,
      distanceKm:
        t.pickupLat !== null && t.pickupLng !== null
          ? Number(haversineKm(userLat, userLng, t.pickupLat, t.pickupLng).toFixed(2))
          : null,
    }));

    if (filters.sort === 'nearest') {
      mapped.sort((a, b) => {
        const da = a.distanceKm ?? Number.POSITIVE_INFINITY;
        const dbDist = b.distanceKm ?? Number.POSITIVE_INFINITY;
        if (da !== dbDist) return da - dbDist;
        return `${a.tripDate} ${a.departureTime}`.localeCompare(
          `${b.tripDate} ${b.departureTime}`
        );
      });
    }
  }

  return mapped;
}

export async function getTripById(id: string): Promise<TripWithDriver | null> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<RawTripJoinRow>(
    `${TRIP_SELECT_SQL} WHERE t.id = $1`,
    [id]
  );
  return res.rows[0] ? mapTripJoinRow(res.rows[0]) : null;
}

export async function createTrip(input: {
  driverId: string;
  origin: string;
  destination: string;
  tripDate: string;
  departureTime: string;
  isReturn: boolean;
  returnTime: string | null;
  totalSeats: number;
  pricingMode: PricingMode;
  priceOneWay: number | null;
  priceReturn: number | null;
  pickupPoint: string;
  pickupLat: number | null;
  pickupLng: number | null;
  destLat: number | null;
  destLng: number | null;
  notes: string;
  shareToFacebook?: boolean;
}): Promise<TripWithDriver> {
  const pool = await ensureDbInitialized();
  const id = `trip-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const shareToFb = input.shareToFacebook === false ? 0 : 1;

  await pool.query(
    `
    INSERT INTO trips (
      id, driver_id, origin, destination, trip_date, departure_time,
      is_return, return_time, total_seats, seats_available,
      pricing_mode, price_one_way, price_return, pickup_point,
      pickup_lat, pickup_lng, dest_lat, dest_lng, notes, share_to_facebook, status, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'active',$21)
  `,
    [
      id,
      input.driverId,
      input.origin,
      input.destination,
      input.tripDate,
      input.departureTime,
      input.isReturn ? 1 : 0,
      input.returnTime,
      input.totalSeats,
      input.totalSeats,
      input.pricingMode,
      input.priceOneWay,
      input.priceReturn,
      input.pickupPoint,
      input.pickupLat,
      input.pickupLng,
      input.destLat,
      input.destLng,
      input.notes,
      shareToFb,
      now,
    ]
  );

  const created = await getTripById(id);
  if (!created) throw new Error('Failed to load created trip');
  return created;
}

export async function updateInlineDriverVehicle(
  userId: string,
  make: string,
  model: string,
  color: string,
  plate: string
): Promise<void> {
  const pool = await ensureDbInitialized();
  await pool.query(
    `
    UPDATE users
    SET is_driver = 1,
        vehicle_make = $1, vehicle_model = $2, vehicle_color = $3, vehicle_plate = $4
    WHERE id = $5
  `,
    [make, model, color || 'White', plate, userId]
  );
  await grantDriverTrialIfEligible(userId);
}

export async function countActiveTripsForDriver(driverId: string): Promise<number> {
  const pool = await ensureDbInitialized();
  const todayIso = getRelativeIsoDate(0);
  const res = await pool.query<{ cnt: string }>(
    `
    SELECT COUNT(*) AS cnt
    FROM trips
    WHERE driver_id = $1
      AND status = 'active'
      AND trip_date >= $2
  `,
    [driverId, todayIso]
  );
  return Number(res.rows[0]?.cnt ?? 0);
}

export async function hasConfirmedRequestForTrip(
  tripId: string,
  passengerId: string
): Promise<boolean> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{ cnt: string }>(
    `
    SELECT COUNT(*) AS cnt
    FROM ride_requests
    WHERE trip_id = $1 AND passenger_id = $2 AND status = 'confirmed'
  `,
    [tripId, passengerId]
  );
  return Number(res.rows[0]?.cnt ?? 0) > 0;
}

export async function listConfirmedTripIdsForPassenger(
  passengerId: string
): Promise<Set<string>> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{ trip_id: string }>(
    `
    SELECT DISTINCT trip_id
    FROM ride_requests
    WHERE passenger_id = $1 AND status = 'confirmed'
  `,
    [passengerId]
  );
  return new Set(res.rows.map((r) => r.trip_id));
}

export async function deleteTrip(id: string): Promise<void> {
  const pool = await ensureDbInitialized();
  await pool.query('DELETE FROM trips WHERE id = $1', [id]);
}

export async function getMessagesForRequest(requestId: string): Promise<ChatMessage[]> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{
    id: string;
    request_id: string;
    sender_id: string;
    sender_name: string;
    body: string;
    is_system: number;
    location_lat: number | null;
    location_lng: number | null;
    location_label: string | null;
    created_at: string;
  }>(
    `
    SELECT m.*, u.name AS sender_name
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    WHERE m.request_id = $1
    ORDER BY m.created_at ASC, m.id ASC
  `,
    [requestId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    requestId: r.request_id,
    senderId: r.sender_id,
    senderName: r.sender_name,
    body: r.body,
    isSystem: Boolean(r.is_system),
    locationLat:
      r.location_lat !== null && r.location_lat !== undefined
        ? Number(r.location_lat)
        : null,
    locationLng:
      r.location_lng !== null && r.location_lng !== undefined
        ? Number(r.location_lng)
        : null,
    locationLabel: r.location_label ?? null,
    createdAt: r.created_at,
  }));
}

export async function addChatMessage(input: {
  requestId: string;
  senderId: string;
  body: string;
  locationLat: number | null;
  locationLng: number | null;
  locationLabel: string | null;
}): Promise<ChatMessage[]> {
  const pool = await ensureDbInitialized();
  const now = new Date().toISOString();
  const msgId = `msg-${crypto.randomUUID().slice(0, 8)}`;

  await pool.query(
    `
    INSERT INTO messages (
      id, request_id, sender_id, body, is_system, location_lat, location_lng, location_label, created_at
    ) VALUES ($1,$2,$3,$4,0,$5,$6,$7,$8)
  `,
    [
      msgId,
      input.requestId,
      input.senderId,
      input.body,
      input.locationLat,
      input.locationLng,
      input.locationLabel,
      now,
    ]
  );

  await pool.query('UPDATE ride_requests SET updated_at = $1 WHERE id = $2', [
    now,
    input.requestId,
  ]);

  return getMessagesForRequest(input.requestId);
}

export async function buildRequestWithDetails(
  requestId: string
): Promise<RideRequestWithDetails | null> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{
    id: string;
    trip_id: string;
    passenger_id: string;
    trip_option: TripOption;
    seats_requested: number;
    agreed_fee: number | null;
    status: RequestStatus;
    created_at: string;
    updated_at: string;
  }>('SELECT * FROM ride_requests WHERE id = $1', [requestId]);

  const row = res.rows[0];
  if (!row) return null;

  const [trip, passenger, messages] = await Promise.all([
    getTripById(row.trip_id),
    getUserById(row.passenger_id),
    getMessagesForRequest(row.id),
  ]);

  if (!trip || !passenger) return null;

  return {
    id: row.id,
    tripId: row.trip_id,
    passengerId: row.passenger_id,
    tripOption: row.trip_option,
    seatsRequested: Number(row.seats_requested),
    agreedFee: row.agreed_fee !== null ? Number(row.agreed_fee) : null,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    trip,
    passenger,
    lastMessage: messages.length > 0 ? messages[messages.length - 1] : null,
  };
}

export async function listRequestsForUser(
  userId: string
): Promise<RideRequestWithDetails[]> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{ id: string }>(
    `
    SELECT rr.id
    FROM ride_requests rr
    JOIN trips t ON t.id = rr.trip_id
    WHERE rr.passenger_id = $1 OR t.driver_id = $1
    ORDER BY rr.updated_at DESC
  `,
    [userId]
  );

  const items = await Promise.all(
    res.rows.map((r) => buildRequestWithDetails(r.id))
  );
  return items.filter((item): item is RideRequestWithDetails => item !== null);
}

export async function listRequestsForTrip(
  tripId: string
): Promise<RideRequestWithDetails[]> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{ id: string }>(
    'SELECT id FROM ride_requests WHERE trip_id = $1 ORDER BY updated_at DESC',
    [tripId]
  );

  const items = await Promise.all(
    res.rows.map((r) => buildRequestWithDetails(r.id))
  );
  return items.filter((item): item is RideRequestWithDetails => item !== null);
}

export async function createRideRequest(input: {
  trip: TripWithDriver;
  passengerId: string;
  tripOption: TripOption;
  seatsRequested: number;
  openingMessage: string;
}): Promise<{ request: RideRequestWithDetails; alreadyExists: boolean }> {
  const pool = await ensureDbInitialized();
  const existing = await pool.query<{ id: string }>(
    `
    SELECT id FROM ride_requests
    WHERE trip_id = $1 AND passenger_id = $2 AND status IN ('pending', 'confirmed')
  `,
    [input.trip.id, input.passengerId]
  );

  if (existing.rows[0]) {
    const existingDetails = await buildRequestWithDetails(existing.rows[0].id);
    if (existingDetails) {
      return { request: existingDetails, alreadyExists: true };
    }
  }

  const initialFee =
    input.trip.pricingMode === 'fixed'
      ? input.tripOption === 'return'
        ? input.trip.priceReturn ??
        (input.trip.priceOneWay ? input.trip.priceOneWay * 2 : null)
        : input.trip.priceOneWay
      : null;

  const reqId = `req-${crypto.randomUUID().slice(0, 8)}`;
  const msgId = `msg-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  const defaultMsg =
    input.tripOption === 'return'
      ? `Hi ${input.trip.driver.name.split(' ')[0]}, I'd like to request ${input.seatsRequested} return seat(s) for ${input.trip.origin} ↔ ${input.trip.destination} on ${input.trip.tripDate} (${input.trip.departureTime} / ${input.trip.returnTime}). Where is the best spot to meet?`
      : `Hi ${input.trip.driver.name.split(' ')[0]}, I'd like to request ${input.seatsRequested} one-way seat(s) from ${input.trip.origin} to ${input.trip.destination} on ${input.trip.tripDate} at ${input.trip.departureTime}. Where is the best spot to meet?`;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `
      INSERT INTO ride_requests (
        id, trip_id, passenger_id, trip_option, seats_requested, agreed_fee, status, created_at, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,$8)
    `,
      [
        reqId,
        input.trip.id,
        input.passengerId,
        input.tripOption,
        input.seatsRequested,
        initialFee,
        now,
        now,
      ]
    );

    await client.query(
      `
      INSERT INTO messages (id, request_id, sender_id, body, is_system, created_at)
      VALUES ($1,$2,$3,$4,0,$5)
    `,
      [msgId, reqId, input.passengerId, input.openingMessage || defaultMsg, now]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const created = await buildRequestWithDetails(reqId);
  if (!created) throw new Error('Failed to load created request');
  return { request: created, alreadyExists: false };
}

export async function updateRideRequestAction(input: {
  requestId: string;
  actorId: string;
  isDriver: boolean;
  action: 'confirm' | 'decline' | 'cancel' | 'set_fee';
  agreedFee?: number | null;
}): Promise<{
  ok: true;
  request: RideRequestWithDetails;
  messages: ChatMessage[];
} | {
  ok: false;
  status: number;
  error: string;
}> {
  const pool = await ensureDbInitialized();
  const reqDetails = await buildRequestWithDetails(input.requestId);
  if (!reqDetails) {
    return { ok: false, status: 404, error: 'Request not found' };
  }

  const now = new Date().toISOString();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    if (input.action === 'confirm') {
      if (reqDetails.status === 'confirmed') {
        await client.query('ROLLBACK');
        return {
          ok: true,
          request: reqDetails,
          messages: await getMessagesForRequest(input.requestId),
        };
      }
      if (reqDetails.status !== 'pending') {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 409,
          error: `Cannot confirm a ${reqDetails.status} request.`,
        };
      }

      const tripRes = await client.query<{ seats_available: number }>(
        'SELECT seats_available FROM trips WHERE id = $1 FOR UPDATE',
        [reqDetails.tripId]
      );
      const freshTrip = tripRes.rows[0];
      if (!freshTrip || freshTrip.seats_available < reqDetails.seatsRequested) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 409,
          error: 'Not enough seats left on this trip.',
        };
      }

      const feeInput =
        input.agreedFee !== undefined ? input.agreedFee : reqDetails.agreedFee;
      const newSeats = freshTrip.seats_available - reqDetails.seatsRequested;
      const newTripStatus = newSeats <= 0 ? 'full' : 'active';

      await client.query(
        'UPDATE trips SET seats_available = $1, status = $2 WHERE id = $3',
        [newSeats, newTripStatus, reqDetails.tripId]
      );
      await client.query(
        'UPDATE ride_requests SET status = $1, agreed_fee = $2, updated_at = $3 WHERE id = $4',
        ['confirmed', feeInput, now, input.requestId]
      );

      const timeSummary =
        reqDetails.tripOption === 'return' && reqDetails.trip.returnTime
          ? `${reqDetails.trip.departureTime} depart · ${reqDetails.trip.returnTime} return`
          : `${reqDetails.trip.departureTime} depart (one-way)`;
      const feeText = feeInput !== null ? ` · Fuel share: R${feeInput}` : '';
      const sysMsg = `Seat confirmed (${reqDetails.seatsRequested} seat${reqDetails.seatsRequested > 1 ? 's' : ''}) for ${reqDetails.trip.origin} → ${reqDetails.trip.destination} on ${reqDetails.trip.tripDate} (${timeSummary})${feeText}. Pickup: ${reqDetails.trip.pickupPoint}.`;

      await client.query(
        'INSERT INTO messages (id, request_id, sender_id, body, is_system, created_at) VALUES ($1,$2,$3,$4,1,$5)',
        [
          `msg-${crypto.randomUUID().slice(0, 8)}`,
          input.requestId,
          input.actorId,
          sysMsg,
          now,
        ]
      );
    } else if (input.action === 'decline') {
      if (reqDetails.status !== 'pending') {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 409,
          error: `Cannot decline a ${reqDetails.status} request.`,
        };
      }
      await client.query(
        "UPDATE ride_requests SET status = 'declined', updated_at = $1 WHERE id = $2",
        [now, input.requestId]
      );
      await client.query(
        'INSERT INTO messages (id, request_id, sender_id, body, is_system, created_at) VALUES ($1,$2,$3,$4,1,$5)',
        [
          `msg-${crypto.randomUUID().slice(0, 8)}`,
          input.requestId,
          input.actorId,
          'Driver declined this seat request.',
          now,
        ]
      );
    } else if (input.action === 'cancel') {
      if (reqDetails.status === 'cancelled' || reqDetails.status === 'declined') {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 409,
          error: `Request is already ${reqDetails.status}.`,
        };
      }
      if (reqDetails.status === 'confirmed') {
        await client.query(
          "UPDATE trips SET seats_available = LEAST(total_seats, seats_available + $1), status = 'active' WHERE id = $2",
          [reqDetails.seatsRequested, reqDetails.tripId]
        );
      }
      await client.query(
        "UPDATE ride_requests SET status = 'cancelled', updated_at = $1 WHERE id = $2",
        [now, input.requestId]
      );
      const who = input.isDriver ? 'Driver' : 'Passenger';
      await client.query(
        'INSERT INTO messages (id, request_id, sender_id, body, is_system, created_at) VALUES ($1,$2,$3,$4,1,$5)',
        [
          `msg-${crypto.randomUUID().slice(0, 8)}`,
          input.requestId,
          input.actorId,
          `${who} cancelled this seat request.`,
          now,
        ]
      );
    } else if (input.action === 'set_fee') {
      await client.query(
        'UPDATE ride_requests SET agreed_fee = $1, updated_at = $2 WHERE id = $3',
        [input.agreedFee ?? 0, now, input.requestId]
      );
      await client.query(
        'INSERT INTO messages (id, request_id, sender_id, body, is_system, created_at) VALUES ($1,$2,$3,$4,1,$5)',
        [
          `msg-${crypto.randomUUID().slice(0, 8)}`,
          input.requestId,
          input.actorId,
          `Driver proposed a fuel contribution of R${input.agreedFee ?? 0} (${reqDetails.tripOption === 'return' ? 'return' : 'one-way'}).`,
          now,
        ]
      );
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const [updated, messages] = await Promise.all([
    buildRequestWithDetails(input.requestId),
    getMessagesForRequest(input.requestId),
  ]);
  if (!updated) {
    return { ok: false, status: 404, error: 'Request not found after update' };
  }
  return { ok: true, request: updated, messages };
}

type RawPaymentJoinRow = {
  id: string;
  user_id: string | null;
  user_name: string | null;
  plan_id: DriverPlanId;
  amount_zar: number;
  provider: PaymentProvider;
  reference: string;
  status: PaymentStatus;
  note: string;
  created_at: string;
  paid_at: string | null;
};

function mapPaymentRow(r: RawPaymentJoinRow): Payment {
  return {
    id: r.id,
    userId: r.user_id,
    userName: r.user_name ?? 'Anonymized (POPIA)',
    planId: r.plan_id,
    amountZar: Number(r.amount_zar),
    provider: r.provider,
    reference: r.reference,
    status: r.status,
    note: r.note,
    createdAt: r.created_at,
    paidAt: r.paid_at,
  };
}

export async function createPayment(input: {
  userId: string;
  planId: DriverPlanId;
  amountZar: number;
  provider: PaymentProvider;
  reference: string;
  status: PaymentStatus;
  note?: string;
}): Promise<Payment> {
  const pool = await ensureDbInitialized();
  const id = `pay-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  await pool.query(
    `
    INSERT INTO payments (id, user_id, plan_id, amount_zar, provider, reference, status, note, created_at, paid_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NULL)
  `,
    [
      id,
      input.userId,
      input.planId,
      input.amountZar,
      input.provider,
      input.reference,
      input.status,
      input.note ?? '',
      now,
    ]
  );

  const created = await getPaymentById(id);
  if (!created) throw new Error('Failed to retrieve created payment');
  return created;
}

export async function getPaymentById(id: string): Promise<Payment | null> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<RawPaymentJoinRow>(
    `
    SELECT p.*, u.name AS user_name
    FROM payments p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.id = $1
  `,
    [id]
  );
  return res.rows[0] ? mapPaymentRow(res.rows[0]) : null;
}

export async function getPaymentByReference(reference: string): Promise<Payment | null> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<RawPaymentJoinRow>(
    `
    SELECT p.*, u.name AS user_name
    FROM payments p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.reference = $1
  `,
    [reference]
  );
  return res.rows[0] ? mapPaymentRow(res.rows[0]) : null;
}

export async function listPayments(userId?: string): Promise<Payment[]> {
  const pool = await ensureDbInitialized();
  const res = userId
    ? await pool.query<RawPaymentJoinRow>(
      `
      SELECT p.*, u.name AS user_name
      FROM payments p
      LEFT JOIN users u ON u.id = p.user_id
      WHERE p.user_id = $1
      ORDER BY p.created_at DESC
    `,
      [userId]
    )
    : await pool.query<RawPaymentJoinRow>(
      `
      SELECT p.*, u.name AS user_name
      FROM payments p
      LEFT JOIN users u ON u.id = p.user_id
      ORDER BY p.created_at DESC
    `
    );
  return res.rows.map(mapPaymentRow);
}

export async function approvePaymentAndExtendPass(
  paymentId: string,
  note?: string
): Promise<{ payment: Payment; user: User } | null> {
  const pool = await ensureDbInitialized();
  const existing = await getPaymentById(paymentId);
  if (!existing || !existing.userId) return null;

  if (existing.status === 'paid') {
    const user = await getUserById(existing.userId);
    if (!user) return null;
    return { payment: existing, user };
  }

  const plan = DRIVER_PLANS[existing.planId] ?? DRIVER_PLANS.monthly_100;
  const user = await getUserById(existing.userId);
  if (!user) return null;

  const now = new Date().toISOString();
  const currentActiveUntil =
    user.driverPlan === 'expired' ? null : user.driverPassUntil;
  const newUntil = calculateExtendedExpiry(currentActiveUntil, plan.durationDays);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `
      UPDATE payments
      SET status = 'paid', paid_at = $1, note = COALESCE(NULLIF($2, ''), note)
      WHERE id = $3
    `,
      [now, note ?? '', paymentId]
    );
    await client.query(
      `
      UPDATE users
      SET is_driver = 1,
          driver_plan = $1,
          driver_pass_until = $2,
          trial_used = 1
      WHERE id = $3
    `,
      [plan.id, newUntil, existing.userId]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const [updatedPayment, updatedUser] = await Promise.all([
    getPaymentById(paymentId),
    getUserById(existing.userId),
  ]);
  if (!updatedPayment || !updatedUser) return null;
  return { payment: updatedPayment, user: updatedUser };
}

export async function rejectPayment(
  paymentId: string,
  note?: string
): Promise<Payment | null> {
  const pool = await ensureDbInitialized();
  const existing = await getPaymentById(paymentId);
  if (!existing) return null;

  await pool.query(
    `
    UPDATE payments
    SET status = 'rejected', note = COALESCE(NULLIF($1, ''), note)
    WHERE id = $2
  `,
    [note ?? 'Payment rejected by admin', paymentId]
  );

  return getPaymentById(paymentId);
}

export async function adminUpdateDriverPass(
  userId: string,
  action:
    | 'grant_monthly'
    | 'grant_weekly'
    | 'grant_trial'
    | 'grant_12m_free'
    | 'expire'
    | 'toggle_verified'
): Promise<User | null> {
  const pool = await ensureDbInitialized();
  const user = await getUserById(userId);
  if (!user) return null;

  const now = new Date();
  if (action === 'grant_monthly' || action === 'grant_weekly') {
    const plan =
      action === 'grant_monthly' ? DRIVER_PLANS.monthly_100 : DRIVER_PLANS.weekly_30;
    const currentActiveUntil =
      user.driverPlan === 'expired' ? null : user.driverPassUntil;
    const newUntil = calculateExtendedExpiry(currentActiveUntil, plan.durationDays);
    const ref = `LS-ADM-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `
        UPDATE users
        SET is_driver = 1,
            driver_plan = $1, driver_pass_until = $2, trial_used = 1
        WHERE id = $3
      `,
        [plan.id, newUntil, userId]
      );
      await client.query(
        `
        INSERT INTO payments (id, user_id, plan_id, amount_zar, provider, reference, status, note, created_at, paid_at)
        VALUES ($1,$2,$3,$4,'admin',$5,'paid','Activated by Admin',$6,$7)
      `,
        [
          `pay-${crypto.randomUUID().slice(0, 8)}`,
          userId,
          plan.id,
          plan.amountZar,
          ref,
          now.toISOString(),
          now.toISOString(),
        ]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } else if (action === 'grant_trial') {
    await pool.query(
      `
      UPDATE users
      SET is_driver = 1,
          driver_plan = 'trial', driver_pass_until = $1, trial_used = 1
      WHERE id = $2
    `,
      [addDaysIso(now, DRIVER_TRIAL_DAYS), userId]
    );
  } else if (action === 'grant_12m_free') {
    const currentActiveUntil =
      user.driverPlan === 'expired' ? null : user.driverPassUntil;
    const newUntil = calculateExtendedExpiry(currentActiveUntil, 365);
    await pool.query(
      `
      UPDATE users
      SET is_driver = 1,
          driver_plan = 'trial', driver_pass_until = $1, trial_used = 1
      WHERE id = $2
    `,
      [newUntil, userId]
    );
  } else if (action === 'expire') {
    await pool.query(
      `
      UPDATE users
      SET is_driver = 0, driver_plan = 'expired', driver_pass_until = $1, trial_used = 1
      WHERE id = $2
    `,
      [addDaysIso(now, -1), userId]
    );
  } else if (action === 'toggle_verified') {
    const nextVal = user.idVerified && user.licenseVerified ? 0 : 1;
    await pool.query(
      'UPDATE users SET id_verified = $1, license_verified = $2 WHERE id = $3',
      [nextVal, nextVal, userId]
    );
  }

  return getUserById(userId);
}

// ==========================================
// POPIA Act (Act 4 of 2013) Data Rights & Safe Erasure
// ==========================================

type RawPopiaRow = {
  id: string;
  user_id: string | null;
  user_name_snapshot: string;
  user_phone: string | null;
  is_driver: number | null;
  vehicle_plate: string | null;
  reason: string;
  status: PopiaErasureStatus;
  requested_at: string;
  processed_at: string | null;
  processed_by: string | null;
  audit_summary: string;
};

function mapPopiaRow(r: RawPopiaRow): PopiaErasureRequest {
  return {
    id: r.id,
    userId: r.user_id,
    userName: r.user_name_snapshot,
    userPhone: r.user_phone ?? null,
    isDriver: Boolean(r.is_driver),
    vehiclePlate: r.vehicle_plate ?? null,
    reason: r.reason,
    status: r.status,
    requestedAt: r.requested_at,
    processedAt: r.processed_at,
    processedBy: r.processed_by,
    auditSummary: r.audit_summary,
  };
}

export async function getPopiaErasureRequestById(
  id: string
): Promise<PopiaErasureRequest | null> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<RawPopiaRow>(
    `
    SELECT p.*, u.phone AS user_phone, u.is_driver AS is_driver, u.vehicle_plate AS vehicle_plate
    FROM popia_erasure_requests p
    LEFT JOIN users u ON u.id = p.user_id
    WHERE p.id = $1
  `,
    [id]
  );
  return res.rows[0] ? mapPopiaRow(res.rows[0]) : null;
}

export async function listPopiaErasureRequests(): Promise<PopiaErasureRequest[]> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<RawPopiaRow>(`
    SELECT p.*, u.phone AS user_phone, u.is_driver AS is_driver, u.vehicle_plate AS vehicle_plate
    FROM popia_erasure_requests p
    LEFT JOIN users u ON u.id = p.user_id
    ORDER BY
      CASE WHEN p.status = 'pending' THEN 0 ELSE 1 END ASC,
      p.requested_at DESC
  `);
  return res.rows.map(mapPopiaRow);
}

export async function requestPopiaErasure(
  userId: string,
  reason: string
): Promise<PopiaErasureRequest> {
  const pool = await ensureDbInitialized();
  const user = await getUserById(userId);
  if (!user) throw new Error('User not found');

  const now = new Date().toISOString();
  const cleanReason =
    reason.trim() || 'Requested removal of personal & vehicle info under POPIA Section 24';

  const existingRes = await pool.query<{ id: string }>(
    "SELECT id FROM popia_erasure_requests WHERE user_id = $1 AND status = 'pending'",
    [userId]
  );

  const client = await pool.connect();
  let reqId: string;
  try {
    await client.query('BEGIN');
    if (existingRes.rows[0]) {
      reqId = existingRes.rows[0].id;
      await client.query(
        'UPDATE popia_erasure_requests SET reason = $1, requested_at = $2 WHERE id = $3',
        [cleanReason, now, reqId]
      );
    } else {
      reqId = `popia-${crypto.randomUUID().slice(0, 8)}`;
      await client.query(
        `
        INSERT INTO popia_erasure_requests (
          id, user_id, user_name_snapshot, reason, status, requested_at, audit_summary
        ) VALUES ($1,$2,$3,$4,'pending',$5,'')
      `,
        [reqId, userId, user.name, cleanReason, now]
      );
    }

    await client.query(
      'UPDATE users SET deletion_requested_at = $1, deletion_reason = $2 WHERE id = $3',
      [now, cleanReason, userId]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const created = await getPopiaErasureRequestById(reqId);
  if (!created) throw new Error('Failed to retrieve POPIA erasure request');
  return created;
}

export async function exportUserPersonalData(userId: string) {
  const pool = await ensureDbInitialized();
  const user = await getUserById(userId);
  if (!user) return null;

  const [tripsRes, reqsRes, msgsRes, payments] = await Promise.all([
    pool.query('SELECT * FROM trips WHERE driver_id = $1 ORDER BY created_at DESC', [
      userId,
    ]),
    pool.query(
      'SELECT * FROM ride_requests WHERE passenger_id = $1 ORDER BY created_at DESC',
      [userId]
    ),
    pool.query('SELECT * FROM messages WHERE sender_id = $1 ORDER BY created_at ASC', [
      userId,
    ]),
    listPayments(userId),
  ]);

  return {
    exportedAt: new Date().toISOString(),
    popiaNotice:
      'Personal information export provided under POPIA Section 23 (Act 4 of 2013).',
    profile: user,
    postedTrips: tripsRes.rows,
    passengerRequests: reqsRes.rows,
    sentMessages: msgsRes.rows,
    driverPassPayments: payments,
  };
}

export async function executePopiaUserErasure(
  userId: string,
  processedBy = 'admin'
): Promise<{
  erased: boolean;
  auditSummary: string;
  request?: PopiaErasureRequest;
} | null> {
  const pool = await ensureDbInitialized();
  const user = await getUserById(userId);
  if (!user) return null;

  const now = new Date().toISOString();
  const client = await pool.connect();
  let auditSummary = '';
  let auditReqId = '';

  try {
    await client.query('BEGIN');

    // 1. Restore seats on other drivers' trips where this user had confirmed passenger bookings
    const confirmedBookings = await client.query<{
      trip_id: string;
      seats_requested: number;
    }>(
      "SELECT trip_id, seats_requested FROM ride_requests WHERE passenger_id = $1 AND status = 'confirmed'",
      [userId]
    );
    for (const row of confirmedBookings.rows) {
      await client.query(
        "UPDATE trips SET seats_available = LEAST(total_seats, seats_available + $1), status = 'active' WHERE id = $2",
        [row.seats_requested, row.trip_id]
      );
    }

    // 2. Count records being permanently wiped for non-PII compliance audit summary
    const tripsDel = await client.query(
      'DELETE FROM trips WHERE driver_id = $1 RETURNING id',
      [userId]
    );
    const reqsDel = await client.query(
      'DELETE FROM ride_requests WHERE passenger_id = $1 RETURNING id',
      [userId]
    );
    const msgsDel = await client.query(
      'DELETE FROM messages WHERE sender_id = $1 RETURNING id',
      [userId]
    );

    // 3. Anonymize statutory payment ledger rows (strip user link & PII notes while preserving revenue totals)
    const payAnon = await client.query(
      "UPDATE payments SET user_id = NULL, note = 'Anonymized per POPIA erasure' WHERE user_id = $1 RETURNING id",
      [userId]
    );

    // 4. Build non-PII compliance audit summary
    auditSummary = `Erased user profile & vehicle PII, ${tripsDel.rowCount ?? 0} trip(s), ${reqsDel.rowCount ?? 0} ride request(s), ${msgsDel.rowCount ?? 0} message(s); anonymized ${payAnon.rowCount ?? 0} payment record(s).`;

    // 5. Update any existing pending POPIA request(s) for this user OR record a direct admin erasure audit entry
    const pendingRes = await client.query<{ id: string }>(
      "SELECT id FROM popia_erasure_requests WHERE user_id = $1 AND status = 'pending'",
      [userId]
    );

    if (pendingRes.rows.length > 0) {
      auditReqId = pendingRes.rows[0].id;
      await client.query(
        `
        UPDATE popia_erasure_requests
        SET user_id = NULL,
            user_name_snapshot = '[Erased under POPIA]',
            reason = '[Cleared]',
            status = 'completed',
            processed_at = $1,
            processed_by = $2,
            audit_summary = $3
        WHERE user_id = $4 AND status = 'pending'
      `,
        [now, processedBy, auditSummary, userId]
      );
    } else {
      auditReqId = `popia-${crypto.randomUUID().slice(0, 8)}`;
      await client.query(
        `
        INSERT INTO popia_erasure_requests (
          id, user_id, user_name_snapshot, reason, status, requested_at, processed_at, processed_by, audit_summary
        ) VALUES ($1,NULL,'[Erased under POPIA]','Admin-initiated POPIA erasure','completed',$2,$3,$4,$5)
      `,
        [auditReqId, now, now, processedBy, auditSummary]
      );
    }

    // 6. Permanently delete the user record
    await client.query('DELETE FROM users WHERE id = $1', [userId]);

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const auditReq = await getPopiaErasureRequestById(auditReqId);
  return {
    erased: true,
    auditSummary,
    request: auditReq ?? undefined,
  };
}

export async function rejectPopiaErasureRequest(
  requestId: string,
  processedBy = 'admin'
): Promise<PopiaErasureRequest | null> {
  const pool = await ensureDbInitialized();
  const existing = await getPopiaErasureRequestById(requestId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `
      UPDATE popia_erasure_requests
      SET status = 'rejected',
          processed_at = $1,
          processed_by = $2,
          audit_summary = 'Request dismissed by administrator'
      WHERE id = $3
    `,
      [now, processedBy, requestId]
    );
    if (existing.userId) {
      await client.query(
        'UPDATE users SET deletion_requested_at = NULL, deletion_reason = NULL WHERE id = $1',
        [existing.userId]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  return getPopiaErasureRequestById(requestId);
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent: string;
  createdAt: string;
  updatedAt: string;
}

interface RawPushSubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string;
  created_at: string;
  updated_at: string;
}

function mapPushSubscriptionRow(row: RawPushSubscriptionRow): PushSubscriptionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    endpoint: row.endpoint,
    p256dh: row.p256dh,
    auth: row.auth,
    userAgent: row.user_agent,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getOrCreateVapidKeys(
  generator: () => { publicKey: string; privateKey: string }
): Promise<{ publicKey: string; privateKey: string }> {
  const pool = await ensureDbInitialized();
  const existing = await pool.query<{ key: string; value: string }>(
    "SELECT key, value FROM app_settings WHERE key IN ('vapid_public_key', 'vapid_private_key')"
  );
  const map = new Map(existing.rows.map((r) => [r.key, r.value]));
  const pub = map.get('vapid_public_key');
  const priv = map.get('vapid_private_key');
  if (pub && priv) {
    return { publicKey: pub, privateKey: priv };
  }

  const generated = generator();
  const now = new Date().toISOString();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `
      INSERT INTO app_settings (key, value, updated_at)
      VALUES ('vapid_public_key', $1, $3), ('vapid_private_key', $2, $3)
      ON CONFLICT (key) DO NOTHING
    `,
      [generated.publicKey, generated.privateKey, now]
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const finalRes = await pool.query<{ key: string; value: string }>(
    "SELECT key, value FROM app_settings WHERE key IN ('vapid_public_key', 'vapid_private_key')"
  );
  const finalMap = new Map(finalRes.rows.map((r) => [r.key, r.value]));
  return {
    publicKey: finalMap.get('vapid_public_key') || generated.publicKey,
    privateKey: finalMap.get('vapid_private_key') || generated.privateKey,
  };
}

export async function upsertPushSubscription(input: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
}): Promise<PushSubscriptionRecord> {
  const pool = await ensureDbInitialized();
  const now = new Date().toISOString();
  const id = `push-${crypto.randomUUID().slice(0, 12)}`;
  const res = await pool.query<RawPushSubscriptionRow>(
    `
    INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (endpoint) DO UPDATE
      SET user_id = EXCLUDED.user_id,
          p256dh = EXCLUDED.p256dh,
          auth = EXCLUDED.auth,
          user_agent = EXCLUDED.user_agent,
          updated_at = EXCLUDED.updated_at
    RETURNING *
  `,
    [
      id,
      input.userId,
      input.endpoint,
      input.p256dh,
      input.auth,
      input.userAgent ?? '',
      now,
      now,
    ]
  );
  return mapPushSubscriptionRow(res.rows[0]);
}

export async function listPushSubscriptionsForUser(
  userId: string
): Promise<PushSubscriptionRecord[]> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<RawPushSubscriptionRow>(
    'SELECT * FROM push_subscriptions WHERE user_id = $1 ORDER BY updated_at DESC',
    [userId]
  );
  return res.rows.map(mapPushSubscriptionRow);
}

export async function countPushSubscriptionsForUser(userId: string): Promise<number> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{ cnt: string }>(
    'SELECT COUNT(*) AS cnt FROM push_subscriptions WHERE user_id = $1',
    [userId]
  );
  return Number(res.rows[0]?.cnt ?? 0);
}

export async function deletePushSubscriptionByEndpoint(
  endpoint: string,
  userId?: string
): Promise<boolean> {
  const pool = await ensureDbInitialized();
  const res = userId
    ? await pool.query(
      'DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2',
      [endpoint, userId]
    )
    : await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
  return (res.rowCount ?? 0) > 0;
}

export async function deleteAllPushSubscriptionsForUser(userId: string): Promise<number> {
  const pool = await ensureDbInitialized();
  const res = await pool.query('DELETE FROM push_subscriptions WHERE user_id = $1', [userId]);
  return res.rowCount ?? 0;
}

export async function setTripFacebookPostResult(
  tripId: string,
  input: {
    postId?: string | null;
    postedAt?: string | null;
    error?: string | null;
  }
): Promise<void> {
  const pool = await ensureDbInitialized();
  await pool.query(
    `
    UPDATE trips
    SET facebook_post_id = COALESCE($1, facebook_post_id),
        facebook_posted_at = COALESCE($2, facebook_posted_at),
        facebook_last_error = $3
    WHERE id = $4
  `,
    [input.postId ?? null, input.postedAt ?? null, input.error ?? null, tripId]
  );
}

export async function setTripReelResult(
  tripId: string,
  input: {
    facebookReelId?: string | null;
    instagramReelId?: string | null;
    reelSlug?: string | null;
  }
): Promise<void> {
  const pool = await ensureDbInitialized();
  await pool.query(
    `
    UPDATE trips
    SET facebook_reel_id = COALESCE($1, facebook_reel_id),
        instagram_reel_id = COALESCE($2, instagram_reel_id),
        reel_slug = COALESCE($3, reel_slug)
    WHERE id = $4
  `,
    [
      input.facebookReelId ?? null,
      input.instagramReelId ?? null,
      input.reelSlug ?? null,
      tripId,
    ]
  );
}

export async function listFacebookPostIdsForUser(userId: string): Promise<string[]> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{ facebook_post_id: string }>(
    'SELECT facebook_post_id FROM trips WHERE driver_id = $1 AND facebook_post_id IS NOT NULL',
    [userId]
  );
  return res.rows.map((r) => r.facebook_post_id).filter(Boolean);
}

export async function getFacebookSyncStats(): Promise<{
  sharedTripsCount: number;
  publishedCount: number;
  pendingCount: number;
}> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{
    shared_cnt: string;
    published_cnt: string;
  }>(
    `
    SELECT
      COUNT(*) FILTER (WHERE status != 'cancelled' AND share_to_facebook = 1) AS shared_cnt,
      COUNT(*) FILTER (WHERE status != 'cancelled' AND facebook_post_id IS NOT NULL) AS published_cnt
    FROM trips
  `
  );
  const sharedTripsCount = Number(res.rows[0]?.shared_cnt ?? 0);
  const publishedCount = Number(res.rows[0]?.published_cnt ?? 0);
  return {
    sharedTripsCount,
    publishedCount,
    pendingCount: Math.max(0, sharedTripsCount - publishedCount),
  };
}

// ==========================================
// Ban Blocklist, Safety Reports & Reviews
// ==========================================

export type BannedIdentifierType = 'phone' | 'plate' | 'email' | 'google_sub';

export function hashBannedIdentifier(
  idType: BannedIdentifierType,
  normalizedValue: string
): string {
  return crypto
    .createHash('sha256')
    .update(`liftshare-sa-ban:${idType}:${normalizedValue}`)
    .digest('hex');
}

export async function banUserIdentifiers(
  phone?: string | null,
  vehiclePlate?: string | null,
  reason = 'Removed following safety review',
  email?: string | null,
  googleSub?: string | null
): Promise<void> {
  const pool = await ensureDbInitialized();
  const now = new Date().toISOString();
  const normPhone = normalizeSaPhone(phone ?? '');
  const normPlate = normalizeVehiclePlate(vehiclePlate);
  const normEmail = (email ?? '').trim().toLowerCase();
  const normSub = (googleSub ?? '').trim();

  const items: Array<{ type: BannedIdentifierType; val: string }> = [];
  if (normPhone.length >= 9) items.push({ type: 'phone', val: normPhone });
  if (normPlate.length >= 3) items.push({ type: 'plate', val: normPlate });
  if (normEmail.includes('@')) items.push({ type: 'email', val: normEmail });
  if (normSub) items.push({ type: 'google_sub', val: normSub });

  for (const item of items) {
    await pool.query(
      `
      INSERT INTO banned_identifiers (identifier_hash, identifier_type, reason, banned_at)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (identifier_hash) DO NOTHING
    `,
      [hashBannedIdentifier(item.type, item.val), item.type, reason, now]
    );
  }
}

export async function isIdentifierBanned(
  phone?: string | null,
  vehiclePlate?: string | null,
  email?: string | null,
  googleSub?: string | null
): Promise<{ banned: boolean; matchedBy: BannedIdentifierType | null }> {
  const pool = await ensureDbInitialized();
  const normPhone = normalizeSaPhone(phone ?? '');
  const normPlate = normalizeVehiclePlate(vehiclePlate);
  const normEmail = (email ?? '').trim().toLowerCase();
  const normSub = (googleSub ?? '').trim();

  const hashes: string[] = [];
  if (normPhone.length >= 9) {
    hashes.push(hashBannedIdentifier('phone', normPhone));
  }
  if (normPlate.length >= 3) {
    hashes.push(hashBannedIdentifier('plate', normPlate));
  }
  if (normEmail.includes('@')) {
    hashes.push(hashBannedIdentifier('email', normEmail));
  }
  if (normSub) {
    hashes.push(hashBannedIdentifier('google_sub', normSub));
  }
  if (hashes.length === 0) return { banned: false, matchedBy: null };

  const res = await pool.query<{ identifier_type: string }>(
    'SELECT identifier_type FROM banned_identifiers WHERE identifier_hash = ANY($1::text[]) LIMIT 1',
    [hashes]
  );
  if (res.rows.length === 0) return { banned: false, matchedBy: null };
  const t = res.rows[0].identifier_type;
  const matchedBy: BannedIdentifierType =
    t === 'plate' || t === 'email' || t === 'google_sub' ? t : 'phone';
  return {
    banned: true,
    matchedBy,
  };
}

export async function getSafetyReportById(
  reportId: string
): Promise<SafetyReport | null> {
  const list = await listSafetyReports();
  return list.find((r) => r.id === reportId) ?? null;
}

export async function removeAndBanUserFromReport(input: {
  userId: string;
  reportId?: string;
  reason?: string;
  processedBy?: string;
}): Promise<{
  removed: boolean;
  fbPostIds: string[];
  auditSummary: string;
} | null> {
  const pool = await ensureDbInitialized();
  const user = await getUserById(input.userId);
  if (!user) return null;

  const extraRes = await pool.query<{ google_sub: string | null; email: string | null }>(
    'SELECT google_sub, email FROM users WHERE id = $1',
    [input.userId]
  );
  const extra = extraRes.rows[0];

  const fbPostIds = await listFacebookPostIdsForUser(input.userId);
  const reason = input.reason?.trim() || 'Removed & banned by Admin after safety review';
  const now = new Date().toISOString();

  await banUserIdentifiers(
    user.phone,
    user.vehiclePlate,
    reason,
    extra?.email ?? user.email,
    extra?.google_sub
  );

  await pool.query(
    `
    UPDATE safety_reports
    SET status = 'resolved',
        admin_note = CASE
          WHEN $1 <> '' THEN $1
          ELSE 'Account permanently removed and mobile/plate banned by Admin'
        END,
        resolved_at = $2
    WHERE (reported_user_id = $3 OR id = $4)
      AND status IN ('open', 'reviewed')
  `,
    [reason, now, input.userId, input.reportId ?? '']
  );

  const erasure = await executePopiaUserErasure(
    input.userId,
    input.processedBy || 'admin'
  );

  return {
    removed: true,
    fbPostIds,
    auditSummary:
      erasure?.auditSummary ??
      'Removed user & trips and added mobile/plate hashes to safety blocklist.',
  };
}

export async function createSafetyReport(input: {
  reporterId: string;
  reportedUserId: string;
  tripId?: string | null;
  requestId?: string | null;
  category: SafetyReportCategory;
  severity?: SafetyReportSeverity;
  details: string;
}): Promise<SafetyReport> {
  const pool = await ensureDbInitialized();
  const id = `rep-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const autoSerious =
    input.category === 'unsafe_driving' ||
    input.category === 'under_the_influence' ||
    input.category === 'harassment';
  const severity: SafetyReportSeverity =
    input.severity === 'serious' || autoSerious ? 'serious' : 'standard';

  await pool.query(
    `
    INSERT INTO safety_reports (
      id, reporter_id, reported_user_id, trip_id, request_id, category, severity, details, status, admin_note, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'open','',$9)
  `,
    [
      id,
      input.reporterId,
      input.reportedUserId,
      input.tripId ?? null,
      input.requestId ?? null,
      input.category,
      severity,
      input.details,
      now,
    ]
  );

  const list = await listSafetyReports();
  const created = list.find((r) => r.id === id);
  if (!created) throw new Error('Failed to load created safety report');
  return created;
}

export async function listSafetyReports(): Promise<SafetyReport[]> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{
    id: string;
    reporter_id: string | null;
    reporter_name: string | null;
    reported_user_id: string | null;
    reported_user_name: string | null;
    trip_id: string | null;
    request_id: string | null;
    category: SafetyReportCategory;
    severity: SafetyReportSeverity;
    details: string;
    status: SafetyReportStatus;
    admin_note: string;
    created_at: string;
    resolved_at: string | null;
  }>(`
    SELECT
      sr.*,
      rep.name AS reporter_name,
      sub.name AS reported_user_name
    FROM safety_reports sr
    LEFT JOIN users rep ON rep.id = sr.reporter_id
    LEFT JOIN users sub ON sub.id = sr.reported_user_id
    ORDER BY
      CASE WHEN sr.status = 'open' THEN 0 ELSE 1 END ASC,
      CASE WHEN sr.severity = 'serious' THEN 0 ELSE 1 END ASC,
      sr.created_at DESC
  `);

  const countsByUser = new Map<string, number>();
  for (const row of res.rows) {
    if (row.reported_user_id) {
      countsByUser.set(
        row.reported_user_id,
        (countsByUser.get(row.reported_user_id) ?? 0) + 1
      );
    }
  }

  return res.rows.map((r) => ({
    id: r.id,
    reporterId: r.reporter_id,
    reporterName: r.reporter_name ?? '[Removed / Banned User]',
    reportedUserId: r.reported_user_id,
    reportedUserName: r.reported_user_name ?? '[Removed / Banned User]',
    tripId: r.trip_id,
    requestId: r.request_id,
    category: r.category,
    severity: r.severity === 'serious' ? 'serious' : 'standard',
    details: r.details,
    status: r.status,
    adminNote: r.admin_note ?? '',
    createdAt: r.created_at,
    resolvedAt: r.resolved_at,
    reportedUserReportCount: r.reported_user_id
      ? countsByUser.get(r.reported_user_id) ?? 1
      : undefined,
  }));
}

export async function resolveSafetyReport(
  reportId: string,
  status: SafetyReportStatus,
  adminNote?: string
): Promise<SafetyReport | null> {
  const pool = await ensureDbInitialized();
  const resolvedAt =
    status === 'resolved' || status === 'dismissed' ? new Date().toISOString() : null;
  const res = await pool.query(
    `
    UPDATE safety_reports
    SET status = $1,
        admin_note = COALESCE(NULLIF($2, ''), admin_note),
        resolved_at = $3
    WHERE id = $4
    RETURNING id
  `,
    [status, adminNote ?? '', resolvedAt, reportId]
  );
  if ((res.rowCount ?? 0) === 0) return null;
  const list = await listSafetyReports();
  return list.find((r) => r.id === reportId) ?? null;
}

export async function createReview(input: {
  requestId: string;
  tripId: string;
  reviewerId: string;
  revieweeId: string;
  rating: number;
  comment: string;
}): Promise<{ ok: true; review: Review } | { ok: false; status: number; error: string }> {
  const pool = await ensureDbInitialized();
  const id = `rev-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  const existing = await pool.query<{ id: string }>(
    'SELECT id FROM reviews WHERE request_id = $1 AND reviewer_id = $2',
    [input.requestId, input.reviewerId]
  );
  if (existing.rows.length > 0) {
    return { ok: false, status: 409, error: 'You have already submitted a review for this booking.' };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `
      INSERT INTO reviews (id, request_id, trip_id, reviewer_id, reviewee_id, rating, comment, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    `,
      [
        id,
        input.requestId,
        input.tripId,
        input.reviewerId,
        input.revieweeId,
        input.rating,
        input.comment,
        now,
      ]
    );

    const avgRes = await client.query<{ avg_rating: string; rev_cnt: string }>(
      'SELECT AVG(rating) AS avg_rating, COUNT(*) AS rev_cnt FROM reviews WHERE reviewee_id = $1',
      [input.revieweeId]
    );
    const avgRating = Number(Number(avgRes.rows[0]?.avg_rating ?? 5.0).toFixed(1));
    const revCnt = Number(avgRes.rows[0]?.rev_cnt ?? 0);

    await client.query(
      `
      UPDATE users
      SET rating = $1,
          rides_count = GREATEST(rides_count, $2)
      WHERE id = $3
    `,
      [avgRating, revCnt, input.revieweeId]
    );

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const reviews = await listReviewsForRequest(input.requestId);
  const created = reviews.find((r) => r.id === id);
  if (!created) throw new Error('Failed to load created review');
  return { ok: true, review: created };
}

export async function listReviewsForUser(userId: string): Promise<Review[]> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{
    id: string;
    request_id: string;
    trip_id: string;
    reviewer_id: string;
    reviewer_name: string;
    reviewee_id: string;
    rating: number;
    comment: string;
    created_at: string;
  }>(
    `
    SELECT r.*, u.name AS reviewer_name
    FROM reviews r
    JOIN users u ON u.id = r.reviewer_id
    WHERE r.reviewee_id = $1
    ORDER BY r.created_at DESC
    LIMIT 20
  `,
    [userId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    requestId: r.request_id,
    tripId: r.trip_id,
    reviewerId: r.reviewer_id,
    reviewerName: formatPublicDriverName(r.reviewer_name),
    revieweeId: r.reviewee_id,
    rating: Number(r.rating),
    comment: r.comment,
    createdAt: r.created_at,
  }));
}

export async function listReviewsForRequest(requestId: string): Promise<Review[]> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{
    id: string;
    request_id: string;
    trip_id: string;
    reviewer_id: string;
    reviewer_name: string;
    reviewee_id: string;
    rating: number;
    comment: string;
    created_at: string;
  }>(
    `
    SELECT r.*, u.name AS reviewer_name
    FROM reviews r
    JOIN users u ON u.id = r.reviewer_id
    WHERE r.request_id = $1
    ORDER BY r.created_at DESC
  `,
    [requestId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    requestId: r.request_id,
    tripId: r.trip_id,
    reviewerId: r.reviewer_id,
    reviewerName: formatPublicDriverName(r.reviewer_name),
    revieweeId: r.reviewee_id,
    rating: Number(r.rating),
    comment: r.comment,
    createdAt: r.created_at,
  }));
}

export const DEFAULT_ADMIN_CONTACT_EMAIL = 'clubrugbytickets@gmail.com';

export async function getAdminContactEmail(): Promise<string> {
  const pool = await ensureDbInitialized();
  const res = await pool.query<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'admin_contact_email' LIMIT 1"
  );
  const stored = res.rows[0]?.value?.trim();
  if (stored) return stored;
  return process.env.ADMIN_CONTACT_EMAIL?.trim() || DEFAULT_ADMIN_CONTACT_EMAIL;
}

export async function setAdminContactEmail(email: string): Promise<string> {
  const pool = await ensureDbInitialized();
  const cleaned = email.trim();
  const now = new Date().toISOString();
  if (!cleaned) {
    await pool.query("DELETE FROM app_settings WHERE key = 'admin_contact_email'");
    return getAdminContactEmail();
  }
  await pool.query(
    `
    INSERT INTO app_settings (key, value, updated_at)
    VALUES ('admin_contact_email', $1, $2)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at
  `,
    [cleaned, now]
  );
  return cleaned;
}
