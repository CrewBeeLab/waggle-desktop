import { verifyFrontendFeatureMatrix } from './smoke/frontend-feature-matrix.test.ts';

await verifyFrontendFeatureMatrix();

console.log('frontend feature matrix test passed');
