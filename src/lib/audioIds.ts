/** Audiobooks the in-app player can play: LibriVox books (lv-123) and Internet Archive audio (ia-audio-name). */
export const isAudioBook = (id: string) => /^lv-\d+$/.test(id) || id.startsWith('ia-audio-');
