/* /login/[id]/[name]/[reason] — was the Plasmic page "Login" (v100.0.1).

   Normal sign-in: Firebase in the browser, then /api/auth/login checks it and
   returns the person's ERP token (Studio sent the ERP `login` mutation from
   the browser with an admin key written into the page).

   Impersonation: Switch to person lands here with the target in the URL;
   /api/auth/impersonate returns the target's token, but only for a real
   person allowed to impersonate (Studio asked the ERP through Plasmic with the
   data source's saved key, for anyone). */

import { useEffect } from 'react';
import { useRouter } from 'next/router';
import { notification } from 'antd';
import FirebaseUIComponent from '../FirebaseUIComponent';
import LoginHelpForm from '../LoginHelpForm';
import PageRoot from '../shell/PageRoot';
import { CORE_VERSION } from '../../lib/coreVersion';
import sty from './Login.module.css';

const PLACEHOLDERS = new Set(['', '[id]', '-']);

function replaceWithFallback(path) {
  const hardGo = () => window.location.replace(path);
  const router = window.next?.router;
  if (!router) return hardGo();
  return router
    .replace(path)
    .then((ok) => {
      if (ok === false) hardGo();
    })
    .catch(hardGo);
}

/* The real person's token: their own, or the one kept while impersonating. */
function actorToken() {
  try {
    const record = JSON.parse(localStorage.getItem('elbrit.impersonation') || 'null');
    return record?.originalToken || localStorage.getItem('token') || '';
  } catch {
    return localStorage.getItem('token') || '';
  }
}

async function postJson(url, body, headers = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
  return json;
}

export default function LoginScreen() {
  const router = useRouter();
  const { id, name, reason } = router.query;

  // Switch to person: sign in as `id`, then home.
  useEffect(() => {
    if (!router.isReady) return;
    const target = decodeURIComponent(String(id ?? ''));
    if (PLACEHOLDERS.has(target)) return;
    postJson('/api/auth/impersonate', { id: target, name, reason }, { Authorization: actorToken() })
      .then(({ token }) => {
        localStorage.setItem('token', token);
        router.push('/');
      })
      .catch((e) => console.error('Switch to person failed:', e));
  }, [router.isReady, id, name, reason]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <PageRoot className={sty.root}>
      <div className={`all ${sty.freeBox___5JlC}`}>
        <img alt="" src="/plasmic/elbrit_app_new/images/elbritLogo2Png2.png" className={sty.img} />
        <div className={`all ${sty.freeBox__h8S3}`}>
          <FirebaseUIComponent
            className={sty.firebaseUiComponent}
            finishingLabel="Setting up your account…"
            onError={(error) => notification.error({ message: JSON.stringify(error) })}
            onSuccess={async ({ firebaseUser }) => {
              const idToken = await firebaseUser.getIdToken();
              const { token } = await postJson('/api/auth/login', { idToken });
              localStorage.setItem('token', token);
              if (token.length) await replaceWithFallback('/joining');
            }}
            renderToaster
            showToasts
            toastPosition="top-right"
          />
          <LoginHelpForm
            className={sty.helpReportForm}
            accentColor="#1E3A8A"
            assignee=""
            designationsEndpoint="/api/hr/designations"
            erpTarget="ERP"
            project=""
            reassurance=""
            showNoteField
            submitEndpoint="/api/hr/login-help"
            submitLabel=""
            subtitle=""
            ticketStatusEndpoint="/api/hr/ticket-status"
            title=""
            triggerLabel=""
            variant="login"
          />
        </div>
      </div>
      <div className={`all __wab_text ${sty.text}`}>{`Version: ${CORE_VERSION}`}</div>
    </PageRoot>
  );
}
