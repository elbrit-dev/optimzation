import Head from 'next/head';
import ApprovalLayoutPreview from '@/app/dev/approval-layout/page';

/* /dev/approval-layout — host route for the shared Approval Layout preview
   (share/src/app/dev/approval-layout, built in Elbrit-Play): the Components tab
   (shared parts, no data) and the Sample data tab (List and swipe Cards on
   example bills and surveys). No ERP, no sign-in. A file route, so it wins over
   the Plasmic catch-all. */

export default function ApprovalLayoutPage() {
  return (
    <>
      <Head>
        <title>Approval layout · Elbrit One</title>
      </Head>
      <ApprovalLayoutPreview />
    </>
  );
}
