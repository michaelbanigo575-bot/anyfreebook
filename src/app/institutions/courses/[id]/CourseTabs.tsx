'use client';

import { useState } from 'react';
import { CourseWork } from './CourseWork';
import { TeachExams } from './TeachExams';
import { StudentExams } from './StudentExams';

export function CourseTabs({ courseId, userId, teaches }: { courseId: string; userId: string; teaches: boolean }) {
  const [tab, setTab] = useState<'work' | 'exams'>('work');
  return (
    <>
      <div className="mb-4 flex gap-6 border-b border-[var(--border-subtle)]">
        {([['work', 'Notices and work'], ['exams', 'Mock exams']] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)} className={`min-h-[44px] border-b-2 text-sm font-semibold ${tab === id ? 'border-[#cbb27c] text-[var(--text)]' : 'border-transparent text-[var(--text-muted)]'}`}>{label}</button>
        ))}
      </div>
      {tab === 'work' ? <CourseWork courseId={courseId} userId={userId} teaches={teaches} />
        : teaches ? <TeachExams courseId={courseId} userId={userId} /> : <StudentExams courseId={courseId} />}
    </>
  );
}
