/* Layout New's on-load steps, as a hook:

     no token            → /login
     token               → fetch Me, keep it in state and in localStorage "Me"

   Starts from the stored "Me" so the header has a name on the first paint, as
   it did in Plasmic. */

import { createContext, useContext, useEffect, useState } from 'react';
import { getToken } from '../erp/client';
import { fetchMe, storedMe } from './me';

export const LOGIN_PATH = '/login/[id]/[name]/[reason]';

export function useSessionLoader() {
  const [me, setMe] = useState({});

  useEffect(() => {
    setMe(storedMe());
    if (!getToken()) {
      // A full load: the login route is dynamic, so its literal "[id]" path
      // can't go through router.push.
      window.location.replace(LOGIN_PATH);
      return;
    }
    let live = true;
    fetchMe()
      .then((next) => {
        if (!live) return;
        setMe(next);
        try {
          localStorage.setItem('Me', JSON.stringify(next));
        } catch {}
      })
      .catch((e) => console.error('Loading Me failed:', e));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return me;
}

/* What Plasmic pages read as $ctx.layoutData. */
export const LayoutDataContext = createContext({
  salesTeam: [],
  hq: '',
  items: [],
  customers: [],
  roleId: '',
  userData: {},
});

export function useLayoutData() {
  return useContext(LayoutDataContext);
}
