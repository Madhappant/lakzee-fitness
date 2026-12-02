import PDFDocument from 'pdfkit';

export interface DietPdfMealItem {
  foodName: string;
  servingSize: string;
  servings: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
}

export interface DietPdfMealSlot {
  slotName: string;
  time: string;
  items: DietPdfMealItem[];
  notes?: string;
  mealTotals: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
  };
}

export interface DietPdfGenerationInput {
  gymName: string;
  branchName: string;
  branchLocation?: string | null;
  memberName: string;
  memberCode: string;
  planTitle: string;
  goal: string;
  dietPreference: string;
  waterTargetLiters: number;
  targets: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
  };
  totals: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
  };
  meals: DietPdfMealSlot[];
  supplementsNote?: string | null;
  updatedAt: Date;
}

function formatDateIst(date: Date | null | undefined): string {
  if (!date) return 'Today';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(date));
}

function formatNum(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/**
 * Generates an executive Apple-inspired (#0A0A0C Obsidian / #F5F5F7 Chalk / #DBA12C Gold)
 * Personalized Diet Chart PDF completely in-memory using pdfkit.
 */
export class DietPdfService {
  async generateDietChartPdf(input: DietPdfGenerationInput): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 44,
        info: {
          Title: `Diet Chart - ${input.memberName} (#${input.memberCode})`,
          Author: input.gymName || 'Lakzee Fitness Studio',
          Subject: `${input.planTitle} (${input.goal})`,
        },
      });

      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', (err) => reject(err));

      const pageWidth = doc.page.width;
      const pageHeight = doc.page.height;
      const contentWidth = pageWidth - 88;
      const obsidian = '#0A0A0C';
      const chalk = '#F5F5F7';
      const gold = '#DBA12C';
      const goldLight = '#F2C14E';
      const muted = '#52525B';
      const border = '#E4E4E7';
      const surface = '#F4F4F5';

      // --- Header Band ---
      doc.rect(0, 0, pageWidth, 118).fill(obsidian);
      doc.rect(0, 118, pageWidth, 4).fill(gold);

      doc
        .fillColor(goldLight)
        .font('Helvetica-Bold')
        .fontSize(8.5)
        .text('PERSONALIZED NUTRITION & MACRO PLAN', 44, 28, { characterSpacing: 1.6 });

      doc
        .fillColor(chalk)
        .font('Helvetica-Bold')
        .fontSize(20)
        .text(input.gymName || 'LAKZEE FITNESS STUDIO', 44, 46, { width: contentWidth - 135 });

      const branchLine = [input.branchName, input.branchLocation].filter(Boolean).join('  |  ');
      doc
        .fillColor('#A1A1AA')
        .font('Helvetica')
        .fontSize(9)
        .text(branchLine || 'Performance & Nutrition Coaching', 44, 74, {
          width: contentWidth - 135,
        });

      doc
        .fillColor('#A1A1AA')
        .font('Helvetica')
        .fontSize(8.5)
        .text(`Updated: ${formatDateIst(input.updatedAt)}`, 44, 92);

      // Right Goal Badge
      doc.roundedRect(pageWidth - 156, 32, 112, 26, 6).fill(gold);
      doc
        .fillColor(obsidian)
        .font('Helvetica-Bold')
        .fontSize(9)
        .text(`${input.goal.toUpperCase()} · ${input.dietPreference.toUpperCase()}`, pageWidth - 156, 41, {
          width: 112,
          align: 'center',
        });

      // --- Member & Plan Summary Strip ---
      let cursorY = 140;
      doc.roundedRect(44, cursorY, contentWidth, 56, 8).fill(surface);
      doc
        .fillColor(obsidian)
        .font('Helvetica-Bold')
        .fontSize(12)
        .text(`${input.memberName}  (#${input.memberCode})`, 58, cursorY + 12, {
          width: contentWidth - 28,
        });
      doc
        .fillColor(muted)
        .font('Helvetica-Bold')
        .fontSize(9.5)
        .text(`Plan: ${input.planTitle}`, 58, cursorY + 31, { width: contentWidth - 28 });

      // --- Daily Macro Bento Grid (5 columns) ---
      cursorY += 70;
      const boxGap = 8;
      const boxWidth = (contentWidth - boxGap * 4) / 5;
      const macroCards: Array<{ label: string; planned: string; target: string }> = [
        {
          label: 'CALORIES',
          planned: `${formatNum(input.totals.calories)} kcal`,
          target: `Target: ${input.targets.calories}`,
        },
        {
          label: 'PROTEIN',
          planned: `${formatNum(input.totals.proteinG)}g`,
          target: `Target: ${formatNum(input.targets.proteinG)}g`,
        },
        {
          label: 'CARBS',
          planned: `${formatNum(input.totals.carbsG)}g`,
          target: `Target: ${formatNum(input.targets.carbsG)}g`,
        },
        {
          label: 'FATS',
          planned: `${formatNum(input.totals.fatsG)}g`,
          target: `Target: ${formatNum(input.targets.fatsG)}g`,
        },
        {
          label: 'HYDRATION',
          planned: `${formatNum(input.waterTargetLiters)} L`,
          target: 'Daily Goal',
        },
      ];

      macroCards.forEach((card, idx) => {
        const x = 44 + idx * (boxWidth + boxGap);
        doc.roundedRect(x, cursorY, boxWidth, 54, 6).fillAndStroke(chalk, border);
        doc
          .fillColor(muted)
          .font('Helvetica-Bold')
          .fontSize(7.2)
          .text(card.label, x + 8, cursorY + 10, { width: boxWidth - 16 });
        doc
          .fillColor(obsidian)
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(card.planned, x + 8, cursorY + 22, { width: boxWidth - 16 });
        doc
          .fillColor(muted)
          .font('Helvetica')
          .fontSize(7.5)
          .text(card.target, x + 8, cursorY + 38, { width: boxWidth - 16 });
      });

      cursorY += 72;

      const ensurePageSpace = (requiredHeight: number) => {
        if (cursorY + requiredHeight > pageHeight - 62) {
          doc.addPage();
          cursorY = 44;
        }
      };

      // --- Meal Timeline Section ---
      for (const meal of input.meals) {
        const estimatedHeight = 46 + Math.max(1, meal.items.length) * 20 + (meal.notes ? 18 : 0);
        ensurePageSpace(Math.min(estimatedHeight, 180));

        // Meal Slot Header Bar
        doc.roundedRect(44, cursorY, contentWidth, 26, 5).fill(obsidian);
        doc
          .fillColor(goldLight)
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .text(`${meal.slotName.toUpperCase()}  ·  ${meal.time}`, 54, cursorY + 8, {
            width: 260,
          });
        doc
          .fillColor(chalk)
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text(
            `${formatNum(meal.mealTotals.calories)} kcal  |  P ${formatNum(meal.mealTotals.proteinG)}g · C ${formatNum(meal.mealTotals.carbsG)}g · F ${formatNum(meal.mealTotals.fatsG)}g`,
            310,
            cursorY + 9,
            { width: contentWidth - 320, align: 'right' }
          );

        cursorY += 30;

        if (meal.items.length === 0) {
          doc
            .fillColor(muted)
            .font('Helvetica-Oblique')
            .fontSize(8.5)
            .text('No food items added to this meal slot.', 54, cursorY);
          cursorY += 18;
        } else {
          for (const item of meal.items) {
            ensurePageSpace(24);
            const qtyLabel = `${formatNum(item.servings)}x (${item.servingSize})`;
            doc
              .fillColor(obsidian)
              .font('Helvetica-Bold')
              .fontSize(9)
              .text(item.foodName, 54, cursorY, { width: 230 });
            doc
              .fillColor(muted)
              .font('Helvetica')
              .fontSize(8.5)
              .text(qtyLabel, 288, cursorY, { width: 105 });
            doc
              .fillColor(obsidian)
              .font('Helvetica')
              .fontSize(8.5)
              .text(
                `${formatNum(item.calories)} kcal · P:${formatNum(item.proteinG)}g C:${formatNum(item.carbsG)}g F:${formatNum(item.fatsG)}g`,
                396,
                cursorY,
                { width: contentWidth - 360, align: 'right' }
              );
            cursorY += 16;
            doc
              .moveTo(48, cursorY)
              .lineTo(44 + contentWidth - 4, cursorY)
              .strokeColor(border)
              .lineWidth(0.5)
              .stroke();
            cursorY += 5;
          }
        }

        if (meal.notes) {
          ensurePageSpace(22);
          doc
            .fillColor(muted)
            .font('Helvetica-Oblique')
            .fontSize(8.2)
            .text(`Coach Note: ${meal.notes}`, 54, cursorY, { width: contentWidth - 20 });
          cursorY += 16;
        }

        cursorY += 10;
      }

      // --- Supplements & Guidelines Box ---
      if (input.supplementsNote) {
        ensurePageSpace(70);
        doc.roundedRect(44, cursorY, contentWidth, 54, 6).fillAndStroke(surface, border);
        doc
          .fillColor(gold)
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .text('SUPPLEMENTS & COACHING GUIDELINES', 56, cursorY + 10);
        doc
          .fillColor(obsidian)
          .font('Helvetica')
          .fontSize(9)
          .text(input.supplementsNote, 56, cursorY + 24, { width: contentWidth - 24 });
      }

      // --- Footer ---
      doc
        .fillColor(muted)
        .font('Helvetica')
        .fontSize(7.8)
        .text(
          `Prepared by ${input.gymName || 'Lakzee Fitness Studio'} · Structured Athlete Nutrition Protocol`,
          44,
          pageHeight - 36,
          { width: contentWidth, align: 'center' }
        );

      doc.end();
    });
  }
}

export const dietPdfService = new DietPdfService();
