/* Studio's "screen: mobile" global variant: max-width 768px. */

import { useEffect, useState } from 'react';

export const MOBILE_QUERY = '(max-width:768px)';

export function useIsMobile() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const update = () => setMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return mobile;
}
