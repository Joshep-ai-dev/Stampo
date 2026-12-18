import { combineReducers, configureStore, createAction, type UnknownAction } from "@reduxjs/toolkit";

import { api, setInvitationToken, type AuthUser } from "@/services/api";
import dashboardReducer, {
  dashboardCleared,
  fetchHomeDashboard,
} from "./dashboard-slice";
import countryDetailReducer from "./country-detail-slice";
import profileReducer, {
  authSessionChanged,
  languageChanged,
  membershipStarted,
  photoChanged,
  profileDetailsChanged,
} from "./profile-slice";
import travelReducer, {
  travelStateHydrated,
  visitsHydrated,
} from "./travel-slice";
import subscriptionReducer from "./subscription-slice";

const reducer = combineReducers({
  travel: travelReducer,
  profile: profileReducer,
  dashboard: dashboardReducer,
  countryDetail: countryDetailReducer,
  subscription: subscriptionReducer,
});

export const memberSignedOut = createAction("session/memberSignedOut");

export const store = configureStore({
  reducer: (state: ReturnType<typeof reducer> | undefined, action: UnknownAction) =>
    reducer(memberSignedOut.match(action) ? undefined : state, action),
});

store.subscribe(() => setInvitationToken(store.getState().profile.invitation));

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export async function loadMemberSession(user: AuthUser) {
  const profile = store.getState().profile;
  const remoteProfile = await api.getProfile().catch(() => null);
  store.dispatch(
    profileDetailsChanged({
      name: user.name,
      familyName: remoteProfile?.familyName ?? profile.familyName,
      email: user.email,
      phoneNumber: remoteProfile?.phoneNumber ?? profile.phoneNumber,
      nationality: remoteProfile?.nationality ?? profile.nationality,
      dateOfBirth: remoteProfile?.dateOfBirth ?? profile.dateOfBirth,
      address: remoteProfile?.address ?? profile.address,
      city: remoteProfile?.city ?? profile.city,
      stateProvince: remoteProfile?.stateProvince ?? profile.stateProvince,
      postalCode: remoteProfile?.postalCode ?? profile.postalCode,
      country: remoteProfile?.country ?? profile.country,
    }),
  );
  const krooId = remoteProfile?.krooId ?? user.krooId;
  const formattedKrooId =
    remoteProfile?.formattedKrooId ?? user.formattedKrooId;
  if (krooId && formattedKrooId) {
    store.dispatch(membershipStarted({
      userId: user.id,
      krooId,
      formattedKrooId,
      emailOptIn: remoteProfile?.emailOptIn ?? user.emailOptIn,
    }));
  }
  if (remoteProfile) store.dispatch(photoChanged(remoteProfile.photoUri));
  store.dispatch(languageChanged(user.language));
  store.dispatch(authSessionChanged({ isSignedIn: true, userId: user.id }));
  const [visitsResult, travelStateResult] = await Promise.allSettled([
    api.listVisits(),
    api.travelState(),
  ]);
  if (store.getState().profile.userId !== user.id) return;
  if (visitsResult.status === "fulfilled") {
    store.dispatch(visitsHydrated(visitsResult.value));
  }
  if (travelStateResult.status === "fulfilled") {
    store.dispatch(travelStateHydrated(travelStateResult.value));
  }
  await store.dispatch(fetchHomeDashboard());
}

export async function hydrateStore() {
  const user = await api.restoreSession();
  if (user) {
    await loadMemberSession(user);
  } else {
    store.dispatch(authSessionChanged({ isSignedIn: false, userId: null }));
    store.dispatch(dashboardCleared());
  }
}
