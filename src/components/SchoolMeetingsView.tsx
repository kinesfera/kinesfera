import React, { useEffect, useMemo, useState } from 'react';
import {
  ClinicalEvaluations,
  ComprehensiveReport,
  PatientAnamnesis,
  ProgressNote,
  SPMEvaluationRecord,
  SchoolCommitmentResponsible,
  SchoolCommitmentStatus,
  SchoolMeetingCommitment,
  SchoolMeetingParticipant,
  SchoolMeetingRecord,
  User
} from '../types';
import { formatDateDMY } from '../utils/ageHelper';
import { auth } from '../services/firebase';
import { spmEvaluationService } from '../services/spmEvaluationService';
import {
  buildEvidenceLinkedClassroomStrategies,
  buildSchoolMeetingMailtoHref,
  downloadSchoolMeetingDocx,
  evaluateCommitmentDeadlineStatus,
  formatSchoolMeetingWhatsAppText,
  generateSchoolFollowUpReportText,
  generateSchoolMeetingReportText,
  printSchoolMeetingPDF,
  summarizeAgreementsStatus,
  summarizeSchoolMotives
} from '../utils/schoolMeetingHelper';
import { SignaturePadInput } from './SignaturePadInput';
import {
  AlertTriangle,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Edit3,
  FileCheck2,
  FileText,
  Lock,
  Mail,
  MessageSquare,
  Plus,
  Printer,
  Save,
  School,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Users
} from 'lucide-react';

interface SchoolMeetingsViewProps {
  patients: User[];
  selectedPatientId: string;
  onSelectPatient: (patientId: string) => void;
  anamnesisData: Record<string, PatientAnamnesis>;
  evaluationsData: Record<string, ClinicalEvaluations>;
  progressNotes: ProgressNote[];
  comprehensiveReports: ComprehensiveReport[];
  schoolMeetings: SchoolMeetingRecord[];
  onSaveSchoolMeeting: (meeting: SchoolMeetingRecord) => Promise<void> | void;
  onDeleteSchoolMeeting: (meetingId: string) => Promise<void> | void;
  clinicianName: string;
  clinicianSpecialty: string;
  institution: string;
}

