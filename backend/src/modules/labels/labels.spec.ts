import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { shapePersianForPdf } from './persian-rtl.util';
import { LabelsService } from './labels.service';
import { LabelTemplate } from './dto/label.dto';
import { TenantContextService } from '../../common/tenant/tenant-context.service';

describe('Persian RTL PDF Label Generator (A4 & Thermal)', () => {
  it('shapes Persian contextual glyphs and preserves embedded Latin codes LTR', () => {
    const shaped = shapePersianForPdf('پرتو گشت CP-001');
    assert.ok(shaped.includes('CP-001'), 'Latin serial code should remain LTR intact');
    assert.notEqual(shaped, 'پرتو گشت CP-001', 'Persian letters should be shaped & reordered');
    // Check Presentation Forms-B range characters exist
    assert.match(shaped, /[\uFB50-\uFEFF]/);
  });

  it('renders valid A4 Grid and 50x30mm Thermal PDFs with QR, Code128, and Vazirmatn font', async () => {
    const service = new LabelsService({} as never, new TenantContextService());
    const items = [
      {
        orgName: 'مجتمع صنعتی پارس نمونه',
        code: 'CP-001',
        title: 'درب ورودی اصلی نگهبانی',
        zone: 'محوطه بیرونی - گیت ۱',
        qrPayloadToken: 'PG1.33333333-3333-4333-8333-333333333333.1.demoSignature123456',
        barcodeValue: 'PG-THR01-001',
      },
      {
        orgName: 'مجتمع صنعتی پارس نمونه',
        code: 'CP-002',
        title: 'تابلو برق انبار A',
        zone: 'انبار ۱ - همکف',
        qrPayloadToken: 'PG1.44444444-4444-4444-8444-444444444444.1.demoSignature654321',
        barcodeValue: 'PG-THR01-002',
      },
    ];

    const a4Pdf = await service.renderPdfBuffer({
      items,
      template: LabelTemplate.A4_GRID_2x5,
      includeQr: true,
      includeBarcode: true,
      showCuttingGuides: true,
    });
    assert.equal(a4Pdf.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(a4Pdf.length > 5000, `Expected substantial A4 PDF buffer, got ${a4Pdf.length}`);

    const thermalPdf = await service.renderPdfBuffer({
      items,
      template: LabelTemplate.THERMAL_50x30MM,
      includeQr: true,
      includeBarcode: true,
      showCuttingGuides: false,
    });
    assert.equal(thermalPdf.subarray(0, 5).toString('ascii'), '%PDF-');
    assert.ok(thermalPdf.length > 5000, `Expected substantial Thermal PDF buffer, got ${thermalPdf.length}`);
  });
});
