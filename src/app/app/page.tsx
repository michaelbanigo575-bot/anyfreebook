import type { Metadata } from 'next';
import { GetApp } from './GetApp';

export const metadata: Metadata = {
  alternates: { canonical: '/app' },
  title: 'Get the app',
  description: 'Install ANYFREEBOOK on your Android phone, iPhone or computer. Free.',
};

export default function GetAppPage() {
  return <GetApp />;
}
