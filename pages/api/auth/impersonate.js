/* POST { id, name, reason } with Authorization: the real person's ERP token
   -> { token: "token key:secret" } for the person `id` (phone or email).
   Only people the Impersonate switch is meant for get an answer. */

import { erpMe, erpUserToken, mayImpersonate } from '../../../lib/authServer';
import { callerIp, rateLimit } from '../../../lib/erpServer';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!rateLimit(`impersonate:${callerIp(req)}`, { max: 30, windowMs: 60_000 }).allowed) {
    return res.status(429).json({ error: 'Too many switches, try again in a minute' });
  }
  const actor = await erpMe(String(req.headers.authorization || ''));
  if (!mayImpersonate(actor)) return res.status(403).json({ error: 'You are not allowed to switch into another account' });

  const id = String(req.body?.id || '').trim();
  if (!id) return res.status(400).json({ error: 'Whose account? Give a phone number or email' });
  try {
    const key = await erpUserToken(id, req.body?.name, req.body?.reason);
    if (!key) return res.status(404).json({ error: 'No ERP user for that phone number or email' });
    return res.status(200).json({ token: `token ${key}` });
  } catch (e) {
    console.error('Impersonation failed:', e);
    return res.status(502).json({ error: e?.message || 'The ERP could not switch accounts' });
  }
}
