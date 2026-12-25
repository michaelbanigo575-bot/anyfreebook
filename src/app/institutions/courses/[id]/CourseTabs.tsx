'use client';

import { useState } from 'react';
import { PhoneTabs } from '@/components/institutions/PhoneTabs';
import { CourseWork } from './CourseWork';
import { TeachExams } from './TeachExams';
import { StudentExams } from './StudentExams';
import { CheckQuestions } from './CheckQuestions';
import { CourseBooks } from './CourseBooks';
import { CourseLive } from './CourseLive';

export function CourseTabs({ courseId, userId, teaches }: { courseId: string; userId: string; teaches: boolean }) {
  const [tab, setTab] = useState('work');
  return (
    <>
      <PhoneTabs on={tab} pick={setTab} tabs={[
        { id: 'work', label: 'Class', icon: 'comment' },
        ...(teaches ? [{ id: 'check', label: 'Check', icon: 'bulb' as const }] : []),
        { id: 'exams', label: 'Mock exams', icon: 'file' },
        { id: 'books', label: 'Books', icon: 'book' },
        { id: 'live', label: 'Live', icon: 'video' },
      ]} />
      {tab === 'work' && <CourseWork courseId={courseId} userId={userId} teaches={teaches} />}
      {tab === 'live' && <CourseLive courseId={courseId} teaches={teaches} />}
      {tab === 'books' && <CourseBooks courseId={courseId} userId={userId} teaches={teaches} />}
      {tab === 'check' && <CheckQuestions courseId={courseId} />}
      {tab === 'exams' && (teaches ? <TeachExams courseId={courseId} userId={userId} /> : <StudentExams courseId={courseId} />)}
    </>
  );
}
