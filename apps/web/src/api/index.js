// Single entry point for data access. Components and the store call `api.*`, never fetch directly.
// Each function picks the live adapter when its module is enabled, otherwise the mock adapter.
import { http } from './http';
import { isLive, MODULES } from './config';
import { mock } from './mock';

export const api = {
  system: {
    // Always live: tells the UI whether the backend is reachable.
    health: () => http('/health'),
  },
  // Initial data for the in-memory store. As modules go live, their slices load from the API instead.
  async bootstrap() {
    const data = await mock.bootstrap();
    // Phase 1: no module is live yet. Later phases replace slices here, e.g.
    // if (isLive('jobs')) data.jobs = (await http('/jobs')).items;
    return data;
  },
  liveModules: () => MODULES.filter(isLive),
};

export { ApiError, setAccessToken } from './http';
