import { Platform } from "react-native";
import type { ProfileDetails, ProfileState } from "@/store/profile-slice";
import type { NewVisit, Visit } from "@/store/travel-slice";
import {
  deleteStoredAuthToken,
  getStoredAuthToken,
  storeAuthToken,
} from "./auth-token";

const API_URL = (
  process.env.EXPO_PUBLIC_API_URL?.trim() || "https://krootravel.com/api/v1"
).replace(/\/+$/, "");
const API_ORIGIN = API_URL.replace(/\/api\/v1\/?$/, "");

function backendImageUrl(value?: string) {
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) return value;
  return `${API_ORIGIN}${value.startsWith("/") ? "" : "/"}${value}`;
}

let authToken: string | null = null;
let invitationToken: string | null = null;
const detailCache = new Map<
  string,
  { expiresAt: number; value: Promise<unknown> }
>();

function cachedDetail<T>(key: string, load: () => Promise<T>, ttl = 120_000) {
  const cached = detailCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value as Promise<T>;
  }
  const value = load().catch((error) => {
    detailCache.delete(key);
    throw error;
  });
  detailCache.set(key, { expiresAt: Date.now() + ttl, value });
  return value;
}
export function setInvitationToken(token: string | null) {
  invitationToken = token;
}

export function setApiToken(token: string | null) {
  if (authToken !== token) detailCache.clear();
  authToken = token;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData =
    typeof FormData !== "undefined" && init?.body instanceof FormData;
  const response = await fetch(`${API_URL}${path}`, {
    cache: "no-store",
    ...init,
    headers: {
      Accept: "application/json",
      ...(Platform.OS === "ios" ? { "X-Kroo-Platform": "ios" } : {}),
      ...(invitationToken ? { "X-Kroo-Invitation": invitationToken } : {}),
      ...(!isFormData ? { "Content-Type": "application/json" } : {}),
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...init?.headers,
    },
  });

  if (response.status === 204) return undefined as T;
  const body = await response.text();
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    throw new ApiError(
      response.status,
      response.status >= 500
        ? "The server is temporarily unavailable. Please try again shortly."
        : "The server returned an unexpected response. Please check your connection and try again.",
    );
  }
  if (!response.ok) {
    let message = body.trim();
    try {
      const parsed = data as {
        message?: string;
        error?: string;
        errors?: Record<string, string[]>;
        requestId?: string;
      };
      const validationMessage = Object.values(parsed.errors ?? {})[0]?.[0];
      message = validationMessage ?? parsed.message ?? parsed.error ?? message;
      if (response.status >= 500) {
        message = parsed.requestId
          ? `The server could not complete this request. Reference: ${parsed.requestId}`
          : "The server could not complete this request. Please try again.";
      }
    } catch {
      // Preserve plain-text server errors.
    }
    if (response.status === 404 && message === "Not Found") {
      message = "Country guide API is unavailable. Restart the backend server.";
    }
    throw new ApiError(
      response.status,
      message || `Request failed (${response.status}).`,
    );
  }
  return data as T;
}

type AuthResponse = {
  token: string;
  user: {
    id: string;
    krooId: number;
    formattedKrooId: string;
    name: string;
    email: string;
    language: string;
    plan: "free" | "pro";
    emailOptIn: boolean;
  };
};

export type AuthUser = AuthResponse["user"];

export type HomeDashboard = {
  counts: {
    continents: number;
    countries: number;
    cities: number;
    airports: number;
    sights: number;
  };
  score: number;
  level: string;
  challengePoints: number;
  worldProgress: number;
  visitedCountryCodes: string[];
  continentCounts: Record<string, number>;
  challengeProgress: {
    krooScore: number;
    krooScoreTarget: number;
    krooScoreQualified: boolean;
    krooIqScore: number;
    krooIqTarget: number;
    krooIqQualified: boolean;
    referralCount: number;
    lifetimeReferralCount: number;
    referralTarget: number;
    referralsQualified: boolean;
    qualified: boolean;
    startedAt?: string | null;
    deadlineAt?: string | null;
    expired?: boolean;
    membershipActive?: boolean;
  };
  updatedAt: string;
};

