import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

describe('NestJS AppModule Bootstrap & Swagger /api/docs Verification', () => {
  it('boots full AppModule and generates Swagger OpenAPI document with all core Phase 3 paths', async () => {
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.DISABLE_WORKERS = 'true';

    const app = await NestFactory.create(AppModule, { logger: false });
    try {
      app.setGlobalPrefix('api/v1');
      const config = new DocumentBuilder()
        .setTitle('Parto Guard (پرتو گشت) API')
        .setVersion('1.0.0')
        .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'BearerAuth')
        .addApiKey({ type: 'apiKey', in: 'header', name: 'X-API-Key' }, 'ApiKeyAuth')
        .build();

      const doc = SwaggerModule.createDocument(app, config);
      const paths = Object.keys(doc.paths);

      const requiredPaths = [
        '/api/v1/health',
        '/api/v1/auth/login',
        '/api/v1/auth/refresh',
        '/api/v1/api-keys',
        '/api/v1/tenants',
        '/api/v1/users',
        '/api/v1/sites',
        '/api/v1/sites/{siteId}/floor-plans',
        '/api/v1/checkpoints',
        '/api/v1/checkpoints/{id}/floor-pin',
        '/api/v1/routes',
        '/api/v1/shifts',
        '/api/v1/shifts/active-for-guard',
        '/api/v1/patrol-logs/sync',
        '/api/v1/patrols/sync-batch',
        '/api/v1/labels/export-pdf',
        '/api/v1/incidents',
        '/api/v1/incidents/sos',
        '/api/v1/subscriptions/current',
        '/api/v1/billing/verify/bazaar',
        '/api/v1/billing/verify/myket',
        '/api/v1/webhooks',
        '/api/v1/feature-flags',
        '/api/v1/audit-logs',
        '/api/v1/reports/compliance',
      ];

      for (const expected of requiredPaths) {
        assert.ok(paths.includes(expected), `Expected Swagger path missing: ${expected}`);
      }
      assert.ok(paths.length >= 25, `Expected at least 25 paths in Swagger, got ${paths.length}`);
    } finally {
      await app.close();
    }
  });
});
