// Single entry point for data access. Components and the store call `api.*`, never fetch directly.
import { http } from './http';
import { isLive, MODULES } from './config';
import { mock } from './mock';
import * as live from './modules';

export const api = {
  system: { health: () => http('/health') },
  ...live,
  // Initial data for the in-memory store. Live modules replace their slices; the rest come from mock data.
  async bootstrap(user) {
    const data = await mock.bootstrap();
    if (user?.role === 'student' && isLive('profiles')) {
      const { profile } = await live.profiles.get();
      data.candidates = [profile, ...data.candidates.filter((c) => c.id !== profile.id)];
      data.meId = profile.id;
    }
    return data;
  },
  liveModules: () => MODULES.filter(isLive),
};

export { isLive } from './config';
export { ApiError, setAccessToken } from './http';
