/* /joining — was the Plasmic page "Joining" (v100). No app frame: new joiners
   fill this in before they reach home. */

import { useEffect, useState } from 'react';
import { JoinerEnrollment } from '../../share/src/app/joiner-enrollment/components/JoinerEnrollment';
import PageRoot from '../shell/PageRoot';
import { getToken } from '../../lib/erp/client';
import sty from './Joining.module.css';

function goHome() {
  const hardGo = () => window.location.replace('/');
  const router = window.next?.router;
  if (!router) return hardGo();
  return router
    .replace('/')
    .then((ok) => {
      if (ok === false) hardGo();
    })
    .catch(hardGo);
}

export default function JoiningScreen() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <PageRoot className={sty.root}>
      {mounted && <JoinerEnrollment
        className={sty.joinerEnrollment}
        gqlEnvironment="ERP"
        gqlToken={getToken()}
        onDone={goHome}
        onStatus={(status) => {
          if (!status?.needed) goHome();
        }}
        showWelcome
        title="Joining details"
      />}
    </PageRoot>
  );
}
