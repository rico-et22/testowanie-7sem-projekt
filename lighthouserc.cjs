// Konfiguracja asercji budżetów wydajności Lighthouse CI (lhci)
// Progi zdefiniowane zgodnie z Core Web Vitals (Good) oraz budżetami zasobów
module.exports = {
  ci: {
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.9, aggregationMethod: 'median' }],
        'first-contentful-paint': ['warn', { maxNumericValue: 1800, aggregationMethod: 'median' }],
        'largest-contentful-paint': ['error', { maxNumericValue: 2500, aggregationMethod: 'median' }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1, aggregationMethod: 'median' }],
        'total-blocking-time': ['error', { maxNumericValue: 200, aggregationMethod: 'median' }],
        'speed-index': ['warn', { maxNumericValue: 3400, aggregationMethod: 'median' }],
        'server-response-time': ['error', { maxNumericValue: 600, aggregationMethod: 'median' }],
        
        // Budżety wagowe i ilościowe zasobów
        'resource-summary:script:size': ['warn', { maxNumericValue: 350 * 1024, aggregationMethod: 'median' }],
        'resource-summary:image:size': ['warn', { maxNumericValue: 800 * 1024, aggregationMethod: 'median' }],
        'resource-summary:font:size': ['warn', { maxNumericValue: 150 * 1024, aggregationMethod: 'median' }],
        'resource-summary:stylesheet:size': ['warn', { maxNumericValue: 200 * 1024, aggregationMethod: 'median' }],
        'resource-summary:total:size': ['warn', { maxNumericValue: 1600 * 1024, aggregationMethod: 'median' }],
        'resource-summary:total:count': ['warn', { maxNumericValue: 70, aggregationMethod: 'median' }],
        
        // Audyty optymalizacyjne
        'unused-javascript': ['warn', { maxLength: 0 }],
        'unused-css-rules': ['warn', { maxLength: 0 }],
        'modern-image-formats': ['warn', { minScore: 1 }],
        'uses-responsive-images': ['warn', { minScore: 1 }],
      },
    },
    upload: {
      target: 'filesystem',
      outputDir: './results/lhci',
    },
  },
};
