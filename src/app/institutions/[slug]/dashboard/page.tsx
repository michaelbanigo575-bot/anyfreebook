import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getInstitutionBySlug, getInstitutionPublications, getInstitutionClassrooms, getInstitutionComments, getMyRole } from '@/lib/institutions/server';
import { fetchMembersWithProfiles } from '@/lib/institutions/members';
import { DashboardClient } from './DashboardClient';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = { title: 'Institution Dashboard', robots: { index: false } };

export default async function InstitutionDashboardPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const institution = await getInstitutionBySlug(params.slug);
  if (!institution) notFound();

  const sb = await createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect(`/login?redirect=/institutions/${params.slug}/dashboard`);

  const role = await getMyRole(institution.id, user.id);
  if (!role || !['owner', 'admin', 'teacher'].includes(role)) redirect(`/institutions/${params.slug}`);

  const members = await fetchMembersWithProfiles(sb, institution.id);

  const { data: sw } = await sb.from('feature_switches').select('is_on').eq('key', 'institution_dashboard').maybeSingle();

  const [publications, classrooms, comments, templates] = await Promise.all([
    getInstitutionPublications(institution.id),
    getInstitutionClassrooms(institution.id),
    getInstitutionComments(institution.id, 30),
    (async () => {
      const { data } = await sb.from('study_plan_templates').select('*').eq('institution_id', institution.id).order('created_at', { ascending: false });
      return data || [];
    })(),
  ]);

  return (
    <DashboardClient
      institution={institution}
      myRole={role}
      initialMembers={members}
      publications={publications}
      classrooms={classrooms}
      comments={comments}
      templates={templates}
      next={!!sw?.is_on}
    />
  );
}
