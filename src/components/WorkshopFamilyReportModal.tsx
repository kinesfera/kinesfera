import React, { useState, useMemo, useEffect } from 'react';
import {
  PsychomotorBriefAnamnesis,
  PsychomotorFamilyReport,
  PsychomotorParticipant,
  PsychomotorParticipantEvaluation,
  PsychomotorWorkshopGroup,
  PsychomotorWorkshopSession,
  WorkshopFamilyAreaItem
} from '../types';
import { psychomotorWorkshopService } from '../services/psychomotorWorkshopService';
import {
  buildWorkshopFamilyReportDraft,
  formatWorkshopFamilyReportWhatsApp,
  openPrintableWorkshopFamilyReport,
  sanitizeWorkshopText
} from '../utils/psychomotorReportHelper';
import { downloadWorkshopFamilyReportAsDocx } from '../utils/docxExportHelper';
import { formatDateDMY } from '../utils/ageHelper';
import {
  BarChart3,
  CheckCircle2,
  Download,
  FileText,
  History,
  Loader2,
  Printer,
  Radar,
  Save,
  Send,
  X
} from 'lucide-react';

interface WorkshopFamilyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserId: string;
  participant: PsychomotorParticipant;
  group: PsychomotorWorkshopGroup;
  initialEval: PsychomotorParticipantEvaluation;
  finalEval?: PsychomotorParticipantEvaluation;
  briefAnamnesis?: PsychomotorBriefAnamnesis | null;
  sessions: PsychomotorWorkshopSession[];
  savedReports: PsychomotorFamilyReport[];
  clinicianName: string;
  clinicianSpecialty?: string;
  clinicianRegistry?: string;
  onReportSaved?: (saved: PsychomotorFamilyReport) => void;
}