export type CatalogCitySearchResult = {
  id: string;
  geonamesId?: string | null;
  name: string;
  country: string;
  countryCode: string;
  continentCode: string;
  subcountry: string;
  image?: string;
  latitude?: number;
  longitude?: number;
  population?: number;
};

export type AirportOption = {
  id: string;
  name: string;
  iataCode: string;
  icaoCode?: string | null;
  city?: string;
  state?: string;
  countryCode?: string;
};

export type NearbyCatalogPlace = {
  id: string;
  type: "sight" | "collection" | "airport";
  name: string;
  city?: string;
  countryCode?: string;
  distanceMeters: number;
  latitude: number;
  longitude: number;
  wikipediaTitle?: string;
  iataCode?: string | null;
  icaoCode?: string | null;
};

export type StateDetailResponse = {
  id: string;
  name: string;
  imageUrl: string;
  country: { id: string; code: string; name: string };
  cities: CityDetail[];
  sights: SightDetail[];
  collections: ManagedCollection[];
  stats: { cities: number; sights: number; airports: number };
  visitedCities: { id: string; name: string; image?: string }[];
};

export type TravelStateResponse = {
  completedSightIds: string[];
  rewards: unknown[];
  challengePoints: number;
  collections: CollectionProgress[];
  plan: "free" | "pro";
};

export type SubscriptionEntitlement = {
  plan: "free" | "pro";
  isKrooPlus: boolean;
  productId: string | null;
  basePlanId: string | null;
  expiresAt: string | null;
};

export type MembershipGift = {
  checkoutAllowed: boolean;
  id: string;
  recipientEmail: string;
  emailSent: boolean;
  status: "pending" | "paid" | "redeemed";
};

export type RemoteProfile = {
  id: string;
  krooId: number;
  formattedKrooId: string;
  name: string;
  familyName?: string;
  email: string;
  phoneNumber?: string;
  language: string;
  emailOptIn: boolean;
  plan: "free" | "pro";
  nationality: string;
  dateOfBirth: string;
  address?: string;
  city?: string;
  stateProvince?: string;
  postalCode?: string;
  country?: string;
  photoUri: string | null;
};

type ProfileUpdate = ProfileDetails &
  Partial<Pick<ProfileState, "language" | "photoUri" | "emailOptIn">>;

export type CollectionProgress = {
  access?: "free" | "pro";
  id: string;
  title: string;
  detail: string;
  progress: number;
  status: "inactive" | "active" | "completed";
  updatedAt?: string;
  description?: string;
  imageUrl?: string;
  heroImageUrl?: string;
  explorerImageUrl?: string;
  places?: ManagedCollectionPlace[];
};

export type ManagedCollectionPlace = {
  id: string;
  sightId?: string;
  name: string;
  city?: string;
  state?: string;
  country?: string;
  countryId?: string;
  location?: string;
  detail?: string;
  access?: "free" | "pro";
  imageUrl?: string;
  content?: string;
  isPremium?: boolean;
};

export type ManagedCollection = {
  access?: "free" | "pro";
  id: string;
  title: string;
  countryId?: string | null;
  country?: string | null;
  detail: string;
  description: string;
  imageUrl: string;
  heroImageUrl: string;
  explorerImageUrl: string;
  places: ManagedCollectionPlace[];
};

export type CommunityProfile = {
  id: string;
  name: string;
  photoUri: string | null;
  score: number;
  level: string;
  stats: {
    countries: number;
    continents: number;
    cities: number;
    collections: number;
  };
};

