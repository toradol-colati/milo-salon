import { httpRouter } from 'convex/server';

import { authComponent, createAuth } from './auth';

const http = httpRouter();

// Le rotte di accesso (/api/auth/*) le serve Convex stesso.
// CORS serve alla versione web, che chiama Convex da un altro dominio.
authComponent.registerRoutes(http, createAuth, { cors: true });

export default http;
