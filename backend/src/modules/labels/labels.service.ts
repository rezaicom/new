import { Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import PDFDocument from 'pdfkit';
import * as QRCode from 'qrcode';
import * as bwipjs from 'bwip-js';
import { PrismaService } from '../../database/prisma.service';
import { TenantContextService } from '../../common/tenant/tenant-context.service';
import { ExportLabelsPdfDto, LabelTemplate } from './dto/label.dto';
import { shapePersianForPdf } from './persian-rtl.util';

const MM_TO_PT = 2.8346456693;

export interface PrintableCheckpointItem {
  orgName: string;
  code: string;
  title: string;
  zone: string;
  qrPayloadToken: string;
  barcodeValue: string;
}

@Injectable()
export class LabelsService {
  private readonly regularFontPath: string | null;
  private readonly boldFontPath: string | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {
    this.regularFontPath = this.resolveVazirmatnFont('Vazirmatn-UI-FD-Regular.ttf');
    this.boldFontPath = this.resolveVazirmatnFont('Vazirmatn-UI-FD-Bold.ttf');
  }

  private resolveVazirmatnFont(filename: string): string | null {
    const candidates = [
      path.resolve(process.cwd(), 'node_modules/vazirmatn/misc/UI-Farsi-Digits/fonts/ttf', filename),
      path.resolve(__dirname, '../../../../node_modules/vazirmatn/misc/UI-Farsi-Digits/fonts/ttf', filename),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  async exportPdfForTenant(
    dto: ExportLabelsPdfDto,
    queryFormat?: 'a4' | 'thermal',
    thermalSize?: '50x30mm' | '80mm',
  ): Promise<{ buffer: Buffer; filename: string }> {
    const tenantId = this.tenantContext.requireTenantId();

    const { tenant, checkpoints } = await this.prisma.withTenantTransaction(async (tx) => {
      const t = await tx.tenant.findUnique({ where: { id: tenantId } });
      const cps = await tx.checkpoint.findMany({
        where: { tenantId, id: { in: dto.checkpointIds }, deletedAt: null },
        include: {
          site: { select: { name: true } },
          floorPlan: { select: { name: true, floorLabel: true } },
        },
        orderBy: { code: 'asc' },
      });
      return { tenant: t, checkpoints: cps };
    });

    if (!tenant || checkpoints.length === 0) {
      throw new NotFoundException('No matching checkpoints found for label generation.');
    }

    const template = this.resolveTemplate(dto.template, queryFormat, thermalSize);

    const items: PrintableCheckpointItem[] = checkpoints.map((cp) => ({
      orgName: tenant.name,
      code: cp.code,
      title: cp.title,
      zone: cp.zone ?? cp.floorPlan?.floorLabel ?? cp.site.name,
      qrPayloadToken: cp.qrPayloadToken,
      barcodeValue: cp.barcodeValue,
    }));

    const buffer = await this.renderPdfBuffer({
      items,
      template,
      includeQr: dto.includeQr ?? true,
      includeBarcode: dto.includeBarcode ?? true,
      showCuttingGuides: dto.showCuttingGuides ?? true,
    });

    return {
      buffer,
      filename: `parto-guard-labels-${template.toLowerCase()}.pdf`,
    };
  }

  private resolveTemplate(
    bodyTemplate?: LabelTemplate,
    queryFormat?: 'a4' | 'thermal',
    thermalSize?: '50x30mm' | '80mm',
  ): LabelTemplate {
    if (queryFormat === 'thermal') {
      return thermalSize === '80mm' ? LabelTemplate.THERMAL_80MM : LabelTemplate.THERMAL_50x30MM;
    }
    if (queryFormat === 'a4') {
      return bodyTemplate === LabelTemplate.A4_GRID_3x7
        ? LabelTemplate.A4_GRID_3x7
        : LabelTemplate.A4_GRID_2x5;
    }
    return bodyTemplate ?? LabelTemplate.A4_GRID_2x5;
  }

  /**
   * Pure PDF renderer testable without a live database connection.
   */
  async renderPdfBuffer(options: {
    items: PrintableCheckpointItem[];
    template: LabelTemplate;
    includeQr: boolean;
    includeBarcode: boolean;
    showCuttingGuides: boolean;
  }): Promise<Buffer> {
    const isThermal =
      options.template === LabelTemplate.THERMAL_50x30MM ||
      options.template === LabelTemplate.THERMAL_80MM;

    const thermalWidthPt =
      options.template === LabelTemplate.THERMAL_80MM ? 80 * MM_TO_PT : 50 * MM_TO_PT;
    const thermalHeightPt =
      options.template === LabelTemplate.THERMAL_80MM ? 50 * MM_TO_PT : 30 * MM_TO_PT;

    const doc = new PDFDocument({
      size: isThermal ? [thermalWidthPt, thermalHeightPt] : 'A4',
      margin: 0,
      autoFirstPage: false,
      info: {
        Title: 'Parto Guard Checkpoint Labels',
        Author: 'Parto Guard (پرتو گشت)',
      },
    });

    if (this.regularFontPath) {
      doc.registerFont('Vazirmatn', this.regularFontPath);
    }
    if (this.boldFontPath) {
      doc.registerFont('Vazirmatn-Bold', this.boldFontPath);
    }

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    const finished = new Promise<Buffer>((resolve, reject) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
    });

    // Pre-generate QR & Code128 raster images for every checkpoint
    const renderedAssets = await Promise.all(
      options.items.map(async (item) => {
        const qrPng = options.includeQr
          ? await QRCode.toBuffer(item.qrPayloadToken, {
              type: 'png',
              errorCorrectionLevel: 'M',
              margin: 1,
              width: 240,
            })
          : null;

        const barcodePng = options.includeBarcode
          ? await bwipjs.toBuffer({
              bcid: 'code128',
              text: item.barcodeValue,
              scale: 3,
              height: 10,
              includetext: false,
            })
          : null;

        return { item, qrPng, barcodePng };
      }),
    );

    if (isThermal) {
      for (const asset of renderedAssets) {
        doc.addPage({ size: [thermalWidthPt, thermalHeightPt], margin: 0 });
        this.drawLabelCard(
          doc,
          2,
          2,
          thermalWidthPt - 4,
          thermalHeightPt - 4,
          asset.item,
          asset.qrPng,
          asset.barcodePng,
          false,
          options.template === LabelTemplate.THERMAL_50x30MM,
        );
      }
    } else {
      const cols = options.template === LabelTemplate.A4_GRID_3x7 ? 3 : 2;
      const rows = options.template === LabelTemplate.A4_GRID_3x7 ? 7 : 5;
      const perPage = cols * rows;
      const pageW = 595.28;
      const pageH = 841.89;
      const marginX = 24;
      const marginY = 26;
      const gapX = 10;
      const gapY = 10;
      const cardW = (pageW - marginX * 2 - gapX * (cols - 1)) / cols;
      const cardH = (pageH - marginY * 2 - gapY * (rows - 1)) / rows;

      renderedAssets.forEach((asset, idx) => {
        const slot = idx % perPage;
        if (slot === 0) {
          doc.addPage({ size: 'A4', margin: 0 });
        }
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const x = marginX + col * (cardW + gapX);
        const y = marginY + row * (cardH + gapY);

        this.drawLabelCard(
          doc,
          x,
          y,
          cardW,
          cardH,
          asset.item,
          asset.qrPng,
          asset.barcodePng,
          options.showCuttingGuides,
          cols === 3,
        );
      });
    }

    doc.end();
    return finished;
  }

  private drawLabelCard(
    doc: PDFKit.PDFDocument,
    x: number,
    y: number,
    w: number,
    h: number,
    item: PrintableCheckpointItem,
    qrPng: Buffer | null,
    barcodePng: Buffer | null,
    showCuttingGuides: boolean,
    compact: boolean,
  ): void {
    const regularFont = this.regularFontPath ? 'Vazirmatn' : 'Helvetica';
    const boldFont = this.boldFontPath ? 'Vazirmatn-Bold' : 'Helvetica-Bold';
    const pad = compact ? 5 : 8;

    doc.save();
    if (showCuttingGuides) {
      doc
        .lineWidth(0.6)
        .strokeColor('#94a3b8')
        .dash(3, { space: 3 })
        .rect(x, y, w, h)
        .stroke()
        .undash();
    } else {
      doc.lineWidth(0.5).strokeColor('#cbd5e1').rect(x, y, w, h).stroke();
    }

    // Header band with Organization Name (RTL Persian shaped)
    const headerH = compact ? 14 : 20;
    doc.rect(x, y, w, headerH).fill('#0f172a');
    doc
      .fillColor('#ffffff')
      .font(boldFont)
      .fontSize(compact ? 7 : 9.5)
      .text(shapePersianForPdf(item.orgName), x + pad, y + (compact ? 2.5 : 4), {
        width: w - pad * 2,
        align: 'right',
        lineBreak: false,
      });

    // QR Code on left side of label
    const qrSize = qrPng ? Math.min(h - headerH - pad * 2, compact ? 42 : 76) : 0;
    if (qrPng && qrSize > 16) {
      doc.image(qrPng, x + pad, y + headerH + pad, { width: qrSize, height: qrSize });
    }

    // Metadata text column on right side (RTL Persian)
    const textX = x + pad + (qrSize > 0 ? qrSize + pad : 0);
    const textW = Math.max(30, w - (textX - x) - pad);

    doc
      .fillColor('#0f172a')
      .font(boldFont)
      .fontSize(compact ? 7.5 : 11)
      .text(shapePersianForPdf(item.title), textX, y + headerH + pad, {
        width: textW,
        align: 'right',
        lineBreak: false,
      });

    doc
      .fillColor('#475569')
      .font(regularFont)
      .fontSize(compact ? 6.5 : 8.5)
      .text(shapePersianForPdf(item.zone), textX, y + headerH + pad + (compact ? 11 : 17), {
        width: textW,
        align: 'right',
        lineBreak: false,
      });

    doc
      .fillColor('#0f172a')
      .font('Helvetica-Bold')
      .fontSize(compact ? 6.5 : 9)
      .text(item.code, textX, y + headerH + pad + (compact ? 21 : 32), {
        width: textW,
        align: 'right',
        lineBreak: false,
      });

    // Code128 Barcode along bottom strip
    if (barcodePng) {
      const bcH = compact ? 16 : 26;
      const bcW = Math.min(textW, compact ? w - qrSize - pad * 3 : w - qrSize - pad * 3);
      if (bcW > 30 && h - headerH > bcH + 28) {
        doc.image(barcodePng, textX, y + h - bcH - pad, { width: bcW, height: bcH });
      }
    }

    doc.restore();
  }
}