export type DailyDestination = {
  id: string;
  name: string;
  country: string;
  city: string;
  imageUrl: string;
  icon: string;
  content: string;
  question: string;
  options: string[];
  correctAnswer: number;
  publishDate: string;
  isPremium: boolean;
  displayOrder: number;
};

export type KrooIqAttempt = {
  answers: { questionId: string; selectedAnswer: number; correct: boolean }[];
  correctCount: number;
  scoreBefore: number;
  scoreAfter: number;
  completed: boolean;
};

export type KrooIqQuiz = {
  date: string;
  destination: {
    name: string;
    countryCode: string | null;
    flag: string | null;
    heroImage: string;
    region: string;
  };
  questions: {
    id: string;
    information: string;
    prompt: string;
    answers: string[];
    imageUrl: string;
  }[];
  attempt: KrooIqAttempt;
  isPreview: boolean;
  pointsPerCorrect: number;
};

export type KrooIqAnswerResult = {
  correct: boolean;
  correctAnswer: number;
  explanation: string;
  attempt: KrooIqAttempt;
};

export type CountryDetailResponse = {
  isEnriching: boolean;
  country: {
    id: string;
    code: string;
    iso3: string;
    name: string;
    officialName: string;
    flag: string;
    capital: string;
    population: number;
    languages: string[];
    currencies: string[];
    continent: string;
    region: string;
    description: string;
    coverImage: string;
  };
  featuredIn: { name: string; icon: string; slug: string }[];
  states: { id: string; name: string; countryId: string; imageUrl: string }[];
  cities: CityDetail[];
  sights: SightDetail[];
  collections: ManagedCollection[];
  stats: {
    cities: number;
    totalCities: number;
    sights: number;
    totalSights: number;
    airports: number;
  };
  visitedCities: { id: string; name: string; image?: string }[];
};

type CountryImportPendingResponse = {
  status: "importing";
  code: string;
  message: string;
};

const ANTARCTICA_DETAIL: CountryDetailResponse = {
  isEnriching: false,
  country: {
    id: "AQ",
    code: "AQ",
    iso3: "ATA",
    name: "Antarctica",
    officialName: "Antarctica",
    flag: "🇦🇶",
    capital: "",
    population: 0,
    languages: [],
    currencies: [],
    continent: "Antarctica",
    region: "Antarctica",
    description: "The southernmost continent, surrounding the South Pole.",
    coverImage: "",
  },
  featuredIn: [],
  states: [],
  cities: [],
  sights: [],
  collections: [],
  stats: { cities: 0, totalCities: 0, sights: 0, totalSights: 0, airports: 0 },
  visitedCities: [],
};

export type ImageCredit = {
  sourceUrl: string;
  filePageUrl: string;
  creator: string;
  license: string;
  licenseUrl: string;
  attribution: string;
} | null;
export type SightDetail = {
  id: string;
  countryId: string;
  cityId: string;
  city: string;
  state?: string;
  opentripmapXid: string | null;
  wikidataId: string | null;
  wikipediaTitle: string | null;
  name: string;
  slug: string;
  description: string;
  image: string;
  imageCredit: ImageCredit;
  completed?: boolean;
};
export type CityDetail = {
  id: string;
  countryId: string;
  country?: string;
  countryCode?: string;
  continentCode?: string;
  subcountry?: string;
  geonamesId: string | null;
  wikidataId: string | null;
  wikipediaTitle: string | null;
  name: string;
  slug: string;
  description: string;
  population: number;
  latitude: number;
  longitude: number;
  image: string;
  imageCredit: ImageCredit;
  sights?: SightDetail[];
  collections?: ManagedCollection[];
};

type BackendSight = Omit<Partial<SightDetail>, "city"> & {
  city?: string | { id?: string | number; name?: string } | null;
  cityName?: string;
  city_name?: string;
  city_id?: string | number;
  imageUrl?: string;
};
type BackendCity = Partial<CityDetail> & {
  country?: string;
  countryCode?: string;
  continentCode?: string;
  subcountry?: string;
  imageUrl?: string;
  sights?: BackendSight[];
};

