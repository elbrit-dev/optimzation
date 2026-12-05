/* /chat — was the Plasmic page "Chat" (v100).

   Signs the person into Raven (the ERP's chat) with their own API key, then
   shows Raven in a frame. The ERP session cookie is set on .elbrit.org, after a
   hidden logout clears any older ERP session in this browser. */

import { useEffect, useState } from 'react';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { erpGql, getToken } from '../../lib/erp/client';
import sty from './Chat.module.css';

const RAVEN_LOGIN = `mutation RavenLogin($apikey: String!, $secretkey: String!) {
  ravenLogin(apikey: $apikey, secretkey: $secretkey) { sid redirectUrl status }
}`;

const b64 = (s) => {
  try {
    return btoa(s ?? '');
  } catch {
    return '';
  }
};

function useRavenSession() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const raw = getToken();
        const apikey = b64(raw?.split(':')[0].split(' ')[1]);
        const secretkey = b64(raw?.split(':')[1]);
        const data = await erpGql(RAVEN_LOGIN, { apikey, secretkey });
        const sid = data?.ravenLogin?.sid;
        if (sid) {
          await new Promise((resolve) => {
            const out = document.createElement('iframe');
            out.style.display = 'none';
            out.onload = () => {
              const kill = '; path=/; Secure; SameSite=None; expires=Thu, 01 Jan 1970 00:00:00 GMT';
              ['sid', 'full_name', 'user_id', 'system_user', 'user_image'].forEach((n) => {
                document.cookie = n + '=; domain=.elbrit.org' + kill;
                document.cookie = n + '=' + kill;
              });
              localStorage.removeItem('sid');
              localStorage.removeItem('userData');
              const opts = '; domain=.elbrit.org; path=/; Secure; SameSite=None';
              document.cookie = 'sid=' + sid + opts;
              document.cookie = 'system_user=yes' + opts;
              out.remove();
              resolve(true);
            };
            out.onerror = () => resolve(false);
            out.src = 'https://erp.elbrit.org/api/method/logout';
            document.body.appendChild(out);
          });
        }
      } catch (e) {
        console.error('Raven sign-in failed:', e);
      }
      if (live) setReady(true);
    })();
    return () => {
      live = false;
    };
  }, []);
  return ready;
}

export default function ChatScreen() {
  const ready = useRavenSession();
  return (
    <PageRoot className={sty.root}>
      <AppShell className={sty.layoutNew} chat>
        <div className={`all ${sty.freeBox}`}>
          <div className={sty.embedHtml} style={{ width: '100%', height: '100%' }}>
            {ready ? (
              <iframe src="https://erp.elbrit.org/raven" style={{ width: '100%', height: '100%', border: 'none' }} title="Chat" />
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#8a8f98', font: '14px system-ui,sans-serif' }}>
                Opening chat…
              </div>
            )}
          </div>
        </div>
      </AppShell>
    </PageRoot>
  );
}
