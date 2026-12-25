'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

const link = 'inline-flex min-h-[44px] items-center text-sm font-bold text-[#8a6d2f] dark:text-[#cbb27c]';

/** Where you can go from a class: its group chat, its lecturer, or an invite for others. */
export function CourseLinks({ courseId, code, joinCode, lecturer, userId, teaches }: {
  courseId: string; code: string; joinCode: string; lecturer: { id: string; name: string; handle: string | null } | null; userId: string; teaches: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState('');
  return (
    <div className="mb-3">
      <div className="flex flex-wrap gap-x-5">
        <button type="button" className={link} onClick={async () => {
          const { data, error } = await createClient().rpc('course_group', { p_course: courseId });
          if (error) setNote('Could not open the class group.'); else router.push(`/messages/groups?g=${data}`);
        }}>Group chat</button>
        {lecturer && lecturer.id !== userId && <Link className={link} href={`/messages?to=${lecturer.id}`}>Message {lecturer.name}</Link>}
        {lecturer?.handle && lecturer.id !== userId && <Link className={link} href={`/author/${lecturer.handle}`}>Profile</Link>}
        {teaches && <a className={link} target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Join ${code} on ANYFREEBOOK: https://anyfreebook.com/institutions/join-class?code=${joinCode}`)}`}>Share class code</a>}
      </div>
      {note && <p role="status" className="text-sm text-red-600">{note}</p>}
    </div>
  );
}
