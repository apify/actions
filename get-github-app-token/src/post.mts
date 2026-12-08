// Runs when the job ends: revokes the token the main step got.

import { createCore } from './core.mts';
import { revokeToken } from './revoke-token.mts';

await revokeToken(createCore());
