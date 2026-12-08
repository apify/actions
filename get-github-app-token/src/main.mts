// Entry point of the action: gets the token.

import { createCore } from './core.mts';
import { getToken } from './get-token.mts';

const core = createCore();
try {
    await getToken(core);
} catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error));
}