function createBlankMeeting(patient: User, uid: string, schoolHint?: string): SchoolMeetingRecord {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const fullName = `${patient.firstName} ${patient.lastName}`.trim();
  return {
    id: `esc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId: uid,
    patientId: patient.id,
    patientName: fullName,
    schoolName: schoolHint || '',
    meetingDate: today,
    participants: [
      {
        id: `part-${Date.now()}-1`,
        name: '',
        role: 'Docente / Educadora',
        rut: '',
        phone: ''
      }
    ],
    motives: {
      sensoryProfileDelivery: false,
      classroomApproachStrategies: true,
      schoolInclusionStrategies: false,
      otherMotiveChecked: false,
      otherMotiveText: ''
    },
    problemDescription: '',
    schoolStrengths: '',
    teacherStrategiesUsed: '',
    agreements: [''],
    commitments: [],
    includeInFamilyReport: false,
    guardianAuthorization: {
      authorized: false,
      authorizedBy: '',
      relationship: 'Madre / Padre / Apoderado',
      authorizationDate: today
    },
    createdAt: now,
    updatedAt: now
  };
}

async function compressAttachmentFile(file: File): Promise<{ dataUrl: string; name: string }> {
  const maxBytes = 420 * 1024;
  if (file.type.startsWith('image/')) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1100;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h);
            w = Math.round(w * ratio);
            h = Math.round(h * ratio);
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('No se pudo procesar la imagen adjunta.'));
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          if (dataUrl.length > maxBytes * 1.4) {
            reject(new Error('La imagen comprimida supera el límite permitido para Firestore (~420 KB).'));
            return;
          }
          resolve({ dataUrl, name: file.name });
        };
        img.onerror = () => reject(new Error('Archivo de imagen inválido.'));
        img.src = String(reader.result || '');
      };
      reader.onerror = () => reject(new Error('Error leyendo el archivo.'));
      reader.readAsDataURL(file);
    });
  }

  if (file.size > maxBytes) {
    throw new Error(
      `El archivo "${file.name}" pesa ${Math.round(file.size / 1024)} KB. Para guardar en Firestore el límite es 420 KB (sube una foto o PDF liviano).`
    );
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ dataUrl: String(reader.result || ''), name: file.name });
    reader.onerror = () => reject(new Error('No se pudo leer el archivo adjunto.'));
    reader.readAsDataURL(file);
  });
}

export const SchoolMeetingsView: React.FC<SchoolMeetingsViewProps> = ({
  patients,
  selectedPatientId,
  onSelectPatient,
  anamnesisData,
  evaluationsData,
  progressNotes,
  comprehensiveReports,
  schoolMeetings,
  onSaveSchoolMeeting,
  onDeleteSchoolMeeting,
  clinicianName,
  clinicianSpecialty,
  institution
}) => {
  const selectedPatient = useMemo(
    () => patients.find(p => p.id === selectedPatientId) || patients[0] || null,
    [patients, selectedPatientId]
  );

  const [spmRecords, setSpmRecords] = useState<SPMEvaluationRecord[]>([]);
  const [editingDraft, setEditingDraft] = useState<SchoolMeetingRecord | null>(null);
  const [reportMode, setReportMode] = useState<'single' | 'followup'>('single');
  const [editableReportText, setEditableReportText] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);

  // Load real SPM records from Firestore so classroom strategies cite actual SPM-2 scores
  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    spmEvaluationService
      .loadSPMEvaluationRecords(uid)
      .then(list => setSpmRecords(list))
      .catch(() => {
        // Silencioso; si no hay registros se indicará "No registrado"
      });
  }, [selectedPatient?.id]);

  // Reset editing draft when patient changes
  useEffect(() => {
    setEditingDraft(null);
    setEditableReportText('');
    setFeedbackMsg(null);
    setErrorMsg(null);
  }, [selectedPatient?.id]);

  const patientMeetings = useMemo(() => {
    if (!selectedPatient) return [];
    return schoolMeetings
      .filter(m => m.patientId === selectedPatient.id)
      .sort((a, b) => (b.meetingDate || '').localeCompare(a.meetingDate || ''));
  }, [schoolMeetings, selectedPatient]);

  const evidenceLink = useMemo(() => {
    if (!selectedPatient) {
      return { strategies: [], clinicalSourcesFound: [], missingSourcesNotes: [] };
    }
    return buildEvidenceLinkedClassroomStrategies({
      patient: selectedPatient,
      anamnesis: anamnesisData[selectedPatient.id],
      evaluation: evaluationsData[selectedPatient.id],
      spmRecords,
      progressNotes,
      comprehensiveReports
    });
  }, [selectedPatient, anamnesisData, evaluationsData, spmRecords, progressNotes, comprehensiveReports]);

  const handleStartNewMeeting = () => {
    if (!selectedPatient) return;
    const uid = auth.currentUser?.uid || '';
    if (!uid) {
      setErrorMsg('Inicia sesión en Firebase para crear y guardar actas escolares.');
      return;
    }
    const anam = anamnesisData[selectedPatient.id];
    const draft = createBlankMeeting(selectedPatient, uid, anam?.schoolOrCenter);
    setEditingDraft(draft);
    setEditableReportText(draft.generatedReportText || '');
    setFeedbackMsg(null);
    setErrorMsg(null);
  };

  const handleSelectExistingMeeting = (meeting: SchoolMeetingRecord) => {
    setEditingDraft({
      ...meeting,
      participants: meeting.participants.map(p => ({ ...p })),
      agreements: meeting.agreements.length > 0 ? [...meeting.agreements] : [''],
      commitments: meeting.commitments.map(c => ({ ...c })),
      guardianAuthorization: meeting.guardianAuthorization || {
        authorized: false,
        authorizedBy: '',
        relationship: 'Madre / Padre / Apoderado',
        authorizationDate: meeting.meetingDate
      }
    });
    setReportMode('single');
    setEditableReportText(meeting.generatedReportText || '');
    setFeedbackMsg(null);
    setErrorMsg(null);
  };

  const handleSaveMeeting = async () => {
    if (!editingDraft || !selectedPatient) return;
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setErrorMsg('Inicia sesión en Firebase para guardar reuniones escolares.');
      return;
    }
    if (!editingDraft.schoolName.trim()) {
      setErrorMsg('Indica el nombre del establecimiento escolar o jardín infantil.');
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const cleaned: SchoolMeetingRecord = {
        ...editingDraft,
        userId: uid,
        patientId: selectedPatient.id,
        patientName: `${selectedPatient.firstName} ${selectedPatient.lastName}`.trim(),
        schoolName: editingDraft.schoolName.trim(),
        agreements: editingDraft.agreements.map(a => a.trim()).filter(Boolean),
        generatedReportText:
          reportMode === 'single' && editableReportText.trim()
            ? editableReportText
            : editingDraft.generatedReportText,
        generatedFollowUpReportText:
          reportMode === 'followup' && editableReportText.trim()
            ? editableReportText
            : editingDraft.generatedFollowUpReportText,
        suggestedStrategiesUsed: evidenceLink.strategies,
        updatedAt: new Date().toISOString()
      };
      await onSaveSchoolMeeting(cleaned);
      setEditingDraft(cleaned);
      setFeedbackMsg('Acta y compromisos de reunión escolar guardados en Firebase.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando la reunión escolar.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleGenerateSingleReport = () => {
    if (!editingDraft || !selectedPatient) return;
    const text = generateSchoolMeetingReportText({
      meeting: editingDraft,
      patient: selectedPatient,
      strategies: evidenceLink.strategies,
      missingSourcesNotes: evidenceLink.missingSourcesNotes,
      clinicianName,
      clinicianSpecialty,
      institution
    });
    setReportMode('single');
    setEditableReportText(text);
    setEditingDraft(prev =>
      prev
        ? {
            ...prev,
            generatedReportText: text,
            generatedReportDate: new Date().toISOString().slice(0, 10),
            suggestedStrategiesUsed: evidenceLink.strategies
          }
        : prev
    );
    setFeedbackMsg('Informe de esta reunión generado con fuentes clínicas citadas. Puedes editarlo antes de exportar.');
  };

  const handleGenerateFollowUpReport = () => {
    if (!selectedPatient) return;
    const combinedMeetings = editingDraft
      ? [
          ...patientMeetings.filter(m => m.id !== editingDraft.id),
          editingDraft
        ]
      : patientMeetings;

    const text = generateSchoolFollowUpReportText({
      patient: selectedPatient,
      meetings: combinedMeetings,
      progressNotes,
      strategies: evidenceLink.strategies,
      clinicianName,
      institution
    });
    setReportMode('followup');
    setEditableReportText(text);
    if (editingDraft) {
      setEditingDraft(prev =>
        prev
          ? {
              ...prev,
              generatedFollowUpReportText: text
            }
          : prev
      );
    }
    setFeedbackMsg('Informe de seguimiento longitudinal generado a partir de las reuniones y evolución registrada.');
  };

  const isGuardianAuthorized = Boolean(editingDraft?.guardianAuthorization?.authorized);

  const handleExportDocx = async () => {
    if (!editingDraft || !selectedPatient || !isGuardianAuthorized) return;
    setIsExporting(true);
    try {
      const reportTitle =
        reportMode === 'followup'
          ? 'INFORME DE SEGUIMIENTO ESCOLAR Y EVOLUCIÓN'
          : 'INFORME DE REUNIÓN Y COORDINACIÓN ESCOLAR';
      const file = await downloadSchoolMeetingDocx({
        meeting: editingDraft,
        patient: selectedPatient,
        reportTitle,
        reportText: editableReportText,
        clinicianName,
        clinicianSpecialty
      });
      setFeedbackMsg(`Archivo Word descargado: ${file}`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo exportar a Word.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPDF = () => {
    if (!editingDraft || !selectedPatient || !isGuardianAuthorized) return;
    const reportTitle =
      reportMode === 'followup'
        ? 'INFORME DE SEGUIMIENTO ESCOLAR Y EVOLUCIÓN'
        : 'INFORME DE REUNIÓN Y COORDINACIÓN ESCOLAR';
    printSchoolMeetingPDF({
      meeting: editingDraft,
      patient: selectedPatient,
      reportTitle,
      reportText: editableReportText,
      clinicianName,
      clinicianSpecialty
    });
  };

  const handleCopyReport = () => {
    if (!editableReportText.trim() || !isGuardianAuthorized) return;
    navigator.clipboard.writeText(editableReportText);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 2500);
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingDraft) return;
    setErrorMsg(null);
    try {
      const res = await compressAttachmentFile(file);
      setEditingDraft(prev =>
        prev
          ? {
              ...prev,
              signedActaAttachmentDataUrl: res.dataUrl,
              signedActaAttachmentName: res.name
            }
          : prev
      );
      setFeedbackMsg(`Acta escaneada adjuntada: ${res.name}`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al adjuntar archivo.');
    } finally {
      e.target.value = '';
    }
  };

  // Helper mutators inside editingDraft
  const updateParticipant = (idx: number, patch: Partial<SchoolMeetingParticipant>) => {
    setEditingDraft(prev => {
      if (!prev) return prev;
      const list = [...prev.participants];
      list[idx] = { ...list[idx], ...patch };
      return { ...prev, participants: list };
    });
  };

  const addParticipant = () => {
    setEditingDraft(prev =>
      prev
        ? {
            ...prev,
            participants: [
              ...prev.participants,
              { id: `part-${Date.now()}`, name: '', role: '', rut: '', phone: '' }
            ]
          }
        : prev
    );
  };

  const removeParticipant = (idx: number) => {
    setEditingDraft(prev =>
      prev
        ? {
            ...prev,
            participants: prev.participants.filter((_, i) => i !== idx)
          }
        : prev
    );
  };

  const addCommitment = () => {
    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    setEditingDraft(prev =>
      prev
        ? {
            ...prev,
            commitments: [
              ...prev.commitments,
              {
                id: `comp-${Date.now()}`,
                description: '',
                responsible: 'escuela',
                dueDate: nextWeek,
                status: 'pendiente'
              }
            ]
          }
        : prev
    );
  };

  const updateCommitment = (idx: number, patch: Partial<SchoolMeetingCommitment>) => {
    setEditingDraft(prev => {
      if (!prev) return prev;
      const list = [...prev.commitments];
      list[idx] = { ...list[idx], ...patch };
      return { ...prev, commitments: list };
    });
  };

  const removeCommitment = (idx: number) => {
    setEditingDraft(prev =>
      prev
        ? {
            ...prev,
            commitments: prev.commitments.filter((_, i) => i !== idx)
          }
        : prev
    );
  };

  const whatsappHref = useMemo(() => {
    if (!editingDraft || !selectedPatient || !editableReportText.trim()) return '#';
    const msg = formatSchoolMeetingWhatsAppText(editingDraft, selectedPatient, editableReportText);
    return `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }, [editingDraft, selectedPatient, editableReportText]);

  const mailtoHref = useMemo(() => {
    if (!editingDraft || !selectedPatient || !editableReportText.trim()) return '#';
    return buildSchoolMeetingMailtoHref(editingDraft, selectedPatient, editableReportText);
  }, [editingDraft, selectedPatient, editableReportText]);

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Patient Selector Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
            <School className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              Reuniones con la Escuela (Acta, Compromisos e Informes)
            </h2>
            <p className="text-xs text-slate-500">
              Registro privado por usuario. Nunca se mezcla con Marketing ni con Informes Familiares sin autorización explícita.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedPatient?.id || ''}
            onChange={e => onSelectPatient(e.target.value)}
            className="text-xs font-bold text-slate-800 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-teal-500 cursor-pointer"
          >
            {patients.length === 0 ? (
              <option value="">(Sin usuarios registrados)</option>
            ) : (
              patients.map(p => (
                <option key={p.id} value={p.id}>
                  {p.firstName} {p.lastName} — RUT: {p.rut}
                </option>
              ))
            )}
          </select>

          {selectedPatient && (
            <button
              type="button"
              onClick={handleStartNewMeeting}
              className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Nueva reunión</span>
            </button>
          )}
        </div>
      </div>

      {/* Feedback / Error Banners */}
      {feedbackMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-xs font-bold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{feedbackMsg}</span>
          </span>
          <button type="button" onClick={() => setFeedbackMsg(null)} className="text-emerald-700 cursor-pointer">✕</button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs font-bold flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-rose-700 cursor-pointer">✕</button>
        </div>
      )}

      {!selectedPatient ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500 text-sm">
          Registra o selecciona un usuario para gestionar sus reuniones escolares.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT: Meeting Timeline List */}
          <div className="lg:col-span-4 space-y-3">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Historial Escolar ({patientMeetings.length})
                </h3>
                {patientMeetings.length > 0 && (
                  <button
                    type="button"
                    onClick={handleGenerateFollowUpReport}
                    className="text-[11px] font-bold text-teal-700 hover:text-teal-900 underline cursor-pointer"
                  >
                    Informe seguimiento
                  </button>
                )}
              </div>

              {patientMeetings.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500 space-y-2">
                  <School className="w-8 h-8 text-slate-300 mx-auto" />
                  <p>Sin reuniones registradas para {selectedPatient.firstName}.</p>
                  <button
                    type="button"
                    onClick={handleStartNewMeeting}
                    className="px-3 py-1.5 bg-teal-50 text-teal-800 border border-teal-200 rounded-lg font-bold cursor-pointer"
                  >
                    + Registrar primera reunión
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {patientMeetings.map(meeting => {
                    const summary = summarizeAgreementsStatus(meeting);
                    const motives = summarizeSchoolMotives(meeting.motives, selectedPatient.firstName);
                    const isActive = editingDraft?.id === meeting.id;
                    return (
                      <div
                        key={meeting.id}
                        onClick={() => handleSelectExistingMeeting(meeting)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer space-y-1.5 ${
                          isActive
                            ? 'bg-teal-50/70 border-teal-400 ring-1 ring-teal-300'
                            : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100/80'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                              <Calendar className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                              <span>{formatDateDMY(meeting.meetingDate)}</span>
                            </div>
                            <div className="text-xs font-bold text-teal-800 mt-0.5 flex items-center gap-1">
                              <Building2 className="w-3 h-3 shrink-0" />
                              <span>{meeting.schoolName || 'Establecimiento sin nombre'}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              onDeleteSchoolMeeting(meeting.id);
                              if (isActive) setEditingDraft(null);
                            }}
                            className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                            title="Eliminar reunión"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <p className="text-[11px] text-slate-600 line-clamp-2">
                          <strong>Motivo:</strong> {motives[0] || 'Sin motivo marcado'}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[10px] font-bold bg-white border border-slate-200 px-2 py-0.5 rounded-md text-slate-700">
                            {summary.summaryText}
                          </span>
                          {summary.overdueCount > 0 && (
                            <span className="text-[10px] font-black bg-rose-100 text-rose-800 border border-rose-300 px-2 py-0.5 rounded-md">
                              {summary.overdueCount} vencido(s)
                            </span>
                          )}
                          {summary.dueSoonCount > 0 && (
                            <span className="text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-md">
                              {summary.dueSoonCount} por vencer
                            </span>
                          )}
                          {meeting.guardianAuthorization?.authorized ? (
                            <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-md">
                              Autorizado
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-md">
                              Sin autoriz.
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Clinical Source Link Preview Card */}
            <div className="bg-gradient-to-br from-slate-50 to-teal-50/50 border border-teal-200 rounded-2xl p-4 space-y-2 text-xs">
              <div className="font-black text-teal-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-teal-700" />
                <span>Fuentes Clínicas Disponibles ({evidenceLink.clinicalSourcesFound.length})</span>
              </div>
              {evidenceLink.clinicalSourcesFound.length > 0 ? (
                <ul className="space-y-1 text-[11px] text-slate-700 list-disc pl-4">
                  {evidenceLink.clinicalSourcesFound.map((src, i) => (
                    <li key={i}>{src}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-slate-500">
                  No hay evaluaciones ni notas previas registradas todavía. En el informe aparecerán como "No registrado".
                </p>
              )}
            </div>
          </div>

          {/* RIGHT: Acta Form + Report Builder */}
          <div className="lg:col-span-8 space-y-5">
            {!editingDraft ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3 shadow-xs">
                <FileText className="w-10 h-10 text-teal-600 mx-auto" />
                <h3 className="text-sm font-black text-slate-900">
                  Selecciona una reunión del historial o crea una nueva acta escolar
                </h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Podrás registrar participantes con firma en pantalla o escaneo, motivos, acuerdos, compromisos con alertas de vencimiento e informes vinculados al SPM-2 y evolución clínica.
                </p>
                <button
                  type="button"
                  onClick={handleStartNewMeeting}
                  className="px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Nueva reunión con escuela</span>
                </button>
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
                {/* Form Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider bg-teal-100 text-teal-900 px-2.5 py-0.5 rounded-full">
                      Acta de Reuniones con Escuela
                    </span>
                    <h3 className="text-base font-black text-slate-900 mt-1">
                      Estudiante: {selectedPatient.firstName} {selectedPatient.lastName}
                    </h3>
                  </div>

                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleSaveMeeting}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-xs self-start sm:self-auto"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSaving ? 'Guardando...' : 'Guardar Acta en Firebase'}</span>
                  </button>
                </div>

                {/* Date & School */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Fecha de la reunión *</label>
                    <input
                      type="date"
                      value={editingDraft.meetingDate}
                      onChange={e => setEditingDraft(prev => prev ? { ...prev, meetingDate: e.target.value } : prev)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50 outline-hidden focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Colegio / Jardín Infantil *</label>
                    <input
                      type="text"
                      placeholder="Ej. Colegio San Agustín · Curso Kinder A"
                      value={editingDraft.schoolName}
                      onChange={e => setEditingDraft(prev => prev ? { ...prev, schoolName: e.target.value } : prev)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50 outline-hidden focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                </div>

                {/* Participants Table */}
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5 uppercase tracking-wider">
                      <Users className="w-4 h-4 text-teal-700" />
                      <span>Participantes y Firmas</span>
                    </h4>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>Subir acta escaneada</span>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          onChange={handleAttachmentUpload}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={addParticipant}
                        className="px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Agregar participante</span>
                      </button>
                    </div>
                  </div>

                  {editingDraft.signedActaAttachmentName && (
                    <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between text-xs">
                      <span className="font-bold text-emerald-900 flex items-center gap-1.5">
                        <FileCheck2 className="w-4 h-4 text-emerald-600" />
                        <span>Acta escaneada adjunta: {editingDraft.signedActaAttachmentName}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingDraft(prev =>
                            prev
                              ? {
                                  ...prev,
                                  signedActaAttachmentDataUrl: undefined,
                                  signedActaAttachmentName: undefined
                                }
                              : prev
                          )
                        }
                        className="text-rose-600 font-bold text-[11px] cursor-pointer"
                      >
                        Quitar
                      </button>
                    </div>
                  )}

                  <div className="space-y-3">
                    {editingDraft.participants.map((p, idx) => (
                      <div key={p.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                          <input
                            type="text"
                            placeholder="Nombre completo"
                            value={p.name}
                            onChange={e => updateParticipant(idx, { name: e.target.value })}
                            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                          />
                          <input
                            type="text"
                            placeholder="Rol (Docente, PIE, UTP...)"
                            value={p.role}
                            onChange={e => updateParticipant(idx, { role: e.target.value })}
                            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                          />
                          <input
                            type="text"
                            placeholder="RUT"
                            value={p.rut}
                            onChange={e => updateParticipant(idx, { rut: e.target.value })}
                            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                          />
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              placeholder="Teléfono"
                              value={p.phone}
                              onChange={e => updateParticipant(idx, { phone: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                            />
                            {editingDraft.participants.length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeParticipant(idx)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                                title="Eliminar participante"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        <SignaturePadInput
                          label={`Firma de ${p.name || 'participante'}`}
                          value={p.signatureDataUrl}
                          onChange={url => updateParticipant(idx, { signatureDataUrl: url })}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {/* a) Motivo(s) */}
                <div className="space-y-2.5 border-t border-slate-100 pt-4 text-xs">
                  <h4 className="font-black text-slate-900 uppercase tracking-wider">a) Motivo(s) de la reunión</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingDraft.motives.sensoryProfileDelivery}
                        onChange={e =>
                          setEditingDraft(prev =>
                            prev
                              ? {
                                  ...prev,
                                  motives: { ...prev.motives, sensoryProfileDelivery: e.target.checked }
                                }
                              : prev
                          )
                        }
                        className="mt-0.5 accent-teal-700"
                      />
                      <span>Entrega de encuesta de perfil sensorial de <strong>{selectedPatient.firstName}</strong></span>
                    </label>

                    <label className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingDraft.motives.classroomApproachStrategies}
                        onChange={e =>
                          setEditingDraft(prev =>
                            prev
                              ? {
                                  ...prev,
                                  motives: { ...prev.motives, classroomApproachStrategies: e.target.checked }
                                }
                              : prev
                          )
                        }
                        className="mt-0.5 accent-teal-700"
                      />
                      <span>Entregar estrategias de abordaje en aula según necesidades</span>
                    </label>

                    <label className="flex items-start gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingDraft.motives.schoolInclusionStrategies}
                        onChange={e =>
                          setEditingDraft(prev =>
                            prev
                              ? {
                                  ...prev,
                                  motives: { ...prev.motives, schoolInclusionStrategies: e.target.checked }
                                }
                              : prev
                          )
                        }
                        className="mt-0.5 accent-teal-700"
                      />
                      <span>Entregar estrategias de inclusión escolar en el aula/escuela</span>
                    </label>

                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingDraft.motives.otherMotiveChecked}
                          onChange={e =>
                            setEditingDraft(prev =>
                              prev
                                ? {
                                    ...prev,
                                    motives: { ...prev.motives, otherMotiveChecked: e.target.checked }
                                  }
                                : prev
                            )
                          }
                          className="accent-teal-700"
                        />
                        <span>Otro motivo</span>
                      </label>
                      {editingDraft.motives.otherMotiveChecked && (
                        <input
                          type="text"
                          placeholder="Especificar motivo..."
                          value={editingDraft.motives.otherMotiveText}
                          onChange={e =>
                            setEditingDraft(prev =>
                              prev
                                ? {
                                    ...prev,
                                    motives: { ...prev.motives, otherMotiveText: e.target.value }
                                  }
                                : prev
                            )
                          }
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                        />
                      )}
                    </div>
                  </div>
                </div>

                {/* Problemática, Fortalezas y Estrategias */}
                <div className="grid grid-cols-1 gap-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Problemática planteada</label>
                    <textarea
                      rows={2}
                      placeholder="Describe las principales dificultades observadas en aula o recreos..."
                      value={editingDraft.problemDescription}
                      onChange={e => setEditingDraft(prev => prev ? { ...prev, problemDescription: e.target.value } : prev)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50 outline-hidden focus:ring-2 focus:ring-teal-500"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Fortalezas descritas por la escuela</label>
                      <textarea
                        rows={2}
                        placeholder="Ej. Disposición al juego con pares, entusiasmo en actividades prácticas..."
                        value={editingDraft.schoolStrengths}
                        onChange={e => setEditingDraft(prev => prev ? { ...prev, schoolStrengths: e.target.value } : prev)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50 outline-hidden focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Estrategias utilizadas por los docentes</label>
                      <textarea
                        rows={2}
                        placeholder="Ej. Puesto adelante, anticipación verbal, apoyos visuales..."
                        value={editingDraft.teacherStrategiesUsed}
                        onChange={e => setEditingDraft(prev => prev ? { ...prev, teacherStrategiesUsed: e.target.value } : prev)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-slate-50 outline-hidden focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                  </div>
                </div>

                {/* b) Acuerdo(s) */}
                <div className="space-y-2 border-t border-slate-100 pt-4 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-slate-900 uppercase tracking-wider">b) Acuerdo(s)</h4>
                    <button
                      type="button"
                      onClick={() => setEditingDraft(prev => prev ? { ...prev, agreements: [...prev.agreements, ''] } : prev)}
                      className="text-[11px] font-bold text-teal-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar acuerdo</span>
                    </button>
                  </div>
                  <div className="space-y-2">
                    {editingDraft.agreements.map((ag, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-slate-400 w-5">{idx + 1}.</span>
                        <input
                          type="text"
                          placeholder="Acuerdo concreto tomado en la reunión..."
                          value={ag}
                          onChange={e =>
                            setEditingDraft(prev => {
                              if (!prev) return prev;
                              const next = [...prev.agreements];
                              next[idx] = e.target.value;
                              return { ...prev, agreements: next };
                            })
                          }
                          className="w-full px-3 py-1.5 border border-slate-300 rounded-lg bg-slate-50"
                        />
                        {editingDraft.agreements.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingDraft(prev =>
                                prev
                                  ? { ...prev, agreements: prev.agreements.filter((_, i) => i !== idx) }
                                  : prev
                              )
                            }
                            className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* c) Compromiso(s) con avisos de vencimiento */}
                <div className="space-y-2.5 border-t border-slate-100 pt-4 text-xs">
                  <div className="flex items-center justify-between">
                    <h4 className="font-black text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-amber-600" />
                      <span>c) Compromiso(s) y Alertas de Vencimiento</span>
                    </h4>
                    <button
                      type="button"
                      onClick={addCommitment}
                      className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Agregar compromiso</span>
                    </button>
                  </div>

                  {editingDraft.commitments.length === 0 ? (
                    <p className="text-[11px] text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-200">
                      Sin compromisos cargados. Usa "+ Agregar compromiso" para definir responsable y fecha límite.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {editingDraft.commitments.map((c, idx) => {
                        const dueEval = evaluateCommitmentDeadlineStatus(c);
                        return (
                          <div key={c.id} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full border ${dueEval.badgeClass}`}>
                                {dueEval.label}
                              </span>
                              <button
                                type="button"
                                onClick={() => removeCommitment(idx)}
                                className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                              <input
                                type="text"
                                placeholder="Descripción del compromiso..."
                                value={c.description}
                                onChange={e => updateCommitment(idx, { description: e.target.value })}
                                className="sm:col-span-5 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                              />
                              <select
                                value={c.responsible}
                                onChange={e => updateCommitment(idx, { responsible: e.target.value as SchoolCommitmentResponsible })}
                                className="sm:col-span-2 px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                              >
                                <option value="escuela">Escuela</option>
                                <option value="familia">Familia</option>
                                <option value="kinesiólogo">Kinesiólogo</option>
                              </select>
                              <input
                                type="date"
                                value={c.dueDate}
                                onChange={e => updateCommitment(idx, { dueDate: e.target.value })}
                                className="sm:col-span-3 px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                              />
                              <select
                                value={c.status}
                                onChange={e => updateCommitment(idx, { status: e.target.value as SchoolCommitmentStatus })}
                                className="sm:col-span-2 px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
                              >
                                <option value="pendiente">Pendiente</option>
                                <option value="en_proceso">En proceso</option>
                                <option value="cumplido">Cumplido</option>
                              </select>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Privacy & Guardian Authorization Box */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-xs">
                  {/* Guardian Authorization Required for School Export */}
                  <div className={`p-4 rounded-xl border space-y-2.5 ${isGuardianAuthorized ? 'bg-emerald-50/70 border-emerald-300' : 'bg-amber-50 border-amber-300'}`}>
                    <div className="font-black text-slate-900 flex items-center gap-1.5">
                      {isGuardianAuthorized ? (
                        <ShieldCheck className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <Lock className="w-4 h-4 text-amber-700" />
                      )}
                      <span>Autorización del Apoderado (Requerida para exportar/enviar)</span>
                    </div>
                    <label className="flex items-start gap-2 cursor-pointer font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={editingDraft.guardianAuthorization.authorized}
                        onChange={e =>
                          setEditingDraft(prev =>
                            prev
                              ? {
                                  ...prev,
                                  guardianAuthorization: {
                                    ...prev.guardianAuthorization,
                                    authorized: e.target.checked
                                  }
                                }
                              : prev
                          )
                        }
                        className="mt-0.5 accent-emerald-700"
                      />
                      <span>El apoderado autoriza entregar este informe y recomendaciones a la escuela</span>
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        placeholder="Nombre del apoderado"
                        value={editingDraft.guardianAuthorization.authorizedBy}
                        onChange={e =>
                          setEditingDraft(prev =>
                            prev
                              ? {
                                  ...prev,
                                  guardianAuthorization: {
                                    ...prev.guardianAuthorization,
                                    authorizedBy: e.target.value
                                  }
                                }
                              : prev
                          )
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                      <input
                        type="date"
                        value={editingDraft.guardianAuthorization.authorizationDate}
                        onChange={e =>
                          setEditingDraft(prev =>
                            prev
                              ? {
                                  ...prev,
                                  guardianAuthorization: {
                                    ...prev.guardianAuthorization,
                                    authorizationDate: e.target.value
                                  }
                                }
                              : prev
                          )
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  {/* Explicit Family Report Isolation Toggle */}
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                    <div className="font-black text-slate-900 flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-indigo-700" />
                      <span>Privacidad y Separación de Datos</span>
                    </div>
                    <p className="text-[11px] text-slate-600">
                      Por seguridad, las reuniones escolares nunca se muestran en Marketing ni se agregan automáticamente al Informe Familiar.
                    </p>
                    <label className="flex items-start gap-2 cursor-pointer font-semibold text-slate-800 pt-1">
                      <input
                        type="checkbox"
                        checked={editingDraft.includeInFamilyReport}
                        onChange={e =>
                          setEditingDraft(prev =>
                            prev ? { ...prev, includeInFamilyReport: e.target.checked } : prev
                          )
                        }
                        className="mt-0.5 accent-indigo-700"
                      />
                      <span>Incluir resumen de esta reunión en Informe Familiar (opcional)</span>
                    </label>
                  </div>
                </div>

                {/* Report Generator & Exports */}
                <div className="border-t border-slate-200 pt-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-black text-slate-900">
                        Informe Escolar & Seguimiento (Editable antes de exportar)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Conecta datos reales (SPM-2, evaluaciones, notas) citando la fuente exacta. Lo no registrado figura como "No registrado".
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateSingleReport}
                        className="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Generar informe</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleGenerateFollowUpReport}
                        className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        <span>Informe de seguimiento ({patientMeetings.length || 1})</span>
                      </button>
                    </div>
                  </div>

                  {editableReportText && (
                    <div className="space-y-3">
                      <textarea
                        rows={13}
                        value={editableReportText}
                        onChange={e => setEditableReportText(e.target.value)}
                        className="w-full px-4 py-3 border border-slate-300 rounded-2xl bg-slate-50 text-xs font-sans leading-relaxed outline-hidden focus:ring-2 focus:ring-teal-500"
                      />

                      {!isGuardianAuthorized && (
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold flex items-center gap-2">
                          <Lock className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>
                            Para exportar o compartir este informe con la escuela, primero marca la casilla de Autorización del Apoderado arriba.
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={!isGuardianAuthorized || isExporting}
                          onClick={handleExportDocx}
                          className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-600 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Word (.docx)</span>
                        </button>

                        <button
                          type="button"
                          disabled={!isGuardianAuthorized}
                          onClick={handleExportPDF}
                          className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-45 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>PDF (Logo Kinesfera)</span>
                        </button>

                        {isGuardianAuthorized ? (
                          <>
                            <a
                              href={whatsappHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                            <a
                              href={mailtoHref}
                              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>Correo</span>
                            </a>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 opacity-45 text-white text-xs font-bold flex items-center gap-1.5"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </button>
                            <button
                              type="button"
                              disabled
                              className="px-3.5 py-2 rounded-xl bg-indigo-600 opacity-45 text-white text-xs font-bold flex items-center gap-1.5"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>Correo</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          disabled={!isGuardianAuthorized}
                          onClick={handleCopyReport}
                          className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-45 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedReport ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedReport ? 'Copiado' : 'Copiar texto'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
