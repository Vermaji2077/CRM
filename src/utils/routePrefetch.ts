export const pageLoaders = {
  login: () => import('../pages/Login'),
  dashboard: () => import('../pages/Dashboard'),
  leads: () => import('../pages/Leads'),
  contacts: () => import('../pages/Contacts'),
  companies: () => import('../pages/Companies'),
  deals: () => import('../pages/Deals'),
  tasks: () => import('../pages/Tasks'),
  activities: () => import('../pages/Activities'),
  reports: () => import('../pages/Reports'),
  ai: () => import('../pages/AiAssistant'),
  tickets: () => import('../pages/Tickets'),
  marketing: () => import('../pages/Marketing'),
  knowledge: () => import('../pages/KnowledgeBase'),
  automation: () => import('../pages/AutomationHub'),
  admin: () => import('../pages/AdminPanel'),
  settings: () => import('../pages/Settings'),
};

const ROUTE_LOADERS: ReadonlyArray<[string, () => Promise<unknown>]> = [
  ['/dashboard', pageLoaders.dashboard],
  ['/leads', pageLoaders.leads],
  ['/contacts', pageLoaders.contacts],
  ['/companies', pageLoaders.companies],
  ['/deals', pageLoaders.deals],
  ['/tasks', pageLoaders.tasks],
  ['/activities', pageLoaders.activities],
  ['/reports', pageLoaders.reports],
  ['/ai', pageLoaders.ai],
  ['/tickets', pageLoaders.tickets],
  ['/marketing', pageLoaders.marketing],
  ['/knowledge', pageLoaders.knowledge],
  ['/automation', pageLoaders.automation],
  ['/admin', pageLoaders.admin],
  ['/settings', pageLoaders.settings],
  ['/login', pageLoaders.login],
];

const prefetched = new Set<string>();

export function prefetchRoute(path: string): void {
  if (prefetched.has(path)) return;
  prefetched.add(path);

  const entry = ROUTE_LOADERS.find(([prefix]) => path.startsWith(prefix));
  if (entry) {
    void entry[1]().catch(() => {});
  }
}

let allPrefetched = false;

const PRIORITY_ROUTES = new Set(['/dashboard', '/leads', '/deals']);

export function prefetchAllRoutes(): void {
  if (allPrefetched || typeof window === 'undefined') return;
  allPrefetched = true;

  const priorityLoaders: Array<() => Promise<unknown>> = [];
  const secondaryLoaders: Array<() => Promise<unknown>> = [];

  for (const [prefix, load] of ROUTE_LOADERS) {
    if (prefix === '/login') continue;
    if (PRIORITY_ROUTES.has(prefix)) {
      priorityLoaders.push(load);
    } else {
      secondaryLoaders.push(load);
    }
  }

  const warm = () => {
    for (const load of priorityLoaders) {
      void load().catch(() => {});
    }

    // Stagger secondary route chunks in pairs to avoid saturating the main thread or network
    const batchSize = 2;
    for (let i = 0; i < secondaryLoaders.length; i += batchSize) {
      const batch = secondaryLoaders.slice(i, i + batchSize);
      const delayMs = 180 * (Math.floor(i / batchSize) + 1);
      setTimeout(() => {
        for (const load of batch) {
          void load().catch(() => {});
        }
      }, delayMs);
    }
  };

  if ('requestIdleCallback' in window) {
    (window as any).requestIdleCallback(warm, { timeout: 800 });
  } else {
    setTimeout(warm, 220);
  }
}
