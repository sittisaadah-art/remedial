import { jsPDF } from 'jspdf';
import type { ExamResultPayload, StudentAnswerValue } from '../types/exam';

function formatAnswerValue(val: StudentAnswerValue | null): string {
  if (val === null || val === undefined) return '(Kosong)';
  if (Array.isArray(val)) return val.length > 0 ? val.join(', ') : '(Kosong)';
  return val.trim() !== '' ? val : '(Kosong)';
}

async function loadLogoAsDataUrl(url: string): Promise<{ dataUrl: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || 674;
        canvas.height = img.naturalHeight || 294;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: canvas.width,
          height: canvas.height,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function downloadStudentResultPdf(result: ExamResultPayload): Promise<void> {
  const { session, breakdown, items } = result;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  // Header with Uploaded Ar Rohmah Logo
  const logo = await loadLogoAsDataUrl('/assets/logo-arrohmah.png');
  if (logo) {
    const targetH = 14;
    const targetW = (logo.width / logo.height) * targetH;
    doc.addImage(logo.dataUrl, 'PNG', margin, y, targetW, targetH);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(11, 85, 132);
  doc.text('SMP AR ROHMAH BOGOR IIBS', pageWidth - margin, y + 4.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Yayasan Pendidikan Islam Ar Rohmah Malang · NPSN: 70061534', pageWidth - margin, y + 9.2, {
    align: 'right',
  });
  doc.text('Jl. Veteran III Jl. Tapos Lbc No. 18, Ciawi, Kab. Bogor', pageWidth - margin, y + 13.5, {
    align: 'right',
  });

  y += 19;
  doc.setDrawColor(11, 85, 132);
  doc.setLineWidth(0.6);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  // Report Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text(`LAPORAN HASIL UJIAN PSAS INFORMATIKA KELAS ${session.grade}`, pageWidth / 2, y, {
    align: 'center',
  });
  y += 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text('Semester Ganjil Tahun Ajaran 2026/2027', pageWidth / 2, y, { align: 'center' });
  y += 8;

  // Student Info + Score Summary Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentWidth, 34, 2, 2, 'FD');

  const leftX = margin + 4;
  const valX = margin + 36;
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text('Nama Siswa', leftX, y + 7);
  doc.text('NIS / Nomor', leftX, y + 13.5);
  doc.text('Kelas / Jenjang', leftX, y + 20);
  doc.text('Waktu Selesai', leftX, y + 26.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(`: ${session.studentName}`, valX, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.text(`: ${session.nis}`, valX, y + 13.5);
  doc.text(`: ${session.className} (Kelas ${session.grade})`, valX, y + 20);
  doc.text(
    `: ${session.submittedAt ? new Date(session.submittedAt).toLocaleString('id-ID') : '-'}`,
    valX,
    y + 26.5
  );

  // Score Box on Right
  const scoreBoxX = pageWidth - margin - 52;
  doc.setFillColor(session.passed ? 236 : 254, session.passed ? 253 : 242, session.passed ? 245 : 242);
  doc.setDrawColor(session.passed ? 16 : 220, session.passed ? 185 : 38, session.passed ? 129 : 38);
  doc.roundedRect(scoreBoxX, y + 3, 48, 28, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`NILAI AKHIR (KKM ${session.kkm})`, scoreBoxX + 24, y + 8.5, { align: 'center' });

  doc.setFontSize(20);
  doc.setTextColor(session.passed ? 5 : 185, session.passed ? 150 : 28, session.passed ? 105 : 28);
  doc.text(`${session.score}`, scoreBoxX + 24, y + 19, { align: 'center' });

  doc.setFontSize(9.5);
  doc.text(session.passed ? 'LULUS' : 'TIDAK LULUS', scoreBoxX + 24, y + 26.5, { align: 'center' });

  y += 40;

  // Integrity Status + Section Breakdown
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Rekapitulasi Per Bagian & Integritas', margin, y);
  y += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  const summaryLine = `Bagian A: ${breakdown.A.correct}/${breakdown.A.total} (${breakdown.A.earned}/${breakdown.A.max} pt)   |   Bagian B: ${breakdown.B.correct}/${breakdown.B.total} (${breakdown.B.earned}/${breakdown.B.max} pt)   |   Bagian C: ${breakdown.C.correct}/${breakdown.C.total} (${breakdown.C.earned}/${breakdown.C.max} pt)   |   Bagian D: ${breakdown.D.correct}/${breakdown.D.total} (${breakdown.D.earned}/${breakdown.D.max} pt)`;
  doc.text(summaryLine, margin, y);
  y += 5;

  const integrityLine = `Pelanggaran Integritas: ${session.violationCount} / 3 kali${
    session.status === 'terminated_violation'
      ? ' (Dihentikan otomatis karena 3x pelanggaran)'
      : ' (Diselesaikan normal)'
  }`;
  doc.setTextColor(session.violationCount > 0 ? 185 : 51, session.violationCount > 0 ? 28 : 65, session.violationCount > 0 ? 28 : 85);
  doc.text(integrityLine, margin, y);
  y += 8;

  // Question-by-Question Review & Pembahasan
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 85, 132);
  doc.text('Rincian Jawaban & Pembahasan Soal', margin, y);
  y += 5;

  for (const item of items) {
    const promptLines = doc.splitTextToSize(
      `${item.number}. [Bagian ${item.section}] ${item.prompt}${item.subPrompt ? ' ' + item.subPrompt : ''}`,
      contentWidth - 6
    );
    const ansLine = `Jawaban Anda: ${formatAnswerValue(item.studentAnswer)}   |   Kunci: ${formatAnswerValue(
      item.correctAnswer
    )}   |   Skor: ${item.earnedPoints}/${item.maxPoints} (${
      item.isCorrect ? 'Benar' : item.isPartial ? 'Sebagian' : 'Salah'
    })`;
    const expLines = doc.splitTextToSize(`Pembahasan: ${item.explanation}`, contentWidth - 6);

    const blockHeight = 6 + promptLines.length * 4.2 + 5 + expLines.length * 4 + 4;
    if (y + blockHeight > pageHeight - 14) {
      doc.addPage();
      y = 16;
    }

    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(margin, y, contentWidth, blockHeight, 1.5, 1.5, 'FD');

    let innerY = y + 5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(promptLines, margin + 3, innerY);
    innerY += promptLines.length * 4.2 + 1;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    if (item.isCorrect) {
      doc.setTextColor(5, 150, 105);
    } else if (item.isPartial) {
      doc.setTextColor(180, 83, 9);
    } else {
      doc.setTextColor(185, 28, 28);
    }
    doc.text(ansLine, margin + 3, innerY);
    innerY += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(expLines, margin + 3, innerY);

    y += blockHeight + 3;
  }

  const safeName = session.studentName.replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Hasil-PSAS-Kelas-${session.grade}-${safeName}.pdf`);
}
