'use server';

import { callBackendFromAction, logoutFromAction, signInFromAction } from '@/services/bff';
import { BFF_ACTION_PATHS, BFF_SIGN_IN_PATHS } from '@/services/bff/bff.constants';
import type { ActionReply } from '@/services/fetch-client';

import type { CreateApiKeyBody, PatchApiKeyBody } from './apiKeysApi';
import type { AuthReq } from './authApi';
import type { ClaimAddEmailPayload, CreateClaimPayload } from './claimApi';
import type { ExportClaimsReq } from './exportApi';
import type { CreateReferralCodeyBody, PatchReferralCodeyBody } from './referralApi';
import type { PatchUserPasswordReq, PatchUserReq } from './userApi';
import type { CreateUserWalletAddressBody } from './userWalletAddressesApi';
import type { CreateWithdrawBody } from './withdrawsApi';

/**
 * Everything that changes data goes through these Server Actions, each bound to one backend
 * path. Never export an action that takes the path from the caller — that is an open proxy.
 */
const BAD_REQUEST: ActionReply = { status: 400, body: { message: 'Bad request' } };

/**
 * A Server Action is a public POST endpoint: the arguments are whatever the request carried, not
 * what the types say. Destructuring a missing argument throws and turns into a 500.
 */
const isPayload = (value: unknown): value is object => typeof value === 'object' && value !== null;

export async function createClaimAction(payload: CreateClaimPayload) {
  return callBackendFromAction(BFF_ACTION_PATHS.CLAIMS.CREATE, payload);
}

export async function claimAddEmailAction(payload: ClaimAddEmailPayload) {
  return callBackendFromAction(BFF_ACTION_PATHS.CLAIMS.CLIENT_EMAIL_ADD, payload);
}

export async function signInAction(payload: AuthReq) {
  if (!isPayload(payload)) return BAD_REQUEST;
  const { email, password } = payload;
  return signInFromAction(BFF_SIGN_IN_PATHS.SIGN_IN, { emailOrLogin: email, email, password });
}

export async function signUpAction(payload: AuthReq) {
  if (!isPayload(payload)) return BAD_REQUEST;
  const { email, password } = payload;
  return signInFromAction(BFF_SIGN_IN_PATHS.SIGN_UP, { email, password });
}

export async function logoutAction() {
  return logoutFromAction();
}

export async function patchUserAction(body: PatchUserReq) {
  return callBackendFromAction(BFF_ACTION_PATHS.PROFILE.UPDATE, body);
}

export async function patchUserPasswordAction(body: PatchUserPasswordReq) {
  return callBackendFromAction(BFF_ACTION_PATHS.PROFILE.PASSWORD_UPDATE, body);
}

export async function createReferralCodeAction(body: CreateReferralCodeyBody) {
  return callBackendFromAction(BFF_ACTION_PATHS.REFERRAL_CODES.CREATE, body);
}

export async function patchReferralCodeAction(body: PatchReferralCodeyBody) {
  return callBackendFromAction(BFF_ACTION_PATHS.REFERRAL_CODES.UPDATE, body);
}

export async function createApiKeyAction(body: CreateApiKeyBody) {
  return callBackendFromAction(BFF_ACTION_PATHS.USER_API_KEYS.CREATE, body);
}

export async function patchApiKeyAction(body: PatchApiKeyBody) {
  if (!isPayload(body)) return BAD_REQUEST;
  const { id, title } = body;
  return callBackendFromAction(BFF_ACTION_PATHS.USER_API_KEYS.UPDATE, { id, title });
}

export async function revalidateApiKeyAction(id: PatchApiKeyBody['id']) {
  return callBackendFromAction(BFF_ACTION_PATHS.USER_API_KEYS.REVALIDATE, { id });
}

export async function retrieveApiKeyAction(id: PatchApiKeyBody['id']) {
  return callBackendFromAction(BFF_ACTION_PATHS.USER_API_KEYS.RETRIEVE, { id });
}

export async function createWalletAddressAction(body: CreateUserWalletAddressBody) {
  return callBackendFromAction(BFF_ACTION_PATHS.USER_WALLET_ADDRESSES.CREATE, body);
}

export async function updateWalletAddressAction(body: { user_wallet_address_id: string }) {
  return callBackendFromAction(BFF_ACTION_PATHS.USER_WALLET_ADDRESSES.UPDATE, body);
}

export async function deleteWalletAddressAction(id: string) {
  return callBackendFromAction(BFF_ACTION_PATHS.USER_WALLET_ADDRESSES.DELETE, {
    user_wallet_address_id: id,
  });
}

export async function createWithdrawAction(body: CreateWithdrawBody) {
  return callBackendFromAction(BFF_ACTION_PATHS.WITHDRAWS.CREATE, body);
}

export async function exportClaimsAction(body: ExportClaimsReq) {
  return callBackendFromAction(BFF_ACTION_PATHS.EXPORT.CLAIMS, body);
}
