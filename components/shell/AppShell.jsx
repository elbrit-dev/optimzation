/* The app's frame around every signed-in page: header (logo, Impersonate,
   avatar + menu drawer), the navigation bar, the network banner and the page.

   Hand port of Plasmic's "Layout New" (v100). The CSS module is Studio's own
   (PlasmicLayoutNew.module.css), so the classes below keep Studio's names
   until the shell is restyled. Variants:
     sec      page title bar with a back arrow (pageName)
     main     full-height body, no header on mobile
     chat     body fills the screen (Chat, Planner)
     profile  big logo + profile header (Profile) */

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { Avatar, Drawer } from 'antd';
import ImpersonateSwitch from '../ImpersonateSwitch';
import EmployeeProfileCard from '../EmployeeProfileCard';
import ActionButton from '../ActionButton';
import { ProfileHeader } from '../features/profile-header';
import NetworkBanner from '../NetworkBanner';
import Navigation from '../../share/src/app/navigation/components/Navigation';
import { actorToken, isAllowed, useImpersonation } from '../Impersonation';
import { CORE_VERSION } from '../../lib/coreVersion';
import { fetchPeople } from '../../lib/session/me';
import { getToken } from '../../lib/erp/client';
import { LayoutDataContext, useSessionLoader } from '../../lib/session/useSession';
import { useIsMobile } from '../../lib/useIsMobile';
import { usePlannerHelpBadge } from './usePlannerHelpBadge';
import sty from './AppShell.module.css';

export const SHELL_ROOT_CLASSES =
  'root_reset_b6mXu8rXhi8fdDd6jwb8oh plasmic_default_styles plasmic_mixins ' +
  'plasmic_tokens_b6mXu8rXhi8fdDd6jwb8oh plasmic_tokens_5ZtnypMovRHeeP3YTdPCYL ' +
  'plasmic_tokens_4vjRXvnb4XuY6J15w9oRcQ plasmic_tokens_ohDidvG9XsCeFumugENU3J ' +
  'plasmic_tokens_jkU633o1Cz7HrJdwdxhVHk';

const LOGO = '/plasmic/elbrit_app_new/images/layer50.svg';
const BIG_LOGO = '/plasmic/elbrit_app_new/images/elbritLogoPng.png';

const IMPERSONATE_DEPARTMENTS = ['IT - ELPL', 'MIS - ELPL', 'Marketing - ELPL'];
const IMPERSONATE_DESIGNATIONS = ['Chief Executive Officer', 'HR Executive', 'Senior HR Manager'];
const REPORT_DEPARTMENTS = ['IT - ELPL', 'Production', 'Distribution - ELPL', 'MIS - ELPL'];

const NAV_ITEMS = [
  { label: 'Planner', path: '/planner', mobileFullscreen: true, mobileOnly: false, iconKey: 'planner', isDisabled: false },
  { label: 'Doctor', path: '/doctor', mobileOnly: false, iconKey: 'doctor', isDisabled: false },
  { path: '/', mobileOnly: true, isDefault: true, iconKey: 'home' },
  { label: 'Product', path: '/product', mobileOnly: false, iconKey: 'products' },
  { label: 'Chat', path: '/chat', mobileFullscreen: true, mobileOnly: false, iconKey: 'chat' },
];

/* Every Studio element carried the "all" reset class. */
const cx = (...names) => ['all', ...names.filter(Boolean)].join(' ');

