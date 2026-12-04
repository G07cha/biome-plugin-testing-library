import type { RuleSpec } from '../runtime/define';
import noAwaitSyncQueries from './no-await-sync-queries';

export const RULES: readonly RuleSpec<any>[] = [noAwaitSyncQueries];
