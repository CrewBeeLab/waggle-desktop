import { verifyBuildAndPackagingSmoke } from './smoke/build-and-packaging.test.ts';
import { verifyFrontendFeatureMatrix } from './smoke/frontend-feature-matrix.test.ts';
import { verifyInspectorAndModelSurfacesSmoke } from './smoke/inspector-and-model-surfaces.test.ts';
import { verifyNavigationAndGatewaySmoke } from './smoke/navigation-and-gateway.test.ts';
import { verifyRendererBoundarySmoke } from './smoke/renderer-boundaries.test.ts';
import { verifyRunComposerSmoke } from './smoke/run-composer.test.ts';
import { verifyRuntimeControlPlaneSmoke } from './smoke/runtime-control-plane.test.ts';
import { verifyRunWatchRegistry } from './smoke/run-watch-registry.test.ts';
import { verifyWorkbenchShellSmoke } from './smoke/workbench-shell.test.ts';
import { verifyTaskNotifications } from './smoke/task-notifications.test.ts';
import { verifyActiveTaskExit } from './smoke/active-task-exit.test.ts';
import { verifyAttentionFeed } from './smoke/attention-feed.test.ts';
import { verifyBackgroundSessionTracking } from './smoke/background-session-tracking.test.ts';

await verifyBuildAndPackagingSmoke();
await verifyFrontendFeatureMatrix();
await verifyRuntimeControlPlaneSmoke();
await verifyRunWatchRegistry();
verifyBackgroundSessionTracking();
await verifyTaskNotifications();
await verifyActiveTaskExit();
await verifyAttentionFeed();
await verifyWorkbenchShellSmoke();
await verifyRunComposerSmoke();
await verifyInspectorAndModelSurfacesSmoke();
await verifyNavigationAndGatewaySmoke();
await verifyRendererBoundarySmoke();

console.log('desktop smoke test passed');
