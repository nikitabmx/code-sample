import type { Mapped } from '@/shared/static/utility';

import type { SESSION_STATUS } from './session.constants';

export type SessionStatus = Mapped<typeof SESSION_STATUS>;
