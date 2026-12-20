import type { Metadata } from 'next';
import { LegalPage, List, Section } from '@/components/LegalPage';
import { PLAY_TEST, PLAY_TEST_OPEN } from '@/lib/playTest';

export const metadata: Metadata = {
  alternates: { canonical: '/join-test' },
  title: 'Join the Android app test — ANYFREEBOOK',
  description: 'Help test the ANYFREEBOOK Android app on Google Play, and how Google reviewers can sign in.',
};

const link = 'underline text-[var(--accent)]';

export default function JoinTestPage() {
  return (
    <LegalPage title="Join the Android app test" intro={<p>ANYFREEBOOK is coming to Google Play. Before it opens to everyone, Google asks us to test it with real people for 14 days. You can help, and it is free.</p>}>
      <Section title="Three steps">
        {PLAY_TEST_OPEN ? (
          <List>
            <li>On your Android phone, <a className={link} href={PLAY_TEST.groupUrl}>join the testers group</a> with your Google account.</li>
            <li>Then <a className={link} href={PLAY_TEST.optInUrl}>accept the test invitation</a> and install ANYFREEBOOK from Google Play.</li>
            <li>Keep the app installed for 14 days and open it now and then. Tell us anything that is slow, broken or confusing at <a className={link} href={`mailto:${PLAY_TEST.feedbackEmail}`}>{PLAY_TEST.feedbackEmail}</a>.</li>
          </List>
        ) : (
          <p>The test is not open yet. Check back soon.</p>
        )}
      </Section>
      <Section title="For Google Play reviewers">
        <p>The app is free to use and most of it works without an account. To see chat, groups, posting and creator tools, sign in with the ready-made reviewer account given in the Play Console sign-in details:</p>
        <List>
          <li>Open the app and tap <strong>Sign in</strong>.</li>
          <li>Enter the reviewer email and password from the Play Console sign-in details.</li>
          <li>Chat, classes and posting are already open on that account. No verification code is needed.</li>
        </List>
        <p>You can report or block any post, comment, class or chat, and delete your account at <a className={link} href="/delete-account">/delete-account</a>.</p>
      </Section>
    </LegalPage>
  );
}
