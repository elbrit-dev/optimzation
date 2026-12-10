/* /survey/[campaign] — was the Plasmic page "Survey" (v100). */

import { useRouter } from 'next/router';
import AppShell from '../shell/AppShell';
import PageRoot from '../shell/PageRoot';
import { ERP_GRAPHQL_URL, getToken } from '../../lib/erp/client';
import Head from 'next/head';
import { SurveyPage } from '../../share/src/app/survey/components/SurveyPage';
import sty from './Survey.module.css';

export default function SurveyScreen() {
  const router = useRouter();
  return (
    <PageRoot className={sty.root}>
      <Head>
        <title key="title">Survey</title>
        <meta key="og:title" property="og:title" content="Survey" />
      </Head>
      <AppShell className={sty.mainLayout}>
        <SurveyPage
          className={sty.surveyPage}
          campaign={router.query.campaign}
          gqlEnvironment="ERP"
          gqlToken={getToken()}
          onBack={() => router.push('/')}
        />
      </AppShell>
    </PageRoot>
  );
}