function normalizeSight(item: BackendSight): SightDetail {
  const relatedCity =
    typeof item.city === "object" && item.city ? item.city : null;
  return {
    id: String(item.id ?? ""),
    countryId: String(item.countryId ?? ""),
    cityId: String(item.cityId ?? item.city_id ?? relatedCity?.id ?? ""),
    city:
      typeof item.city === "string"
        ? item.city
        : (item.cityName ?? item.city_name ?? relatedCity?.name ?? ""),
    state: item.state,
    opentripmapXid: item.opentripmapXid ?? null,
    wikidataId: item.wikidataId ?? null,
    wikipediaTitle: item.wikipediaTitle ?? null,
    name: item.name ?? "",
    slug: item.slug ?? "",
    description: item.description ?? "",
    image: backendImageUrl(item.image ?? item.imageUrl),
    imageCredit: item.imageCredit ?? null,
    completed: item.completed,
  };
}

function normalizeCity(item: BackendCity): CityDetail {
  return {
    id: String(item.id ?? ""),
    countryId: String(item.countryId ?? item.countryCode ?? ""),
    country: item.country,
    countryCode: item.countryCode ?? item.countryId,
    continentCode: item.continentCode,
    subcountry: item.subcountry ?? "",
    geonamesId: item.geonamesId ?? (String(item.id ?? "") || null),
    wikidataId: item.wikidataId ?? null,
    wikipediaTitle: item.wikipediaTitle ?? null,
    name: item.name ?? "",
    slug: item.slug ?? "",
    description: item.description ?? "",
    population: Number(item.population ?? 0),
    latitude: Number(item.latitude ?? 0),
    longitude: Number(item.longitude ?? 0),
    // Catalog endpoints use `image`, while the admin and legacy endpoints
    // expose the same field as `imageUrl`.
    image: backendImageUrl(item.image ?? item.imageUrl),
    imageCredit: item.imageCredit ?? null,
    sights: item.sights?.map(normalizeSight),
    collections: item.collections?.map(normalizeCollection),
  };
}

function normalizeVisit(item: Visit): Visit {
  return {
    ...item,
    subcountry: item.subcountry ?? "",
    image: backendImageUrl(item.image),
    note: item.note ?? "",
    places: item.places ?? [],
  };
}

function normalizeCollection(item: ManagedCollection): ManagedCollection {
  return {
    ...item,
    description: item.description ?? item.detail ?? "",
    imageUrl: backendImageUrl(item.imageUrl),
    heroImageUrl: backendImageUrl(item.heroImageUrl ?? item.imageUrl),
    explorerImageUrl: backendImageUrl(
      item.explorerImageUrl ?? item.heroImageUrl ?? item.imageUrl,
    ),
    places: (item.places ?? []).map((place) => ({
      ...place,
      content: place.content ?? place.detail ?? "",
      isPremium:
        item.access === "pro" ||
        place.isPremium === true ||
        place.access === "pro",
      imageUrl: backendImageUrl(place.imageUrl),
    })),
  };
}

function normalizeCollectionProgress(
  item: CollectionProgress,
): CollectionProgress {
  return {
    ...item,
    imageUrl: backendImageUrl(item.imageUrl),
    heroImageUrl: backendImageUrl(item.heroImageUrl ?? item.imageUrl),
    explorerImageUrl: backendImageUrl(
      item.explorerImageUrl ?? item.heroImageUrl ?? item.imageUrl,
    ),
    places: item.places?.map((place) => ({
      ...place,
      content: place.content ?? place.detail ?? "",
      isPremium: place.isPremium === true || place.access === "pro",
      imageUrl: backendImageUrl(place.imageUrl),
    })),
  };
}

