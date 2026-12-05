/* Server side of signing in. Replaces two things Studio did in the browser:

   - the ERP `login(id)` mutation, sent with an admin API key written into
     the Login page;
   - the `userToken` query (sign in as someone else), sent through Plasmic
     with the key saved in its data source.

   Both now run here with the deployment's own ERP key, and only after the
   caller is proven: a verified Firebase sign-in for login, an allowed
   signed-in ERP user for impersonation. */

import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ErpConfigError, erpConfig, runGraphQL } from './erpServer';

const FIREBASE_PROJECT =
  process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'elbrit-sso-d01d9';

const FIREBASE_KEYS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

/** Firebase ID token -> uid, or throws. */
export async function verifyFirebaseIdToken(idToken) {
  const { payload } = await jwtVerify(String(idToken || ''), FIREBASE_KEYS, {
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT}`,
    audience: FIREBASE_PROJECT,
  });
  if (!payload.sub) throw new Error('Firebase token has no subject');
  return payload.sub;
}

/* The deployment's ERP key; ERP_LOGIN_TOKEN can give sign-in a key of its own. */
function serverErp() {
  const config = erpConfig();
  const own = (process.env.ERP_LOGIN_TOKEN || '').trim();
  if (own) config.authToken = own.startsWith('token ') ? own : `token ${own}`;
  return config;
}

const LOGIN = `mutation Login($value: String!) { login(id: $value) { employee token } }`;
const USER_TOKEN = `query UserToken($id: String!, $name: String!, $reason: String!) {
  userToken(phone_or_email: $id, name: $name, reason: $reason)
}`;
const ME = `query { Me { employee department__name designation__name department { name } } }`;

export async function erpLogin(uid) {
  const data = await runGraphQL(LOGIN, { value: uid }, serverErp());
  return data?.login ?? null;
}

/* Who may sign in as someone else: the header's Impersonate switch lists. */
export const IMPERSONATE_DEPARTMENTS = ['IT - ELPL', 'MIS - ELPL', 'Marketing - ELPL'];
export const IMPERSONATE_DESIGNATIONS = ['Chief Executive Officer', 'HR Executive', 'Senior HR Manager'];

/** The ERP user behind a "token key:secret" header, or null. */
export async function erpMe(authorization) {
  if (!/^token \S+:\S+$/.test(authorization)) return null;
  try {
    const { endpointUrl } = erpConfig();
    const data = await runGraphQL(ME, {}, { endpointUrl, authToken: authorization });
    return data?.Me ?? null;
  } catch {
    return null;
  }
}

export function mayImpersonate(me) {
  if (!me) return false;
  const department = me.department__name || me.department?.name;
  return IMPERSONATE_DEPARTMENTS.includes(department) || IMPERSONATE_DESIGNATIONS.includes(me.designation__name);
}

export async function erpUserToken(id, name, reason) {
  const data = await runGraphQL(USER_TOKEN, { id, name: name || '-', reason: reason || '-' }, serverErp());
  return data?.userToken ?? null;
}

export { ErpConfigError };