export const WorkshopFamilyReportModal: React.FC<WorkshopFamilyReportModalProps> = ({
  isOpen,
  onClose,
  currentUserId,
  participant,
  group,
  initialEval,
  finalEval,
  briefAnamnesis,
  sessions,
  savedReports,
  clinicianName,
  clinicianSpecialty,
  clinicianRegistry,
  onReportSaved
}) => {
  const [selectedHistoryId, setSelectedHistoryId] = useState<string>('new_draft');
  const [report, setReport] = useState<PsychomotorFamilyReport>(() =>
    buildWorkshopFamilyReportDraft({
      participant,
      group,
      initialEval,
      finalEval,
      briefAnamnesis,
      sessions,
      clinicianName,
      clinicianSpecialty,
      clinicianRegistry
    })
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isExportingDocx, setIsExportingDocx] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (savedReports.length > 0 && selectedHistoryId !== 'new_draft') {
      const found = savedReports.find(r => r.id === selectedHistoryId);
      if (found) {
        setReport(
          buildWorkshopFamilyReportDraft({
            participant,
            group,
            initialEval,
            finalEval,
            briefAnamnesis,
            sessions,
            clinicianName,
            clinicianSpecialty,
            clinicianRegistry,
            existingReport: found
          })
        );
        return;
      }
    }
    setReport(
      buildWorkshopFamilyReportDraft({
        participant,
        group,
        initialEval,
        finalEval,
        briefAnamnesis,
        sessions,
        clinicianName,
        clinicianSpecialty,
        clinicianRegistry
      })
    );
  }, [isOpen, participant.id, initialEval.id, finalEval?.id, briefAnamnesis?.id, selectedHistoryId]);

  const sanitizedReport = useMemo<PsychomotorFamilyReport>(
    () => ({
      ...report,
      loQueObservamos: sanitizeWorkshopText(report.loQueObservamos),
      fortalezas: report.fortalezas.map(f => sanitizeWorkshopText(f)).filter(Boolean),
      objetivosTaller: report.objetivosTaller.map(o => sanitizeWorkshopText(o)).filter(Boolean),
      recomendacionesHogar: report.recomendacionesHogar
        .slice(0, 3)
        .map(r => sanitizeWorkshopText(r))
        .filter(Boolean),
      chartExplanation: sanitizeWorkshopText(report.chartExplanation)
    }),
    [report]
  );

  if (!isOpen) return null;

  const handleSaveToCloud = async () => {
    setIsSaving(true);
    try {
      const id =
        selectedHistoryId !== 'new_draft'
          ? selectedHistoryId
          : `pfamrep_${participant.id}_${report.reportDate}_${Date.now()}`;
      const saved = await psychomotorWorkshopService.saveFamilyReport(currentUserId, {
        ...sanitizedReport,
        id,
        updatedAt: new Date().toISOString()
      });
      setSelectedHistoryId(saved.id);
      setNotice('Informe guardado con fecha en la ficha del participante (Firebase).');
      onReportSaved?.(saved);
    } catch (err: any) {
      setNotice(`Error al guardar: ${err?.message || 'Verifica tu sesión.'}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadWord = async () => {
    setIsExportingDocx(true);
    try {
      const filename = await downloadWorkshopFamilyReportAsDocx(sanitizedReport);
      setNotice(`Archivo Word generado: ${filename}`);
    } catch (err: any) {
      setNotice(`No se pudo exportar Word: ${err?.message || 'Error inesperado'}`);
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleShareWhatsApp = async () => {
    const text = formatWorkshopFamilyReportWhatsApp(sanitizedReport);
    const digits = (participant.caregiverPhone || '').replace(/\D/g, '');
    if (digits.length >= 8) {
      const waUrl = `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
      window.open(waUrl, '_blank');
      setNotice('Mensaje preparado en WhatsApp.');
    } else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      setNotice('Texto del informe copiado al portapapeles para pegar en WhatsApp.');
    }
  };

  const trafficPillClass = (tl: WorkshopFamilyAreaItem['trafficLight']) =>
    tl === 'verde'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
      : tl === 'amarillo'
      ? 'bg-amber-100 text-amber-800 border-amber-300'
      : 'bg-rose-100 text-rose-800 border-rose-300';

  const chartScores = sanitizedReport.areaChartScores || [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl max-w-6xl w-full shadow-2xl border border-slate-200 flex flex-col max-h-[92vh]">
        {/* Header del Modal */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50 rounded-t-2xl">
          <div>
            <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-700" />
              <span>Informe Breve para Familias (1 Página) · {report.childName}</span>
            </h3>
            <p className="text-[11px] text-slate-500">
              Edita el texto antes de exportar a PDF, Word (.docx) o WhatsApp. Los datos permanecen privados bajo tu sesión.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {savedReports.length > 0 && (
              <div className="flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-slate-500" />
                <select
                  value={selectedHistoryId}
                  onChange={e => setSelectedHistoryId(e.target.value)}
                  className="text-xs border border-slate-300 rounded-lg px-2 py-1 bg-white font-semibold"
                >
                  <option value="new_draft">Nuevo borrador desde ficha actual</option>
                  {savedReports.map(r => (
                    <option key={r.id} value={r.id}>
                      Guardado: {formatDateDMY(r.reportDate)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Barra de acciones */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={handleSaveToCloud}
              className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Guardar en Ficha (Firebase)</span>
            </button>

            <button
              type="button"
              onClick={() => openPrintableWorkshopFamilyReport(sanitizedReport)}
              className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>PDF (1 Página)</span>
            </button>

            <button
              type="button"
              disabled={isExportingDocx}
              onClick={handleDownloadWord}
              className="px-3.5 py-1.5 bg-cyan-700 hover:bg-cyan-600 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
            >
              {isExportingDocx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Descargar Word (.docx)</span>
            </button>

            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="px-3.5 py-1.5 bg-green-600 hover:bg-green-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setReport(prev => ({ ...prev, preferredChartType: 'bar' }))}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                (report.preferredChartType || 'bar') === 'bar'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600'
              }`}
            >
              <BarChart3 className="w-3 h-3" />
              <span>Barras</span>
            </button>
            <button
              type="button"
              onClick={() => setReport(prev => ({ ...prev, preferredChartType: 'radar' }))}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                report.preferredChartType === 'radar'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600'
              }`}
            >
              <Radar className="w-3 h-3" />
              <span>Radar</span>
            </button>
          </div>
        </div>

        {notice && (
          <div className="mx-5 mt-3 px-3 py-2 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl text-xs font-semibold flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              {notice}
            </span>
            <button onClick={() => setNotice(null)} className="text-emerald-700 cursor-pointer">
              ✕
            </button>
          </div>
        )}

        {/* Contenido 2 columnas: Edición + Vista Previa 1 Página */}
        <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
          {/* COLUMNA IZQUIERDA: EDITOR */}
          <div className="lg:col-span-6 space-y-3.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Fecha del informe</label>
                <input
                  type="date"
                  value={report.reportDate}
                  onChange={e => setReport(prev => ({ ...prev, reportDate: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Profesional a cargo</label>
                <input
                  type="text"
                  value={report.professionalName}
                  onChange={e => setReport(prev => ({ ...prev, professionalName: e.target.value }))}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                "Lo que observamos" (3 a 5 líneas, lenguaje cercano para padres)
              </label>
              <textarea
                rows={4}
                value={report.loQueObservamos}
                onChange={e => setReport(prev => ({ ...prev, loQueObservamos: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs leading-relaxed"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Fortalezas del niño (2 a 3, una por línea)
              </label>
              <textarea
                rows={3}
                value={report.fortalezas.join('\n')}
                onChange={e =>
                  setReport(prev => ({
                    ...prev,
                    fortalezas: e.target.value.split('\n')
                  }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Notas breves de áreas a potenciar (con semáforo)
              </label>
              <div className="space-y-1.5">
                {report.areasAPotenciar.map((area, idx) => (
                  <div key={area.key} className="p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">{area.label}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${trafficPillClass(
                          area.trafficLight
                        )}`}
                      >
                        {area.levelLabel}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={area.note || ''}
                      onChange={e => {
                        const val = e.target.value;
                        setReport(prev => ({
                          ...prev,
                          areasAPotenciar: prev.areasAPotenciar.map((item, i) =>
                            i === idx ? { ...item, note: val } : item
                          )
                        }));
                      }}
                      className="w-full px-2 py-1 bg-white border border-slate-300 rounded text-[11px]"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Objetivos del taller para este niño (uno por línea)
              </label>
              <textarea
                rows={3}
                value={report.objetivosTaller.join('\n')}
                onChange={e =>
                  setReport(prev => ({
                    ...prev,
                    objetivosTaller: e.target.value.split('\n')
                  }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Recomendaciones para el hogar (máx. 3, concretas y basadas en juego, una por línea)
              </label>
              <textarea
                rows={3}
                value={report.recomendacionesHogar.slice(0, 3).join('\n')}
                onChange={e =>
                  setReport(prev => ({
                    ...prev,
                    recomendacionesHogar: e.target.value.split('\n').slice(0, 3)
                  }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">
                Explicación simple bajo el gráfico
              </label>
              <input
                type="text"
                value={report.chartExplanation}
                onChange={e => setReport(prev => ({ ...prev, chartExplanation: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
            </div>
          </div>

          {/* COLUMNA DERECHA: VISTA PREVIA HOJA 1 PÁGINA */}
          <div className="lg:col-span-6">
            <div className="bg-white border border-slate-300 rounded-xl p-4 shadow-sm space-y-3 text-[11px]">
              <div className="flex items-start justify-between border-b-2 border-cyan-600 pb-2">
                <div>
                  <div className="text-xs font-black text-cyan-800 uppercase">
                    Kinesfera Copiapó · Informe Breve para Familias
                  </div>
                  <div className="text-[10px] text-slate-500">Talleres de Psicomotricidad</div>
                </div>
                <div className="text-right">
                  <div className="text-[9px] text-slate-400 uppercase font-bold">Fecha</div>
                  <div className="font-bold text-slate-800 tabular-nums">
                    {formatDateDMY(sanitizedReport.reportDate)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2">
                <div>
                  <span className="text-[9px] text-slate-400 font-bold uppercase block">Niño</span>
                  <span className="font-bold text-slate-900">{sanitizedReport.childName}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-400 font-bold uppercase block">Edad</span>
                  <span className="font-bold text-slate-900">{sanitizedReport.chronologicalAgeText}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-400 font-bold uppercase block">Taller</span>
                  <span className="font-bold text-slate-900">{sanitizedReport.workshopName}</span>
                </div>
                <div>
                  <span className="text-[9px] text-slate-400 font-bold uppercase block">Horario</span>
                  <span className="font-bold text-slate-900">{sanitizedReport.workshopSchedule}</span>
                </div>
              </div>

              <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-2.5">
                <div className="text-[10px] font-black text-cyan-800 uppercase mb-1">Lo que observamos</div>
                <p className="text-slate-800 leading-relaxed">{sanitizedReport.loQueObservamos}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="border border-slate-200 rounded-lg p-2.5">
                  <div className="text-[10px] font-black text-emerald-800 uppercase mb-1">Fortalezas del niño</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {sanitizedReport.fortalezas.slice(0, 3).map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                </div>

                <div className="border border-slate-200 rounded-lg p-2.5">
                  <div className="text-[10px] font-black text-cyan-800 uppercase mb-1">
                    Áreas a potenciar en el taller
                  </div>
                  <div className="space-y-1.5">
                    {sanitizedReport.areasAPotenciar.slice(0, 3).map(a => (
                      <div key={a.key}>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-800">{a.label}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${trafficPillClass(
                              a.trafficLight
                            )}`}
                          >
                            {a.levelLabel}
                          </span>
                        </div>
                        {a.note && <p className="text-[10px] text-slate-600">{a.note}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Gráfico de 7 áreas */}
              <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/60">
                <div className="text-[10px] font-black text-slate-700 uppercase mb-2">
                  Perfil de las 7 áreas evaluadas (1 a 4)
                </div>

                {sanitizedReport.preferredChartType === 'radar' ? (
                  <svg viewBox="0 0 320 215" className="w-full max-w-[320px] mx-auto block">
                    {[1, 2, 3, 4].map(lv => {
                      const r = (lv / 4) * 70;
                      const pts = chartScores
                        .map((_, i) => {
                          const ang = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, chartScores.length);
                          return `${(160 + r * Math.cos(ang)).toFixed(1)},${(108 + r * Math.sin(ang)).toFixed(1)}`;
                        })
                        .join(' ');
                      return <polygon key={lv} points={pts} fill="none" stroke="#cbd5e1" strokeWidth="1" />;
                    })}
                    {chartScores.length >= 3 && (
                      <polygon
                        points={chartScores
                          .map((item, i) => {
                            const r = (Math.max(0.4, item.score) / 4) * 70;
                            const ang = -Math.PI / 2 + (2 * Math.PI * i) / chartScores.length;
                            return `${(160 + r * Math.cos(ang)).toFixed(1)},${(108 + r * Math.sin(ang)).toFixed(1)}`;
                          })
                          .join(' ')}
                        fill="rgba(8, 145, 178, 0.25)"
                        stroke="#0891b2"
                        strokeWidth="2"
                      />
                    )}
                    {chartScores.map((item, i) => {
                      const ang = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, chartScores.length);
                      const lx = 160 + 88 * Math.cos(ang);
                      const ly = 108 + 84 * Math.sin(ang);
                      const shortLbl = item.label.length > 13 ? `${item.label.slice(0, 12)}…` : item.label;
                      return (
                        <text
                          key={item.key}
                          x={lx}
                          y={ly}
                          fontSize="8.5"
                          fontWeight="700"
                          fill="#334155"
                          textAnchor="middle"
                        >
                          {shortLbl} ({item.score || '-'})
                        </text>
                      );
                    })}
                  </svg>
                ) : (
                  <div className="space-y-1.5">
                    {chartScores.map(item => {
                      const barColor =
                        item.trafficLight === 'verde'
                          ? 'bg-emerald-500'
                          : item.trafficLight === 'amarillo'
                          ? 'bg-amber-500'
                          : 'bg-rose-500';
                      const pct = Math.max(8, ((item.score || 0) / 4) * 100);
                      return (
                        <div key={item.key} className="flex items-center gap-2">
                          <span className="w-36 truncate font-semibold text-slate-700">{item.label}</span>
                          <div className="flex-1 h-2.5 bg-slate-200 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                          </div>
                          <span className="w-8 text-right font-bold text-slate-900 tabular-nums">
                            {item.score || '-'}/4
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
                <p className="text-[10px] text-slate-500 italic mt-2">{sanitizedReport.chartExplanation}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="border border-slate-200 rounded-lg p-2.5">
                  <div className="text-[10px] font-black text-cyan-800 uppercase mb-1">Objetivos del taller</div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700">
                    {sanitizedReport.objetivosTaller.map((o, i) => (
                      <li key={i}>{o}</li>
                    ))}
                  </ul>
                </div>

                <div className="border border-emerald-200 bg-emerald-50/70 rounded-lg p-2.5">
                  <div className="text-[10px] font-black text-emerald-900 uppercase mb-1">
                    Recomendaciones para el hogar (máx. 3)
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-slate-800">
                    {sanitizedReport.recomendacionesHogar.slice(0, 3).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600">
                <div>
                  <strong>Lugar:</strong> {sanitizedReport.workshopLocation} · <strong>Horario:</strong>{' '}
                  {sanitizedReport.workshopSchedule}
                </div>
                <div>
                  <strong>{sanitizedReport.professionalName}</strong> · {sanitizedReport.professionalRegistry}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
