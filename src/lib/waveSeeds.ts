export function canonicalWaveSeed(seed: string) { return seed.startsWith('moodEnergy:') ? seed.replace('moodEnergy:','settingMoodEnergy:') : seed; }
