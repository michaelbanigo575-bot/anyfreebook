'use client';

import { ProfileImages } from '@/components/profile/ProfileImages';
import type { ImageStore } from '@/lib/profileImages';

const store: ImageStore = { save: async (_k, picture) => URL.createObjectURL(picture), remove: async () => {} };

export function SampleImages() {
  return <div className="content-wrapper py-4 max-w-3xl mx-auto"><ProfileImages store={store} initial={{ avatar: null, banner: null }} fallback="K" /></div>;
}
