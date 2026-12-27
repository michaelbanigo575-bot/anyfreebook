'use client';

import { ReferralSystem, TIERS } from '@/components/ReferralSystem';
import { ReadingChallenge } from '@/components/ReadingChallenge';
import { SavingsBadge } from '@/components/SavingsShareCard';

export default function RewardsPage() {
  return (
    <div className="content-wrapper py-5 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-xl md:text-3xl font-display font-bold text-[var(--text)]">
          Rewards & Referrals
        </h1>
        <p className="text-[var(--text-secondary)] mt-2">
          Share free books, complete challenges, and level up your reader profile.
        </p>
        <div className="mt-4">
          <SavingsBadge />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Referral system */}
        <div className="lg:col-span-2">
          <ReferralSystem />
        </div>

        {/* Reading challenges */}
        <div className="lg:col-span-2">
          <ReadingChallenge />
        </div>

        {/* Tiers: the real levels, nothing invented */}
        <div className="flat-m rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 md:p-6">
          <h3 className="text-lg font-bold text-[var(--text)] mb-1">Your tiers</h3>
          <p className="text-xs text-[var(--text-muted)] mb-4">Each friend who joins with your link counts toward your tier. Your own count is shown above.</p>
          <div className="space-y-3">
            {Object.values(TIERS).map(t => (
              <div key={t.label} className="flex items-center gap-3 py-1">
                <span className={`px-3 py-1 rounded-full ${t.bg} ${t.color} text-xs font-bold whitespace-nowrap`}>{t.label}</span>
                <span className="text-sm text-[var(--text-secondary)]">{t.min === 0 ? 'Where everyone starts' : `${t.min} friends joined`}</span>
              </div>
            ))}
          </div>
        </div>

        {/* How it works */}
        <div className="flat-m rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-4 md:p-6">
          <h3 className="text-lg font-bold text-[var(--text)] mb-4">How It Works</h3>
          <div className="space-y-4">
            {[
              { step:'1', title: 'Find free books', desc: 'Search 7 million+ free books and papers from Open Library, Gutenberg, the Internet Archive & more' },
              { step: '2', title: 'Share with friends', desc: 'Use your referral link or share directly via WhatsApp, Twitter, LinkedIn' },
              { step: '3', title: 'Track your savings', desc: 'See how much money you and your friends have saved on books' },
              { step: '4', title: 'Level up', desc: 'Complete reading challenges and climb the referral tiers' },
            ].map(item => (
              <div key={item.step} className="flex gap-3">
                <div className="w-7 h-7 rounded-full accent-gradient flex items-center justify-center text-xs font-bold flex-shrink-0">
                  {item.step}
                </div>
                <div>
                  <p className="text-sm font-semibold text-[var(--text)]">{item.title}</p>
                  <p className="text-xs text-[var(--text-muted)]">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
