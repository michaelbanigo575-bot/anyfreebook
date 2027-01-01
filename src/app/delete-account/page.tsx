import type { Metadata } from 'next';
import { LegalPage, List, Section } from '@/components/LegalPage';
import { DeleteAccount } from '@/components/DeleteAccount';

export const metadata: Metadata = {
  alternates: { canonical: '/delete-account' },
  title: 'Delete your account — ANYFREEBOOK',
  description: 'How to delete your ANYFREEBOOK account and what is removed.',
};

export default function DeleteAccountPage() {
  return (
    <LegalPage title="Delete your account" intro={<p>You can delete your ANYFREEBOOK account yourself, here or in Settings → Account, at any time.</p>}>
      <Section title="Delete it now">
        <DeleteAccount />
      </Section>
      <Section title="What is removed">
        <List>
          <li>Your profile, saved books, collections, reading progress, follows and notifications.</li>
          <li>Your chats, messages and group memberships.</li>
          <li>Your publications, posts and comments, and your creator data.</li>
          <li>Any creator earnings you have not withdrawn. Withdraw them first: they cannot be recovered.</li>
        </List>
      </Section>
      <Section title="What can remain">
        <p>Copies saved with safety reports and moderation records, and data we must keep for legal, security or payment reasons, can remain. Backups are replaced over time. Chats you had with other people may still show on their side without your name.</p>
      </Section>
      <Section title="Cannot sign in?">
        <p>Email us from the address on your account and we will delete it for you.</p>
      </Section>
    </LegalPage>
  );
}
