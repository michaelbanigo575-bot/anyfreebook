'use client';

import { useInstall, type Device } from '@/lib/install';
import { PLAY_TEST, PLAY_TEST_OPEN } from '@/lib/playTest';

const STEPS: Record<Device, { title: string; steps: string[] }> = {
  android: { title: 'Android', steps: ['Open anyfreebook.com in Chrome.', 'Tap the three dots at the top right.', 'Tap “Install app” or “Add to Home screen”.'] },
  ios: { title: 'iPhone and iPad', steps: ['Open anyfreebook.com in Safari.', 'Tap the Share button.', 'Choose “Add to Home Screen”, then tap Add.'] },
  computer: { title: 'Computer', steps: ['Open anyfreebook.com in Chrome or Edge.', 'Click the install icon at the right of the address bar.', 'Click Install.'] },
};
const head = 'mt-8 text-lg font-bold text-[var(--text)]';
const link = 'inline-flex min-h-[44px] items-center font-bold text-[var(--primary)]';

export function GetApp() {
  const { installed, device, canPrompt, install } = useInstall();
  // this device's steps come first
  const order = [device, ...(['android', 'ios', 'computer'] as Device[]).filter(d => d !== device)];
  return (
    <div className="content-wrapper mx-auto max-w-xl py-6">
      <h1 className="text-[28px] font-extrabold leading-tight text-[var(--text)]">Get the app</h1>
      <p className="mt-2 text-[var(--text-secondary)]">ANYFREEBOOK on your home screen. It is free and opens like any other app.</p>
      {canPrompt && <button type="button" onClick={() => void install()} className="accent-gradient mt-5 min-h-[48px] w-full rounded-full text-base font-bold">Install now</button>}
      {installed && <p role="status" className="mt-5 font-bold text-[var(--text)]">You are using the app now.</p>}
      {device === 'android' && PLAY_TEST_OPEN && (
        <>
          <h2 className={head}>Google Play (testing)</h2>
          <p className="text-sm text-[var(--text-secondary)]">The Play Store app is being tested. Join the test to get it from Google Play.</p>
          <a href={PLAY_TEST.groupUrl} className={link}>1. Join the testers group ›</a><br />
          <a href={PLAY_TEST.optInUrl} className={link}>2. Accept and install ›</a>
        </>
      )}
      {order.map(d => (
        <section key={d}>
          <h2 className={head}>{STEPS[d].title}</h2>
          <ol className="mt-1 list-decimal pl-5 text-[var(--text-secondary)]">{STEPS[d].steps.map(s => <li key={s} className="py-1">{s}</li>)}</ol>
        </section>
      ))}
    </div>
  );
}