function levelForScore(score: number) {
  if (score >= 100) return "Kroo Legend";
  if (score >= 75) return "Kroo Master";
  if (score >= 50) return "Voyager";
  if (score >= 30) return "Wayfarer";
  if (score >= 15) return "Explorer";
  if (score >= 5) return "Traveler";
  return "Wanderer";
}

async function fetchCountryDetail(
  code: string,
): Promise<CountryDetailResponse> {
  const normalizedCode = code.trim().toUpperCase();
  const path = `/catalog/countries/${encodeURIComponent(normalizedCode)}`;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    let result: CountryDetailResponse | CountryImportPendingResponse;
    try {
      result = await request<
        CountryDetailResponse | CountryImportPendingResponse
      >(path);
    } catch (error) {
      if (
        normalizedCode === "AQ" &&
        error instanceof ApiError &&
        error.status === 404
      ) {
        return ANTARCTICA_DETAIL;
      }
      throw error;
    }
    if (!result || typeof result !== "object") {
      throw new ApiError(502, "The country guide returned an empty response.");
    }
    if ("status" in result) {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      continue;
    }
    return {
      ...result,
      country: {
        ...result.country,
        coverImage: backendImageUrl(result.country.coverImage),
      },
      cities: result.cities.map((item) => normalizeCity(item)),
      states: (result.states ?? []).map((item) => ({
        ...item,
        imageUrl: backendImageUrl(item.imageUrl),
      })),
      sights: result.sights.map((item) => normalizeSight(item)),
      collections: result.collections.map(normalizeCollection),
    };
  }
  throw new ApiError(
    408,
    "Country data is taking longer than expected. Tap to retry.",
  );
}

function countryDetail(code: string): Promise<CountryDetailResponse> {
  const normalizedCode = code.trim().toUpperCase();
  return fetchCountryDetail(normalizedCode);
}

async function fetchCityDetail(
  id: string,
  fallback: {
    name?: string;
    country?: string;
    countryCode?: string;
    state?: string;
  } = {},
): Promise<CityDetail> {
  let result: BackendCity;
  try {
    result = await request<BackendCity>(
      `/catalog/cities/${encodeURIComponent(id)}`,
    );
  } catch (error) {
    if (!(error instanceof ApiError) || error.status < 500) throw error;

    // Older backend deployments compare readable admin city IDs (for
    // example, "Moab") with a numeric database key and return a 500. Use the
    // city-search representation until the fixed endpoint is deployed.
    const params = new URLSearchParams({
      query: fallback.name?.trim() || id,
      limit: "20",
    });
    if (fallback.countryCode) params.set("country", fallback.countryCode);
    const matches = await request<CatalogCitySearchResult[]>(
      `/cities?${params.toString()}`,
    );
    const normalizedId = id.trim().toLocaleLowerCase();
    const normalizedName = fallback.name?.trim().toLocaleLowerCase();
    const match =
      matches.find(
        (item) => String(item.id).toLocaleLowerCase() === normalizedId,
      ) ??
      matches.find(
        (item) =>
          item.name.trim().toLocaleLowerCase() ===
          (normalizedName || normalizedId),
      );
    if (match) {
      result = {
        ...match,
        countryId: match.countryCode,
        image: match.image ?? "",
      };
    } else if (fallback.name && fallback.countryCode) {
      result = {
        id,
        name: fallback.name,
        country: fallback.country ?? fallback.countryCode,
        countryId: fallback.countryCode,
        countryCode: fallback.countryCode,
        subcountry: fallback.state,
      };
    } else {
      throw error;
    }
  }

  return normalizeCity(result);
}

function cityDetail(
  id: string,
  fallback: {
    name?: string;
    country?: string;
    countryCode?: string;
    state?: string;
  } = {},
): Promise<CityDetail> {
  return cachedDetail(`city:${id}`, () => fetchCityDetail(id, fallback));
}

async function startMemberSession(path: string, data: Record<string, string>) {
  const session = await request<AuthResponse>(path, {
    method: "POST",
    body: JSON.stringify(data),
  });
  await storeAuthToken(session.token);
  setApiToken(session.token);
  return session.user;
}

