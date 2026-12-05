/* POST { idToken } -> { token: "token key:secret", employee }
   The person signed in with Firebase in the browser; this checks that sign-in
   and asks the ERP for their API token. */

import { erpLogin, verifyFirebaseIdToken } from '../../../lib/authServer';
import { callerIp, rateLimit } from '../../../lib/erpServer';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!rateLimit(`login:${callerIp(req)}`, { max: 20, windowMs: 60_000 }).allowed) {
    return res.status(429).json({ error: 'Too many sign-in attempts, try again in a minute' });
  }
  let uid;
  try {
    uid = await verifyFirebaseIdToken(req.body?.idToken);
  } catch {
    return res.status(401).json({ error: 'Your sign-in could not be verified, please sign in again' });
  }
  try {
    const login = await erpLogin(uid);
    if (!login?.token) return res.status(404).json({ error: 'No ERP account is linked to this sign-in' });
    return res.status(200).json({ token: `token ${login.token}`, employee: login.employee });
  } catch (e) {
    console.error('ERP login failed:', e);
    return res.status(502).json({ error: e?.message || 'The ERP sign-in failed' });
  }
}
