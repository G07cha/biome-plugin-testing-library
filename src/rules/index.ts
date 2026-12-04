import type { RuleSpec } from '../runtime/define';
import awaitAsyncEvents from './await-async-events';
import awaitAsyncQueries from './await-async-queries';
import awaitAsyncUtils from './await-async-utils';
import consistentDataTestid from './consistent-data-testid';
import cstProbe from './internal/cst-probe';
import fakeRule from './internal/fake-rule';
import noAwaitSyncEvents from './no-await-sync-events';
import noAwaitSyncQueries from './no-await-sync-queries';
import noContainer from './no-container';
import noDebuggingUtils from './no-debugging-utils';
import noDomImport from './no-dom-import';
import noGlobalRegexpFlagInQuery from './no-global-regexp-flag-in-query';
import noManualCleanup from './no-manual-cleanup';
import noNodeAccess from './no-node-access';
import noPromiseInFireEvent from './no-promise-in-fire-event';
import noRenderInLifecycle from './no-render-in-lifecycle';
import noTestIdQueries from './no-test-id-queries';
import noUnnecessaryAct from './no-unnecessary-act';
import noWaitForMultipleAssertions from './no-wait-for-multiple-assertions';
import noWaitForSideEffects from './no-wait-for-side-effects';
import noWaitForSnapshot from './no-wait-for-snapshot';
import preferExplicitAssert from './prefer-explicit-assert';
import preferFindBy from './prefer-find-by';
import preferImplicitAssert from './prefer-implicit-assert';
import preferPresenceQueries from './prefer-presence-queries';
import preferQueryByDisappearance from './prefer-query-by-disappearance';
import preferQueryMatchers from './prefer-query-matchers';
import preferScreenQueries from './prefer-screen-queries';
import preferUserEvent from './prefer-user-event';
import preferUserEventSetup from './prefer-user-event-setup';
import renderResultNamingConvention from './render-result-naming-convention';

/** All 29 rules, sorted by upstream name. */
export const RULES: readonly RuleSpec<any>[] = [
	awaitAsyncEvents,
	awaitAsyncQueries,
	awaitAsyncUtils,
	consistentDataTestid,
	noAwaitSyncEvents,
	noAwaitSyncQueries,
	noContainer,
	noDebuggingUtils,
	noDomImport,
	noGlobalRegexpFlagInQuery,
	noManualCleanup,
	noNodeAccess,
	noPromiseInFireEvent,
	noRenderInLifecycle,
	noTestIdQueries,
	noUnnecessaryAct,
	noWaitForMultipleAssertions,
	noWaitForSideEffects,
	noWaitForSnapshot,
	preferExplicitAssert,
	preferFindBy,
	preferImplicitAssert,
	preferPresenceQueries,
	preferQueryByDisappearance,
	preferQueryMatchers,
	preferScreenQueries,
	preferUserEvent,
	preferUserEventSetup,
	renderResultNamingConvention,
];

/** Test-only rules (resolvable by name, never in presets). */
export const INTERNAL_RULES: readonly RuleSpec<any>[] = [fakeRule, cstProbe];
