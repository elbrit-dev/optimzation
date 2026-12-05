/* ERP GraphQL from the browser, as the signed-in person.

   This replaces Plasmic's data queries. Those ran through data.plasmic.app
   with a key saved in Studio (or the person's token passed in as a header);
   here the browser calls the ERP itself with the person's own token, so the
   ERP's permissions decide what comes back. */

export const ERP_GRAPHQL_URL =
  process.env.NEXT_PUBLIC_GRAPHQL_ENDPOINT_ERP || 'https://erp.elbrit.org/api/method/graphql';

/** "token key:secret" for the signed-in person, or null. */
export function getToken() {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem('token') || localStorage.getItem('token1') || null;
  } catch {
    return null;
  }
}

/** Runs a query and returns its `data`; throws on any ERP or GraphQL error. */
export async function erpGql(query, variables = {}, { token = getToken(), url = ERP_GRAPHQL_URL } = {}) {
  if (!token) throw new Error('Not signed in');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify({ query, variables }),
  });
  let json;
  try {
    json = await res.json();
  } catch {
    throw new Error(`ERP returned a non-JSON response (HTTP ${res.status}).`);
  }
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join('; '));
  if (json.exception || json.exc_type) throw new Error(`ERP rejected the request: ${json.exc_type || json.exception}`);
  return json.data;
}