function BackArrow({ className }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" height="1em" className={`plasmic-default__svg ${className}`} role="img">
      <path d="M12 8l-4 4 4 4m4-4H8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d="M12 3c7.2 0 9 1.8 9 9s-1.8 9-9 9-9-1.8-9-9 1.8-9 9-9z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

async function clearLocalData() {
  try {
    const keep = ['user', 'auth', 'kly', 'erp', 'employee'];
    for (const key of Object.keys(localStorage)) {
      if (!keep.some((p) => key.startsWith(p))) localStorage.removeItem(key);
    }
    if (indexedDB?.databases) {
      for (const db of await indexedDB.databases()) if (db.name) indexedDB.deleteDatabase(db.name);
    }
    alert('✅ Storage cleared successfully (LocalStorage + LocalForage + IndexedDB)');
  } catch (err) {
    console.error('❌ Error clearing storage:', err);
    alert('⚠️ Failed to clear storage. Check console for details.');
  }
}

function logout() {
  if (typeof window !== 'undefined' && window.firebaseAuth) {
    return window.firebaseAuth
      .signOut()
      .then(() => {
        localStorage.clear();
        window.location.href = '/login/[id]/[name]/[reason]';
      })
      .catch((error) => console.error('Logout failed:', error));
  }
  console.error('Firebase Auth not available');
}

export default function AppShell({ children, className, pageName = 'Approval', sec, main, chat, profile }) {
  const router = useRouter();
  const isMobile = useIsMobile();
  const me = useSessionLoader();
  const helpBadge = usePlannerHelpBadge();
  const navItems = useMemo(
    () => NAV_ITEMS.map((it) => (it.iconKey === 'planner' && helpBadge ? { ...it, badge: helpBadge } : it)),
    [helpBadge],
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [people, setPeople] = useState([]);
  /* Pages read the token from localStorage, which the server doesn't have:
     render them in the browser only, so server and client HTML agree. */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const department = me.department__name || me.department?.name;
  /* While viewing as someone else, `me` is THEM: keep the switch and its list,
     and read the list as the real person (Studio read it with its own key). */
  const impersonation = useImpersonation();
  const canImpersonate = isAllowed(me, {
    active: impersonation.active,
    departments: IMPERSONATE_DEPARTMENTS,
    designations: IMPERSONATE_DESIGNATIONS,
  });

  useEffect(() => {
    if (!canImpersonate || people.length) return;
    fetchPeople(actorToken())
      .then(setPeople)
      .catch((e) => console.error('Loading people failed:', e));
  }, [canImpersonate, people.length]);

  const v = (base, variants) =>
    cx(
      base,
      chat && variants.chat,
      main && variants.main,
      profile && variants.profile,
      sec && variants.sec,
      profile && sec && variants.profileSec,
    );

  const go = (path) => {
    setDrawerOpen(false);
    router.push(path);
  };

  const layoutData = useMemo(
    () => (me && Object.keys(me).length ? me : { salesTeam: [], hq: '', items: [], customers: [], roleId: '', userData: {} }),
    [me],
  );

  const drawerFooter = (
    <div className={cx(sty.freeBox__frgA9)}>
      <ActionButton
        className={sty.actionButtonIconLabel__vciUx}
        align="left"
        fullWidth
        hoverColor="#f3f4f6"
        icon="headphones"
        iconSize={24}
        iconStrokeWidth={2}
        label="Help Desk"
        showChevron={false}
        tone="default"
        variant="plain"
        onClick={() => go('/help-desk')}
      />
      {REPORT_DEPARTMENTS.includes(department) && (
        <ActionButton
          className={sty.actionButtonIconLabel__drP0Q}
          align="left"
          fullWidth
          hoverColor="#f3f4f6"
          icon="report"
          iconSize={24}
          iconStrokeWidth={2}
          label="Report"
          showChevron={false}
          tone="default"
          variant="plain"
          onClick={() => go('/report')}
        />
      )}
      {/* Studio's expression fell back to "show" while Me was still loading. */}
      {(department === undefined || department === 'IT - ELPL') && (
        <ActionButton
          className={sty.actionButtonIconLabel__kKuAy}
          align="left"
          fullWidth
          hoverColor="#f3f4f6"
          icon="trash"
          iconSize={24}
          iconStrokeWidth={2}
          label="Clear Data"
          showChevron={false}
          tone="default"
          variant="plain"
          onClick={clearLocalData}
        />
      )}
      <ActionButton
        className={sty.actionButtonIconLabel___2TPcb}
        align="left"
        fullWidth
        hoverColor="#f3f4f6"
        icon="logout"
        iconSize={24}
        iconStrokeWidth={2}
        label="Logout"
        showChevron={false}
        tone="default"
        variant="plain"
        onClick={logout}
      />
      <div className={cx(sty.freeBox__dDAxw)}>
        <div className={cx('__wab_text', sty.text__xrg5K)}>{`Core Version: ${CORE_VERSION ?? '—'}`}</div>
      </div>
    </div>
  );

  return (
    <LayoutDataContext.Provider value={layoutData}>
      <div
        className={cx(
          SHELL_ROOT_CLASSES,
          sty.root,
          className,
          chat && sty.rootchat,
          main && sty.rootmain,
          profile && sty.rootprofile,
          profile && sec && sty.rootprofile_sec,
          sec && sty.rootsec,
        )}
      >
        <div
          className={v(sty.freeBox__oaneE, {
            chat: sty.freeBoxchat__oaneE1PCpU,
            profile: sty.freeBoxprofile__oaneE9Ojp8,
            sec: sty.freeBoxsec__oaneEUko7C,
          })}
        >
          <div
            className={v(sty.freeBox__l1GGx, { profile: sty.freeBoxprofile__l1GGx9Ojp8, sec: sty.freeBoxsec__l1GGxUko7C })}
            onClick={() => router.push('/')}
          >
            <BackArrow className={cx(sty.svg__vTiUy, sec && sty.svgsec__vTiUyUko7C)} />
            <div className={cx('__wab_text', sty.text__kQCl, sec && sty.textsec__kQClUko7C)}>{pageName}</div>
          </div>
          <div
            className={v(sty.freeBox__mn01Z, {
              chat: sty.freeBoxchat__mn01Z1PCpU,
              main: sty.freeBoxmain__mn01Z60308,
              profile: sty.freeBoxprofile__mn01Z9Ojp8,
              sec: sty.freeBoxsec__mn01ZUko7C,
            })}
          >
            <div data-uat-header className={v(sty.header, { chat: sty.headerchat, main: sty.headermain, profile: sty.headerprofile })}>
              <img
                alt=""
                src={LOGO}
                className={cx(sty.img__g4RoL, profile && sty.imgprofile__g4RoL9Ojp8)}
                onClick={() => router.push('/')}
              />
              <div data-uat-actions className={cx(sty.freeBox___0Xqr3)}>
                <ImpersonateSwitch
                  className={sty.impersonateSwitch}
                  allowedDepartments={IMPERSONATE_DEPARTMENTS}
                  allowedDesignations={IMPERSONATE_DESIGNATIONS}
                  me={me}
                  people={people}
                  previewOpen={false}
                  previewState="auto"
                  requireReason={false}
                  title="Impersonate"
                  triggerLabel="Impersonate"
                />
                <div className={cx(sty.freeBox__fDYxC)} onClick={() => setDrawerOpen(true)}>
                  <Avatar className={sty.avatar__zwHj} shape="circle" src={me.userAvatar}>
                    {me.Initial}
                  </Avatar>
                </div>
                <Drawer
                  className={`${sty.drawer} ${profile ? sty.drawerprofile : ''} ${SHELL_ROOT_CLASSES}`}
                  open={drawerOpen}
                  onClose={() => setDrawerOpen(false)}
                  title={<div className={cx('__wab_text', sty.text__yU4Ff)}>{`Hi,${me.employee_name ?? ''}`}</div>}
                  footer={drawerFooter}
                >
                  <div className={cx(sty.freeBox__aapI4)}>
                    <EmployeeProfileCard
                      className={cx(sty.employeeProfileCard, profile && sty.employeeProfileCardprofile)}
                      accentColor="#2563eb"
                      avatarBg="#dbeafe"
                      avatarColor="#2563eb"
                      avatarUrl={me.userAvatar}
                      buttonLabel="View profile"
                      designation={me.designation__name}
                      disabled={false}
                      email={me.company_email || ''}
                      emailLabel="Company email"
                      employeeCode={me.employee}
                      employeeCodeLabel="Employee code"
                      fullWidthButton={false}
                      hq={me.fsl_hq__name}
                      initial={me.Initial}
                      linkEmail
                      name={me.employee_name}
                      onViewProfile={() => go('/profile')}
                      reportsTo={me.reports_to?.employee_name}
                      reportsToLabel="Reports to"
                      show="self"
                      showButton
                      showCopy
                      showTeam
                      teamLabel="Team"
                      teamOpen={false}
                      token={getToken()}
                      status={me.status}
                      statusTone="auto"
                      territory={me.fsl_hq__name}
                      territoryLabel="Territory"
                    />
                  </div>
                </Drawer>
              </div>
            </div>
          </div>
          {profile && (
            <div className={cx(sty.freeBox__bkOG, sty.freeBoxprofile__bkOG9Ojp8)}>
              <img alt="" src={LOGO} className={cx(sty.img__h1ZPu, sty.imgprofile__h1ZPu9Ojp8)} onClick={() => router.push('/')} />
              <ProfileHeader
                className={cx(sty.profileHeader, sty.profileHeaderprofile)}
                actions={null}
                bordered={!isMobile}
                logoAlt="Company logo"
                logoHeight={60}
                logoHref="/"
                logoUrl={BIG_LOGO}
                sticky={false}
                title=""
              />
            </div>
          )}
          <div
            className={v(sty.freeBox__u78Of, {
              chat: sty.freeBoxchat__u78Of1PCpU,
              main: sty.freeBoxmain__u78Of60308,
              profile: sty.freeBoxprofile__u78Of9Ojp8,
              sec: sty.freeBoxsec__u78OfUko7C,
            })}
          >
            <Navigation
              className={cx(sty.elbritNavigation, profile && sty.elbritNavigationprofile, sec && sty.elbritNavigationsec)}
              defaultIndex={0}
              desktopHeight=""
              desktopWidth="16rem"
              items={navItems}
              mobileHeight="4rem"
              mobileWidth="100%"
              showCollapse
            />
            <div
              className={v(sty.body, { chat: sty.bodychat, main: sty.bodymain, profile: sty.bodyprofile, sec: sty.bodysec })}
              style={
                isMobile
                  ? {
                      overflowY: 'auto',
                      scrollbarWidth: 'none',
                      msOverflowStyle: 'none',
                      scrollBehavior: 'smooth',
                      overscrollBehavior: 'contain',
                    }
                  : undefined
              }
            >
              <NetworkBanner className={sty.networkBanner} forceShow={false} showWhenFast={false} />
              <div className={cx(sty.freeBox__guz6Y, chat && sty.freeBoxchat__guz6Y1PCpU)}>{mounted ? children : null}</div>
            </div>
          </div>
        </div>
      </div>
    </LayoutDataContext.Provider>
  );
}