export const api = {
  signup: (name: string, email: string, referralCode?: string) =>
    startMemberSession("/members/signup", {
      name,
      email,
      ...(referralCode?.trim() ? { referralCode: referralCode.trim() } : {}),
    }),
  requestSignInCode: (email: string) =>
    request<{ message: string }>("/members/sign-in/code", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  verifySignInCode: (email: string, code: string) =>
    startMemberSession("/members/sign-in/verify", { email, code }),
  logout: async () => {
    try {
      await request<void>("/members/logout", { method: "POST" });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
    }
    await deleteStoredAuthToken();
    setApiToken(null);
  },
  joinWithReferral: async (name: string, code: string) => {
    const session = await request<
      AuthResponse & {
        accessToken: string;
        subscription?: SubscriptionEntitlement;
      }
    >("/invitations/join", {
      method: "POST",
      body: JSON.stringify({ name, code }),
    });
    setApiToken(session.token);
    await storeAuthToken(session.token);
    return {
      user: session.user,
      accessToken: session.accessToken,
      subscription: session.subscription,
    };
  },
  claimInvitedMembership: async (name: string) => {
    const session = await request<AuthResponse & { accessToken: string }>(
      "/invitations/claim",
      { method: "POST", body: JSON.stringify({ name }) },
    );
    setApiToken(session.token);
    await storeAuthToken(session.token);
    return session.user;
  },
  connectMemberEmail: async (email: string, formattedKrooId: string) => {
    const session = await request<AuthResponse>("/members/email", {
      method: "POST",
      body: JSON.stringify({ email, krooId: formattedKrooId }),
    });
    setApiToken(session.token);
    await storeAuthToken(session.token);
    return session.user;
  },
  countryDetail,
  cityDetail,
  stateDetail: (countryCode: string, stateName: string) =>
    cachedDetail(
      `state:${countryCode.toUpperCase()}:${stateName}`,
      async () => {
        const result = await request<
          Omit<StateDetailResponse, "cities" | "sights" | "collections"> & {
            cities: BackendCity[];
            sights: BackendSight[];
            collections: ManagedCollection[];
          }
        >(
          `/catalog/countries/${encodeURIComponent(countryCode)}/states/${encodeURIComponent(stateName)}`,
        );
        const cities = result.cities.map(normalizeCity);
        return {
          ...result,
          imageUrl: backendImageUrl(result.imageUrl),
          cities,
          sights: result.sights.map(normalizeSight),
          collections: result.collections.map(normalizeCollection),
        };
      },
    ),
  searchCities: (
    query: string,
    limit = 20,
    filters: { countryCode?: string; state?: string } = {},
    signal?: AbortSignal,
  ) => {
    const params = new URLSearchParams({
      query,
      limit: String(limit),
    });
    if (filters.countryCode) params.set("country", filters.countryCode);
    if (filters.state) params.set("state", filters.state);
    return request<CatalogCitySearchResult[]>(`/cities?${params.toString()}`, {
      signal,
    }).then((items) =>
      items.map((item) => ({
        ...item,
        image: backendImageUrl(item.image),
      })),
    );
  },
  resolveCityImage: (_input: {
    name: string;
    country: string;
    region?: string;
    latitude?: number;
    longitude?: number;
  }) => Promise.resolve({ image: "" }),
  resolvePlaceImage: (_input: {
    name: string;
    city?: string;
    country: string;
  }) => Promise.resolve({ image: "" }),
  citySights: (id: string) =>
    request<BackendSight[]>(
      `/catalog/cities/${encodeURIComponent(id)}/sights`,
    ).then((items) => items.map(normalizeSight)),
  cityAirports: (id: string, signal?: AbortSignal) =>
    request<AirportOption[]>(
      `/catalog/cities/${encodeURIComponent(id)}/airports`,
      { signal },
    ),
  searchAirports: (
    city: string,
    state: string,
    country: string,
    countryCode: string,
    signal?: AbortSignal,
  ) =>
    request<AirportOption[]>(
      `/catalog/airports?city=${encodeURIComponent(city)}&state=${encodeURIComponent(state)}&country=${encodeURIComponent(country)}&countryCode=${encodeURIComponent(countryCode)}`,
      { signal },
    ),
  stateAirports: (countryCode: string, state: string) =>
    request<AirportOption[]>(
      `/catalog/countries/${encodeURIComponent(countryCode)}/states/${encodeURIComponent(state)}/airports`,
    ),
  nearbyCatalogPlaces: (latitude: number, longitude: number, radius = 3000) =>
    request<NearbyCatalogPlace[]>(
      `/catalog/nearby?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}&radius=${encodeURIComponent(radius)}`,
    ),
  sightDetail: (id: string) =>
    request<BackendSight>(`/sights/${encodeURIComponent(id)}`).then(
      normalizeSight,
    ),
  homeDashboard: () => request<HomeDashboard>("/me/home"),
  communityLeaderboard: (scope: "global" | "friends") =>
    request<(Partial<CommunityProfile> & Partial<CommunityProfile["stats"]>)[]>(
      `${scope === "friends" ? "/me/community/leaderboard" : "/community/leaderboard"}?scope=${encodeURIComponent(scope)}`,
    ).then((items) =>
      items.map((item) => {
        const score = Number(item.score ?? 0);
        return {
          id: String(item.id ?? ""),
          name: item.name ?? "Traveler",
          photoUri: item.photoUri ? backendImageUrl(item.photoUri) : null,
          score,
          level: item.level ?? levelForScore(score),
          stats: item.stats ?? {
            countries: item.countries ?? 0,
            continents: item.continents ?? 0,
            cities: item.cities ?? 0,
            collections: item.collections ?? 0,
          },
        };
      }),
    ),
  dailyDestinations: (date = new Date().toISOString().slice(0, 10)) =>
    request<DailyDestination[]>(
      `/daily-destinations?date=${encodeURIComponent(date)}`,
    ).then((items) =>
      items.map((item) => ({
        ...item,
        imageUrl: backendImageUrl(item.imageUrl),
      })),
    ),
  friendCode: () => request<{ code: string }>("/me/friend-code"),
  referrals: (page = 1) =>
    request<{
      members: {
        id: string;
        name: string;
        krooId: string;
        joinedAt: string;
        source: "gift" | "referral";
      }[];
      total: number;
      nextPage: number | null;
    }>(`/me/referrals?page=${page}`),
  addFriendByCode: (code: string) =>
    request<CommunityProfile>("/me/friends/scan", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  travelState: () => request<TravelStateResponse>("/me/travel-state"),
  subscriptionStatus: () =>
    request<SubscriptionEntitlement>("/me/subscription"),
  createMembershipGift: (
    recipientEmail: string,
    message: string,
    productId: string,
  ) =>
    request<MembershipGift>("/me/membership-gifts", {
      method: "POST",
      body: JSON.stringify({ recipientEmail, message, productId }),
    }),
  verifyMembershipGift: (id: string) =>
    request<MembershipGift>(
      `/me/membership-gifts/${encodeURIComponent(id)}/verify`,
      { method: "POST" },
    ),
  cancelMembershipGift: (id: string) =>
    request<void>(`/me/membership-gifts/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  redeemMembershipGift: (code: string) =>
    request<SubscriptionEntitlement>("/me/membership-gifts/redeem", {
      method: "POST",
      body: JSON.stringify({ code }),
    }),
  syncRevenueCatSubscription: () =>
    request<SubscriptionEntitlement>("/me/subscription/revenuecat/sync", {
      method: "POST",
    }),
  setSightCompleted: (sightId: string, completed: boolean) =>
    request<{ sightId: string; completed: boolean }>(
      `/me/completions/${encodeURIComponent(sightId)}`,
      { method: "PUT", body: JSON.stringify({ completed }) },
    ),
  listCollections: (status: "all" | "active" | "completed" = "all") =>
    request<CollectionProgress[]>(
      `/collections?status=${encodeURIComponent(status)}`,
    ).then((items) => items.map(normalizeCollectionProgress)),
  collectionKinds: () =>
    cachedDetail("collection-kinds", () =>
      request<ManagedCollection[]>("/collection-kinds").then((items) =>
        items.map(normalizeCollection),
      ),
    ),
  collectionDetail: (id: string, accessKey = "default") =>
    cachedDetail(`collection:${id}:${accessKey}`, () =>
      request<ManagedCollection>(`/collections/${encodeURIComponent(id)}`).then(
        normalizeCollection,
      ),
    ),
  setCollectionProgress: (collectionId: string, progress: number) =>
    request<CollectionProgress>(
      `/me/collections/${encodeURIComponent(collectionId)}`,
      { method: "PUT", body: JSON.stringify({ progress }) },
    ),
  listVisits: () =>
    request<Visit[]>("/visits").then((items) => items.map(normalizeVisit)),
  createVisit: (visit: NewVisit) =>
    request<Visit>("/visits", {
      method: "POST",
      body: JSON.stringify(visit),
    }).then(normalizeVisit),
  updateVisit: (visit: Visit) =>
    request<Visit>(`/visits/${encodeURIComponent(visit.id)}`, {
      method: "PUT",
      body: JSON.stringify(visit),
    }).then(normalizeVisit),
  deleteVisit: (visitId: string) =>
    request<void>(`/visits/${encodeURIComponent(visitId)}`, {
      method: "DELETE",
    }),
  currentUser: () => request<AuthUser>("/members/current"),
  getProfile: () =>
    request<RemoteProfile>("/profile").then((profile) => ({
      ...profile,
      photoUri: profile.photoUri ? backendImageUrl(profile.photoUri) : null,
    })),
  krooIqToday: () =>
    request<KrooIqQuiz>("/me/kroo-iq/today").then((quiz) => ({
      ...quiz,
      destination: {
        ...quiz.destination,
        heroImage: backendImageUrl(quiz.destination.heroImage),
      },
      questions: quiz.questions.map((question) => ({
        ...question,
        imageUrl: backendImageUrl(question.imageUrl),
      })),
    })),
  submitKrooIqAnswer: (questionId: string, selectedAnswer: number) =>
    request<KrooIqAnswerResult>("/me/kroo-iq/answer", {
      method: "POST",
      body: JSON.stringify({ questionId, selectedAnswer }),
    }),
  uploadProfileImage: async (asset: {
    uri: string;
    fileName?: string | null;
    mimeType?: string;
  }) => {
    const body = new FormData();
    body.append("image", {
      uri: asset.uri,
      name: asset.fileName ?? `profile-${Date.now()}.jpg`,
      type: asset.mimeType ?? "image/jpeg",
    } as unknown as Blob);
    const result = await request<{ photoUri: string }>("/profile/image", {
      method: "POST",
      body,
    });
    return { photoUri: backendImageUrl(result.photoUri) };
  },
  updateProfile: (profile: ProfileUpdate) =>
    request<RemoteProfile>("/profile", {
      method: "PUT",
      body: JSON.stringify(profile),
    }),
  deleteAccount: async () => {
    await request<void>("/profile", { method: "DELETE" });
    setApiToken(null);
    setInvitationToken(null);
    await deleteStoredAuthToken();
  },
  restoreSession: async () => {
    const token = await getStoredAuthToken();
    if (!token) return null;
    setApiToken(token);
    try {
      return await request<AuthUser>("/members/current");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setApiToken(null);
        await deleteStoredAuthToken();
        return null;
      }
      throw error;
    }
  },
};
