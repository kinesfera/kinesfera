import React, { useState } from 'react';
import {
  AdaptiveWeeklyPlanRecord,
  ClinicalEvaluations,
  ComprehensiveReport,
  PatientAnamnesis,
  PaymentMethod,
  ProgressNote,
  ProgressNoteMode,
  RelaxationStoryRecord,
  SessionAreaOutcome,
  SessionPerformanceRating,
  User
} from '../types';
import { WeeklyHomePracticeModal } from './WeeklyHomePracticeModal';
import { GuidedSessionWizard, GuidedSessionSubmitPayload } from './GuidedSessionWizard';
import { RelaxationStoryModal } from './RelaxationStoryModal';
import { CompanyDocumentHeader } from './CompanyDocumentHeader';
import { calculatePatientAge, formatDateDMY } from '../utils/ageHelper';
import { CLINICAL_WORK_AREAS } from '../utils/adaptiveWeeklyPlanHelper';
import {
  buildAreaOutcomesFromGuidedClosing,
  collectSelectableObjectivesForPatient,
  sanitizeGuidedText
} from '../utils/guidedSessionHelper';
import { 
  Calendar, 
  CreditCard, 
  FileText, 
  Plus, 
  Trash2, 
  Edit3, 
  Search, 
  Printer, 
  Download, 
  User as UserIcon,
  Check, 
  X, 
  Sparkles, 
  ClipboardList, 
  FileSpreadsheet,
  Phone,
  Send,
  Smartphone,
  BookOpen
} from 'lucide-react';

interface PatientProgressSheetProps {
  patients: User[];
  selectedPatientId: string;
  onSelectPatient: (patientId: string) => void;
  progressNotes: ProgressNote[];
  adaptiveWeeklyPlans?: AdaptiveWeeklyPlanRecord[];
  onAddProgressNote: (note: Omit<ProgressNote, 'id'>) => void;
  onUpdateProgressNote: (note: ProgressNote) => void;
  onDeleteProgressNote: (noteId: string) => void;
  onSaveAdaptivePlan?: (plan: AdaptiveWeeklyPlanRecord) => Promise<void> | void;
  onOpenProgressReport?: () => void;
  onAddNewPatient?: () => void;
  anamnesisData?: Record<string, PatientAnamnesis>;
  evaluationsData?: Record<string, ClinicalEvaluations>;
  comprehensiveReports?: ComprehensiveReport[];
  relaxationStories?: RelaxationStoryRecord[];
  onSaveRelaxationStory?: (story: RelaxationStoryRecord) => Promise<void> | void;
  onDeleteRelaxationStory?: (storyId: string) => Promise<void> | void;
  onAcceptInstructionGoal?: (patientId: string, goalText: string) => Promise<void> | void;
  preloadedLaunch?: { patientId: string; goals: string[]; nonce: number } | null;
  onPreloadedLaunchConsumed?: () => void;
  uid?: string;
  clinicianName?: string;
  clinicianSpecialty?: string;
  clinicianInstitution?: string;
}

export const PatientProgressSheet: React.FC<PatientProgressSheetProps> = ({
  patients,
  selectedPatientId,
  onSelectPatient,
  progressNotes,
  adaptiveWeeklyPlans = [],
  onAddProgressNote,
  onUpdateProgressNote,
  onDeleteProgressNote,
  onSaveAdaptivePlan,
  onOpenProgressReport,
  onAddNewPatient,
  anamnesisData,
  evaluationsData,
  comprehensiveReports = [],
  relaxationStories = [],
  onSaveRelaxationStory,
  onDeleteRelaxationStory,
  onAcceptInstructionGoal,
  preloadedLaunch,
  onPreloadedLaunchConsumed,
  uid = '',
  clinicianName,
  clinicianSpecialty,
  clinicianInstitution
}) => {
  const [searchFilter, setSearchFilter] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [noteMode, setNoteMode] = useState<ProgressNoteMode>('guiada_fases');
  const [editingNote, setEditingNote] = useState<ProgressNote | null>(null);
  const [showWeeklyPracticeModal, setShowWeeklyPracticeModal] = useState(false);
  const [selectedNoteIdForPractice, setSelectedNoteIdForPractice] = useState<string | undefined>(undefined);
  const [showStoryModal, setShowStoryModal] = useState(false);
  const [preloadedGoalsForModal, setPreloadedGoalsForModal] = useState<string[] | undefined>(undefined);

  React.useEffect(() => {
    if (!preloadedLaunch) return;
    if (preloadedLaunch.patientId && preloadedLaunch.patientId !== selectedPatientId) {
      onSelectPatient(preloadedLaunch.patientId);
    }
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    setFormDate(`${dd}-${mm}-${yyyy}`);
    setEditingNote(null);
    setNoteMode('guiada_fases');
    setPreloadedGoalsForModal(preloadedLaunch.goals || []);
    setShowAddModal(true);
    onPreloadedLaunchConsumed?.();
  }, [preloadedLaunch?.nonce]);

  const handleOpenWeeklyPracticeModal = (noteId?: string) => {
    setSelectedNoteIdForPractice(noteId);
    setShowWeeklyPracticeModal(true);
  };

  // Form states for new / edit note
  const [formDate, setFormDate] = useState(() => {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  });
  const [formPayment, setFormPayment] = useState<PaymentMethod>('Efectivo');
  const [formPaymentStatus, setFormPaymentStatus] = useState<'Pagado' | 'Pendiente' | 'En convenio'>('Pagado');
  const [formPaymentAmount, setFormPaymentAmount] = useState<number>(25000);
  const [formPaymentDate, setFormPaymentDate] = useState<string>(() => formatDateDMY(new Date().toISOString().slice(0, 10)));
  const [formNotes, setFormNotes] = useState('');
  const [formWorkedGoals, setFormWorkedGoals] = useState<string[]>([]);
  const [formCustomGoal, setFormCustomGoal] = useState('');
  const [formAreaOutcomes, setFormAreaOutcomes] = useState<SessionAreaOutcome[]>([]);
  const [formSessionObservations, setFormSessionObservations] = useState('');

  const currentPatient = patients.find(p => p.id === selectedPatientId) || patients[0];
  const currentPatientAge = calculatePatientAge(currentPatient?.birthDate);
  const currentPatientEval = currentPatient && evaluationsData ? evaluationsData[currentPatient.id] : undefined;
  const selectablePatientObjectives = collectSelectableObjectivesForPatient({
    evaluations: currentPatientEval,
    comprehensiveReports,
    patientId: currentPatient?.id
  });

  // Notes filtered for current user
  const patientNotes = progressNotes.filter(n => n.patientId === currentPatient?.id);
  const progressIntervalTarget = Math.max(1, Number(currentPatient?.progressReportIntervalSessions) || 10);
  const isProgressReportDue = Boolean(currentPatient && patientNotes.length >= progressIntervalTarget);

  const filteredNotes = patientNotes.filter(n => 
    n.notes.toLowerCase().includes(searchFilter.toLowerCase()) ||
    n.date.includes(searchFilter) ||
    formatDateDMY(n.date).includes(searchFilter) ||
    n.paymentMethod.toLowerCase().includes(searchFilter.toLowerCase()) ||
    (n.paymentStatus && n.paymentStatus.toLowerCase().includes(searchFilter.toLowerCase()))
  );

  const handleOpenAddModal = () => {
    const today = new Date();
    const dd = String(today.getDate()).padStart(2, '0');
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const yyyy = today.getFullYear();
    setFormDate(`${dd}-${mm}-${yyyy}`);
    setFormPayment('Efectivo');
    setFormPaymentStatus('Pagado');
    setFormPaymentAmount(25000);
    setFormPaymentDate(`${dd}-${mm}-${yyyy}`);
    setFormNotes('');
    setFormWorkedGoals([]);
    setFormCustomGoal('');
    setFormAreaOutcomes([
      { area: 'Equilibrio y control postural', rating: 'Se mantuvo', observation: '' },
      { area: 'Coordinación y praxia global', rating: 'Se mantuvo', observation: '' }
    ]);
    setFormSessionObservations('');
    setEditingNote(null);
    setPreloadedGoalsForModal(undefined);
    // Sugerida por defecto para niños > 2 años; siempre editable a Nota libre
    setNoteMode(!currentPatientAge.isUnderTwo ? 'guiada_fases' : 'libre');
    setShowAddModal(true);
  };

  const handleOpenEditModal = (note: ProgressNote) => {
    setEditingNote(note);
    setNoteMode(note.mode === 'guiada_fases' && note.guidedSession ? 'guiada_fases' : 'libre');
    setFormDate(note.date);
    setFormPayment(note.paymentMethod);
    setFormPaymentStatus(note.paymentStatus || (note.paymentMethod === 'Pendiente' ? 'Pendiente' : 'Pagado'));
    setFormPaymentAmount(typeof note.amount === 'number' ? note.amount : (note.paymentMethod === 'Fonasa' ? 14500 : note.paymentMethod === 'Particular' ? 30000 : 25000));
    setFormPaymentDate(note.paymentDate || note.date);
    setFormNotes(note.notes);
    setFormWorkedGoals(note.workedGoals || []);
    setFormCustomGoal('');
    setFormAreaOutcomes(
      (note.areaOutcomes || []).map(a => ({
        ...a,
        rating: a.rating || ((a as unknown as { performance?: SessionPerformanceRating }).performance ?? 'Se mantuvo')
      }))
    );
    setFormSessionObservations(note.sessionObservations || '');
    setShowAddModal(true);
  };

  const handleGuidedNoteSubmit = (payload: GuidedSessionSubmitPayload, openWeeklyPlanAfter = false) => {
    if (!currentPatient) return;
    const areaOutcomes = buildAreaOutcomesFromGuidedClosing(payload.guidedSession.closing);
    const workedGoals = payload.guidedSession.selectedObjectives.map(sanitizeGuidedText).filter(Boolean);
    const closingNotes = [
      payload.guidedSession.closing.highlightedAchievements
        ? `Logros: ${sanitizeGuidedText(payload.guidedSession.closing.highlightedAchievements)}`
        : '',
      payload.guidedSession.closing.difficulties
        ? `Dificultades: ${sanitizeGuidedText(payload.guidedSession.closing.difficulties)}`
        : '',
      payload.guidedSession.closing.nextSessionSuggestion
        ? `Próxima sesión: ${sanitizeGuidedText(payload.guidedSession.closing.nextSessionSuggestion)}`
        : ''
    ]
      .filter(Boolean)
      .join(' · ');

    if (editingNote) {
      onUpdateProgressNote({
        ...editingNote,
        date: payload.date,
        sessionNumber: payload.guidedSession.sessionNumber,
        attendanceStatus: payload.guidedSession.attendanceStatus || 'presente',
        mode: 'guiada_fases',
        guidedSession: payload.guidedSession,
        paymentMethod: payload.paymentMethod || editingNote.paymentMethod,
        paymentStatus: payload.paymentStatus || editingNote.paymentStatus,
        amount: typeof payload.paymentAmount === 'number' ? payload.paymentAmount : editingNote.amount,
        paymentDate: payload.paymentDate || payload.date,
        notes: payload.summaryText,
        workedGoals,
        areaOutcomes,
        sessionObservations: closingNotes || undefined
      });
      const editedId = editingNote.id;
      setShowAddModal(false);
      setEditingNote(null);
      if (openWeeklyPlanAfter) handleOpenWeeklyPracticeModal(editedId);
    } else {
      onAddProgressNote({
        patientId: currentPatient.id,
        date: payload.date,
        sessionNumber: payload.guidedSession.sessionNumber,
        attendanceStatus: payload.guidedSession.attendanceStatus || 'presente',
        mode: 'guiada_fases',
        guidedSession: payload.guidedSession,
        paymentMethod: payload.paymentMethod || 'Efectivo',
        paymentStatus: payload.paymentStatus || 'Pagado',
        amount: typeof payload.paymentAmount === 'number' ? payload.paymentAmount : 25000,
        paymentDate: payload.paymentDate || payload.date,
        notes: payload.summaryText,
        professionalName: clinicianName || 'Klgo/a. Profesional Tratante',
        workedGoals,
        areaOutcomes,
        sessionObservations: closingNotes || undefined
      });
      setShowAddModal(false);
      setEditingNote(null);
      if (openWeeklyPlanAfter) handleOpenWeeklyPracticeModal(undefined);
    }
  };

  const toggleAreaOutcome = (areaName: string) => {
    setFormAreaOutcomes(prev => {
      const exists = prev.some(a => a.area === areaName);
      if (exists) return prev.filter(a => a.area !== areaName);
      if (prev.length >= 5) return prev;
      return [...prev, { area: areaName, rating: 'Se mantuvo' as SessionPerformanceRating, observation: '' }];
    });
  };

  const updateAreaPerformance = (areaName: string, rating: SessionPerformanceRating) => {
    setFormAreaOutcomes(prev =>
      prev.map(a => (a.area === areaName ? { ...a, rating } : a))
    );
  };

  const updateAreaObservation = (areaName: string, observation: string) => {
    setFormAreaOutcomes(prev =>
      prev.map(a => (a.area === areaName ? { ...a, observation } : a))
    );
  };

  const persistCurrentModalNote = () => {
    if (!formNotes.trim() || !currentPatient) return false;

    const cleanedOutcomes: SessionAreaOutcome[] = formAreaOutcomes.map(a => ({
      area: a.area,
      rating: a.rating || ((a as unknown as { performance?: SessionPerformanceRating }).performance ?? 'Se mantuvo'),
      observation: a.observation?.trim() || ''
    }));
    const cleanedGoals = formWorkedGoals.map(g => g.trim()).filter(Boolean);

    if (editingNote) {
      onUpdateProgressNote({
        ...editingNote,
        date: formDate,
        paymentMethod: formPayment,
        paymentStatus: formPaymentStatus,
        amount: Number(formPaymentAmount) || 0,
        paymentDate: formPaymentDate || formDate,
        notes: formNotes.trim(),
        workedGoals: cleanedGoals,
        areaOutcomes: cleanedOutcomes,
        sessionObservations: formSessionObservations.trim() || undefined
      });
    } else {
      onAddProgressNote({
        patientId: currentPatient.id,
        date: formDate,
        paymentMethod: formPayment,
        paymentStatus: formPaymentStatus,
        amount: Number(formPaymentAmount) || 0,
        paymentDate: formPaymentDate || formDate,
        notes: formNotes.trim(),
        professionalName: clinicianName || 'Klgo/a. Profesional Tratante',
        workedGoals: cleanedGoals,
        areaOutcomes: cleanedOutcomes,
        sessionObservations: formSessionObservations.trim() || undefined
      });
    }

    setShowAddModal(false);
    setEditingNote(null);
    return true;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    persistCurrentModalNote();
  };

  // Quick insertion helpers for common clinical pediatric therapy notes
  const appendSnippet = (snippet: string) => {
    setFormNotes(prev => prev ? `${prev} ${snippet}` : snippet);
  };

  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  const handleExportCSV = () => {
    if (!currentPatient) return;
    const headers = [
      'USUARIO',
      'RUT',
      'FECHA DE NACIMIENTO',
      'FICHA CLINICA',
      'DIAGNOSTICO',
      'FECHA SESION',
      'METODO DE PAGO',
      'NOTAS DE PROGRESO',
      'PROFESIONAL TRATANTE'
    ];
    const rows = patientNotes.map(n => [
      `"${currentPatient.firstName} ${currentPatient.lastName}"`,
      `"${currentPatient.rut}"`,
      `"${currentPatient.birthDate || ''}"`,
      `"${currentPatient.medicalRecordNumber || ''}"`,
      `"${currentPatient.diagnosis || ''}"`,
      `"${n.date}"`,
      `"${n.paymentMethod}"`,
      `"${n.notes.replace(/"/g, '""')}"`,
      `"${n.professionalName || 'Klgo/a. Profesional Tratante'}"`
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Plantilla_Progreso_${currentPatient.firstName}_${currentPatient.lastName}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setDownloadNotice(`Descargado CSV de ${currentPatient.firstName} ${currentPatient.lastName} (${patientNotes.length} sesiones)`);
    setTimeout(() => setDownloadNotice(null), 4000);
  };

  const handleExportAllCSV = () => {
    const headers = [
      'USUARIO',
      'RUT',
      'FECHA DE NACIMIENTO',
      'FICHA CLINICA',
      'DIAGNOSTICO',
      'FECHA SESION',
      'METODO DE PAGO',
      'NOTAS DE PROGRESO',
      'PROFESIONAL TRATANTE'
    ];

    const allRows: string[][] = [];

    // Group notes by each user
    patients.forEach(patient => {
      const notesForPatient = progressNotes.filter(n => n.patientId === patient.id);
      if (notesForPatient.length > 0) {
        notesForPatient.forEach(n => {
          allRows.push([
            `${patient.firstName} ${patient.lastName}`,
            patient.rut,
            patient.birthDate || '',
            patient.medicalRecordNumber || '',
            patient.diagnosis || '',
            n.date,
            n.paymentMethod,
            n.notes,
            n.professionalName || 'Klgo/a. Profesional Tratante'
          ]);
        });
      } else {
        // User with no notes yet
        allRows.push([
          `${patient.firstName} ${patient.lastName}`,
          patient.rut,
          patient.birthDate || '',
          patient.medicalRecordNumber || '',
          patient.diagnosis || '',
          'Sin sesiones registradas',
          '-',
          'Sin notas de progreso registradas a la fecha',
          'Klgo/a. Profesional Tratante'
        ]);
      }
    });

    const csvContent = '\uFEFF' + [
      headers.map(h => `"${h.replace(/"/g, '""')}"`).join(','),
      ...allRows.map(row => row.map(col => `"${String(col).replace(/"/g, '""')}"`).join(','))
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    const dateStr = new Date().toISOString().slice(0, 10);
    link.setAttribute('download', `Plantilla_Progreso_CONSOLIDADO_Todos_Usuarios_${dateStr}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    setDownloadNotice(`¡Descargado archivo CSV consolidado con todos los ${patients.length} usuarios y sus notas de progreso!`);
    setTimeout(() => setDownloadNotice(null), 5000);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden flex flex-col space-y-0">
      
      {/* Official Company Document Header with Logo Option */}
      <div className="p-6 pb-2">
        <CompanyDocumentHeader
          documentTitle="Plantilla de Progreso y Seguimiento Clínico Diario"
          documentSubtitle="Ficha y Registro Clínico de Sesiones · Kinesiología Pediátrica"
          emissionDate={formatDateDMY(new Date().toISOString().slice(0, 10))}
          recordNumber={currentPatient?.medicalRecordNumber || 'NN-01'}
        />
      </div>

      {/* Top Banner: PLANTILLA DE PROGRESO */}
      <div className="bg-slate-100/90 border-b border-slate-200 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-black uppercase tracking-widest text-slate-500 block">
            Ficha y Registro Clínico de Sesiones
          </span>
          <h2 className="text-2xl font-black text-slate-800 tracking-tight flex items-center gap-2">
            <span>PLANTILLA DE PROGRESO</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Button: Export ALL users CSV consolidated in one single file */}
          <button
            onClick={handleExportAllCSV}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
            title="Descargar la plantilla de progreso de TODOS los usuarios en un solo archivo CSV"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Descargar CSV Todos los Usuarios</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-white/20 text-white">
              {patients.length} usuarios
            </span>
          </button>

          {/* Button: Export current user CSV */}
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg shadow-2xs transition-colors cursor-pointer"
            title={`Exportar solo sesiones de ${currentPatient?.firstName} ${currentPatient?.lastName}`}
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>CSV Usuario Actual</span>
          </button>

          <button
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg shadow-2xs transition-colors cursor-pointer"
            title="Imprimir Plantilla"
          >
            <Printer className="w-3.5 h-3.5 text-slate-500" />
            <span>Imprimir</span>
          </button>

          {/* Button: Enviar Pauta Semanal vía WhatsApp / PDF */}
          <button
            onClick={() => handleOpenWeeklyPracticeModal()}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black rounded-lg shadow-xs transition-colors cursor-pointer ring-2 ring-emerald-300/50"
            title="Generar y Enviar Pauta Semanal para el Hogar vía WhatsApp / PDF"
          >
            <Phone className="w-4 h-4 text-emerald-100" />
            <span>📲 Pauta Semanal (WhatsApp / PDF)</span>
          </button>

          {/* Button: Generar cuento para la próxima sesión */}
          {currentPatient && onSaveRelaxationStory && (
            <button
              type="button"
              onClick={() => setShowStoryModal(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-cyan-700 hover:bg-cyan-600 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
              title="Generar cuento tranquilo para la fase de relajación de la próxima sesión"
            >
              <BookOpen className="w-4 h-4 text-cyan-100" />
              <span>Generar cuento para la próxima sesión</span>
            </button>
          )}

          <button
            onClick={handleOpenAddModal}
            className="flex items-center gap-1.5 px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Nueva Nota de Progreso</span>
          </button>
        </div>
      </div>

      {/* Download Alert Notice Banner */}
      {downloadNotice && (
        <div className="px-6 py-2.5 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs flex items-center justify-between animate-in fade-in duration-200">
          <span className="flex items-center gap-2 font-medium">
            <Check className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{downloadNotice}</span>
          </span>
          <button
            onClick={() => setDownloadNotice(null)}
            className="text-emerald-600 hover:text-emerald-900 text-xs font-bold p-1"
          >
            ✕
          </button>
        </div>
      )}

      {/* User Header Block (NOMBRE DEL USUARIO / FECHA DE NACIMIENTO / PROGRESO DEL USUARIO) */}
      <div className="p-6 bg-slate-50/60 border-b border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        
        {/* Left Side: User Name and Birthdate Boxes */}
        <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              NOMBRE DEL USUARIO
            </span>
            <span className="text-base font-extrabold text-slate-900 mt-0.5 block truncate">
              {currentPatient ? `${currentPatient.firstName} ${currentPatient.lastName}` : 'Sin usuarios registrados'}
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              {currentPatient ? `RUT: ${currentPatient.rut} ${currentPatient.medicalRecordNumber ? `· Ficha: ${currentPatient.medicalRecordNumber}` : ''}` : 'Crea tu primer usuario para registrar sesiones'}
            </span>
          </div>

          <div className="p-3 bg-white border border-slate-200 rounded-xl shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              FECHA DE NACIMIENTO (DÍA-MES-AÑO)
            </span>
            <span className="text-base font-extrabold text-slate-900 mt-0.5 block font-mono">
              {currentPatient?.birthDate ? formatDateDMY(currentPatient.birthDate) : 'No registrada'}
            </span>
            <span className="text-[11px] text-slate-500 truncate block">
              Diagnóstico: {currentPatient?.diagnosis || 'En evaluación clínica'}
            </span>
          </div>
        </div>

        {/* Right Side: Section Banner "PROGRESO DEL USUARIO" + Progress Report Alert */}
        <div className="md:col-span-4 flex flex-col justify-center items-start md:items-end text-left md:text-right gap-1.5">
          <span className="text-xl sm:text-2xl font-black tracking-tight text-slate-400/90 uppercase">
            PROGRESO DEL USUARIO
          </span>
          <span className="text-xs text-slate-500 font-medium">
            {patientNotes.length} sesión{patientNotes.length === 1 ? '' : 'es'} registrada{patientNotes.length === 1 ? '' : 's'} (corte cada {progressIntervalTarget})
          </span>
          {currentPatient && (isProgressReportDue || onOpenProgressReport) && (
            <div className="flex flex-wrap items-center gap-2 mt-1">
              {isProgressReportDue && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black animate-pulse">
                  ⚠️ Corresponde informe de progreso
                </span>
              )}
              {onOpenProgressReport && (
                <button
                  type="button"
                  onClick={onOpenProgressReport}
                  className="px-3 py-1 bg-cyan-700 hover:bg-cyan-600 text-white text-[11px] font-bold rounded-lg shadow-2xs transition-colors cursor-pointer"
                >
                  Generar informe de progreso →
                </button>
              )}
            </div>
          )}
        </div>

      </div>

      {/* Filter / Search Bar */}
      <div className="px-6 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-4">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Buscar en notas de progreso (ej. supino, sedente, rollo)..."
            value={searchFilter}
            onChange={e => setSearchFilter(e.target.value)}
            className="w-full text-xs pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <div className="text-xs text-slate-500">
          <span>Mostrando <strong>{filteredNotes.length}</strong> de <strong>{patientNotes.length}</strong> notas</span>
        </div>
      </div>

      {/* Structured Progress Table (FECHA | PAGO | NOTAS DE PROGRESO) */}
      <div className="overflow-x-auto flex-1">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-800 text-white text-xs font-extrabold uppercase tracking-wider">
              <th className="py-3 px-5 w-32 shrink-0 border-r border-slate-700">
                FECHA
              </th>
              <th className="py-3 px-5 w-36 shrink-0 border-r border-slate-700">
                PAGO
              </th>
              <th className="py-3 px-5">
                NOTAS DE PROGRESO
              </th>
              <th className="py-3 px-4 w-24 text-right">
                ACCIONES
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-xs">
            {filteredNotes.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-12 text-center text-slate-400 italic bg-white">
                  No se registran notas de progreso para este usuario aún. Haz clic en <strong>"+ Nueva Nota de Progreso"</strong> para registrar la primera sesión.
                </td>
              </tr>
            ) : (
              filteredNotes.map((note) => (
                <tr key={note.id} className="hover:bg-slate-50/70 transition-colors group">
                  
                  {/* FECHA Column */}
                  <td className="py-4 px-5 font-mono text-slate-700 font-bold border-r border-slate-200 align-top whitespace-nowrap bg-slate-50/40">
                    {formatDateDMY(note.date)}
                  </td>

                  {/* PAGO Column */}
                  <td className="py-4 px-5 border-r border-slate-200 align-top whitespace-nowrap bg-slate-50/20">
                    <div className="space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`inline-flex items-center gap-1 font-semibold px-2 py-0.5 rounded text-[11px] ${
                          note.paymentMethod === 'Efectivo'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : note.paymentMethod === 'Transferencia'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : note.paymentMethod === 'Fonasa'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : note.paymentMethod === 'Isapre'
                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                            : 'bg-slate-100 text-slate-700 border border-slate-200'
                        }`}>
                          <CreditCard className="w-3 h-3" />
                          <span>{note.paymentMethod}</span>
                        </span>

                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          (note.paymentStatus || (note.paymentMethod === 'Pendiente' ? 'Pendiente' : 'Pagado')) === 'Pagado'
                            ? 'bg-emerald-100 text-emerald-800'
                            : (note.paymentStatus || (note.paymentMethod === 'Pendiente' ? 'Pendiente' : 'Pagado')) === 'Pendiente'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-purple-100 text-purple-800'
                        }`}>
                          {note.paymentStatus || (note.paymentMethod === 'Pendiente' ? 'Pendiente' : 'Pagado')}
                        </span>
                      </div>

                      <div className="text-[11px] font-mono text-slate-600 flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800">
                          ${((typeof note.amount === 'number' ? note.amount : (note.paymentMethod === 'Fonasa' ? 14500 : note.paymentMethod === 'Particular' ? 30000 : 25000))).toLocaleString('es-CL')}
                        </span>
                        {note.paymentDate && (
                          <span className="text-[10px] text-slate-400">
                            {formatDateDMY(note.paymentDate)}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>

                  {/* NOTAS DE PROGRESO Column (Rich narrative text + closing outcomes) */}
                  <td className="py-4 px-5 text-slate-800 leading-relaxed align-top font-normal font-sans space-y-2">
                    {note.mode === 'guiada_fases' && note.guidedSession && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-indigo-800 font-semibold">
                        <span>Nota guiada por fases</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">Sesión #{note.guidedSession.sessionNumber}</span>
                        {note.attendanceStatus && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Asistencia: {note.attendanceStatus}</span>
                          </>
                        )}
                      </div>
                    )}
                    <p className="whitespace-pre-line text-xs sm:text-[13px] leading-6">
                      {note.notes}
                    </p>
                    {note.areaOutcomes && note.areaOutcomes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {note.areaOutcomes.map((ao, idx) => {
                          const areaRating = ao.rating || ((ao as unknown as { performance?: SessionPerformanceRating }).performance ?? 'Se mantuvo');
                          return (
                            <span
                              key={idx}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                areaRating === 'Mejoró'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : areaRating === 'Retrocedió'
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              <span>{ao.area}:</span>
                              <strong>{areaRating}</strong>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {note.sessionObservations && (
                      <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
                        <strong>Cierre para pauta en casa:</strong> {note.sessionObservations}
                      </p>
                    )}
                    {note.professionalName && (
                      <span className="text-[10px] text-slate-400 block mt-1">
                        Registrado por: {note.professionalName}
                      </span>
                    )}
                  </td>

                  {/* ACCIONES Column */}
                  <td className="py-4 px-4 text-right align-top whitespace-nowrap">
                    <div className="flex items-center justify-end gap-1.5 opacity-90 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => handleOpenWeeklyPracticeModal(note.id)}
                        className="flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-md transition-colors text-[11px] font-bold cursor-pointer shadow-2xs"
                        title="Generar y Enviar Pauta Semanal de esta sesión a la familia por WhatsApp / PDF"
                      >
                        <Phone className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Pauta Semanal</span>
                      </button>
                      <button
                        onClick={() => handleOpenEditModal(note)}
                        className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors cursor-pointer"
                        title="Editar nota"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm('¿Deseas eliminar esta nota de progreso?')) {
                            onDeleteProgressNote(note.id);
                          }
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                        title="Eliminar nota"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>

                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Patient Tabs Navigation (Strictly matching the spreadsheet tabs at the bottom!) */}
      <div className="bg-slate-100 border-t border-slate-300 p-2 flex items-center gap-1 overflow-x-auto shadow-inner">
        <span className="text-slate-400 pl-2 pr-1 font-bold text-xs select-none">
          Hojas:
        </span>

        {patients.length === 0 ? (
          <span className="text-slate-500 text-xs italic px-2 py-1">
            (Sin usuarios en la planilla de progreso)
          </span>
        ) : (
          patients.map((patient) => {
            const isActive = patient.id === selectedPatientId;
            const patientName = `${patient.firstName} ${patient.lastName || ''}`.trim();
            return (
              <button
                key={patient.id}
                onClick={() => onSelectPatient(patient.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-t-lg transition-all shrink-0 cursor-pointer flex items-center gap-1.5 border-t border-l border-r ${
                  isActive
                    ? 'bg-white text-indigo-700 border-indigo-400 shadow-xs font-bold border-b-2 border-b-indigo-600'
                    : 'bg-slate-200/80 hover:bg-slate-200 text-slate-700 border-slate-300'
                }`}
              >
                <UserIcon className="w-3 h-3 text-slate-400" />
                <span>{patientName}</span>
              </button>
            );
          })
        )}

        {onAddNewPatient && (
          <button
            onClick={onAddNewPatient}
            className="px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-200/60 hover:bg-slate-300 rounded-lg transition-colors shrink-0 ml-1 cursor-pointer"
            title="Añadir nuevo usuario"
          >
            +
          </button>
        )}
      </div>

      {/* Add / Edit Progress Note Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-3xl w-full p-6 space-y-4 animate-in zoom-in-95 duration-150 max-h-[92vh] overflow-y-auto">
            
            <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-indigo-600" />
                  <span>{editingNote ? 'Editar Nota de Progreso' : 'Registrar Nueva Nota de Progreso'}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Usuario: <strong>{currentPatient?.firstName} {currentPatient?.lastName}</strong> ({currentPatient?.rut})
                  {currentPatientAge.ageText ? ` · ${currentPatientAge.ageText}` : ''}
                </p>
              </div>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Selector de modo: Nota guiada por fases vs Nota libre */}
            {(!editingNote || editingNote.mode === 'guiada_fases') && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2 bg-slate-100 rounded-xl">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setNoteMode('guiada_fases')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      noteMode === 'guiada_fases'
                        ? 'bg-white text-indigo-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Nota guiada por fases {!currentPatientAge.isUnderTwo ? '(Sugerida > 2 años)' : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteMode('libre')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      noteMode === 'libre'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Nota libre {currentPatientAge.isUnderTwo ? '(Sugerida < 2 años)' : ''}
                  </button>
                </div>
                <span className="text-[11px] text-slate-500 pr-2">
                  Las notas antiguas mantienen su formato original.
                </span>
              </div>
            )}

            {noteMode === 'guiada_fases' && currentPatient ? (
              <GuidedSessionWizard
                uid={uid}
                targetType="paciente"
                targetId={currentPatient.id}
                subjectName={`${currentPatient.firstName} ${currentPatient.lastName}`.trim()}
                subjectMeta={currentPatientAge.ageText || undefined}
                isUnderTwo={currentPatientAge.isUnderTwo}
                initialDate={formDate}
                defaultSessionNumber={editingNote?.sessionNumber || patientNotes.length + 1}
                availableObjectives={Array.from(
                  new Set([...(preloadedGoalsForModal || []), ...selectablePatientObjectives])
                )}
                preloadedObjectives={!editingNote ? preloadedGoalsForModal : undefined}
                existingGuidedSession={editingNote?.guidedSession || null}
                initialPaymentMethod={formPayment}
                initialPaymentStatus={formPaymentStatus}
                initialPaymentAmount={formPaymentAmount}
                initialPaymentDate={formPaymentDate}
                previousPatientNotes={patientNotes.filter(n => n.id !== editingNote?.id)}
                preparedStories={relaxationStories.filter(s => s.scope === 'individual' && s.patientId === currentPatient.id)}
                onAcceptInstructionGoal={
                  onAcceptInstructionGoal
                    ? (goalText) => onAcceptInstructionGoal(currentPatient.id, goalText)
                    : undefined
                }
                onCancel={() => {
                  setPreloadedGoalsForModal(undefined);
                  setShowAddModal(false);
                }}
                onSubmit={handleGuidedNoteSubmit}
                isEditing={Boolean(editingNote)}
              />
            ) : (
            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* FECHA */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    FECHA DE LA SESIÓN (DÍA-MES-AÑO)
                  </label>
                  <input
                    type="text"
                    required
                    value={formDate}
                    onChange={e => setFormDate(e.target.value)}
                    placeholder="DD-MM-AAAA (ej. 28-07-2026)"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono outline-hidden"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Formato: DD-MM-AAAA
                  </span>
                </div>

                {/* PAGO Y CONTROL FINANCIERO */}
                <div className="sm:col-span-2 p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Registro de Pago de la Sesión (Guardado en Firestore)</span>
                    </span>
                    <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-100/70 px-2 py-0.5 rounded-md">
                      Sincronizado en la nube
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    {/* Medio */}
                    <div>
                      <label className="font-bold text-slate-600 block mb-1 text-[11px]">Medio de Pago</label>
                      <select
                        value={formPayment}
                        onChange={e => {
                          const val = e.target.value as PaymentMethod;
                          setFormPayment(val);
                          if (val === 'Pendiente') setFormPaymentStatus('Pendiente');
                          if (val === 'Fonasa') setFormPaymentAmount(14500);
                          else if (val === 'Particular') setFormPaymentAmount(30000);
                        }}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-medium"
                      >
                        <option value="Efectivo">Efectivo</option>
                        <option value="Transferencia">Transferencia</option>
                        <option value="Fonasa">Bono Fonasa</option>
                        <option value="Isapre">Reembolso Isapre</option>
                        <option value="Tarjeta">Tarjeta Débito/Crédito</option>
                        <option value="Particular">Particular</option>
                        <option value="Bono Web">Bono Web / Convenio</option>
                        <option value="Pendiente">Pendiente de Pago</option>
                      </select>
                    </div>

                    {/* Estado */}
                    <div>
                      <label className="font-bold text-slate-600 block mb-1 text-[11px]">Estado del Pago</label>
                      <select
                        value={formPaymentStatus}
                        onChange={e => setFormPaymentStatus(e.target.value as 'Pagado' | 'Pendiente' | 'En convenio')}
                        className={`w-full px-2.5 py-1.5 border rounded-lg font-bold ${
                          formPaymentStatus === 'Pagado' 
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300' 
                            : formPaymentStatus === 'Pendiente'
                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                            : 'bg-purple-50 text-purple-800 border-purple-300'
                        }`}
                      >
                        <option value="Pagado">✓ Pagado</option>
                        <option value="Pendiente">⏳ Pendiente</option>
                        <option value="En convenio">🤝 En convenio</option>
                      </select>
                    </div>

                    {/* Monto CLP */}
                    <div>
                      <label className="font-bold text-slate-600 block mb-1 text-[11px]">Monto ($ CLP)</label>
                      <input
                        type="number"
                        min="0"
                        step="500"
                        value={formPaymentAmount}
                        onChange={e => setFormPaymentAmount(Number(e.target.value))}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono font-bold text-slate-800"
                        placeholder="25000"
                      />
                    </div>

                    {/* Fecha de Pago */}
                    <div>
                      <label className="font-bold text-slate-600 block mb-1 text-[11px]">Fecha de Pago</label>
                      <input
                        type="text"
                        value={formPaymentDate}
                        onChange={e => setFormPaymentDate(e.target.value)}
                        placeholder="YYYY-MM-DD"
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono text-[11px]"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* NOTAS DE PROGRESO */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    NOTAS DE PROGRESO Y EVOLUCIÓN CLÍNICA
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Kinesiología y Neurorehabilitación
                  </span>
                </div>

                <textarea
                  required
                  rows={6}
                  value={formNotes}
                  onChange={e => setFormNotes(e.target.value)}
                  placeholder="Detalla la sesión: acompañamiento familiar, posición decúbito supino/prono, tracción a sedente, control cefálico, equilibrio sagital/frontal, flexibilidad EEII/EESS, rollo de espuma, educación a la familia..."
                  className="w-full px-3 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-sans text-xs leading-relaxed outline-hidden"
                />
              </div>

              {/* Quick Clinical Snippets for faster typing */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5">
                <span className="text-[11px] font-bold text-slate-600 block flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-indigo-500" />
                  <span>Insertar Frases Clínicas Rápidas (Pediátricas):</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Usuario llega con su madre.',
                    'Se realizan movimientos generales de articulación.',
                    'Permanece en decúbito supino por 7 min, inicia giro hacia la izquierda.',
                    'Se trabaja en tracción al sedente soportando su cabeza.',
                    'Se trabaja equilibrio en sedente en plano antero posterior y sagital.',
                    'Se trabaja flexibilidad EEII, movilidad activa y pasiva de cuello.',
                    'Se trabaja extensores de columna en prono con rollo de espuma.',
                    'Se educa en todo momento a la familia en pautas de estimulación en el hogar.'
                  ].map((phrase, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => appendSnippet(phrase)}
                      className="px-2 py-1 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-slate-700 text-[10px] rounded-md transition-colors cursor-pointer"
                    >
                      + {phrase.slice(0, 32)}...
                    </button>
                  ))}
                </div>
              </div>

              {/* CIERRE ESTRUCTURADO DE SESIÓN -> ALIMENTA PAUTA SEMANAL ADAPTATIVA */}
              <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-black text-emerald-950 text-xs uppercase tracking-wider block">
                      Cierre de Sesión: Objetivos y Desempeño por Área (Pauta Semanal Adaptativa)
                    </span>
                    <span className="text-[11px] text-emerald-800">
                      Lo que marques aquí ajusta automáticamente las próximas actividades para el hogar (máx. 5).
                    </span>
                  </div>
                </div>

                {/* Objetivos trabajados */}
                <div className="space-y-1.5">
                  <label className="font-bold text-slate-700 text-[11px] block">
                    Objetivos trabajados hoy (selecciona o escribe):
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={formCustomGoal}
                      onChange={e => setFormCustomGoal(e.target.value)}
                      placeholder="Ej. Mantener apoyo en un pie 4 seg / Pinza fina con tapas..."
                      className="flex-1 px-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!formCustomGoal.trim()) return;
                        setFormWorkedGoals(prev => Array.from(new Set([...prev, formCustomGoal.trim()])));
                        setFormCustomGoal('');
                      }}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-[11px] cursor-pointer"
                    >
                      + Objetivo
                    </button>
                  </div>
                  {formWorkedGoals.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {formWorkedGoals.map((g, gi) => (
                        <span
                          key={gi}
                          className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-emerald-300 text-emerald-900 rounded-full text-[11px] font-semibold"
                        >
                          <span>{g}</span>
                          <button
                            type="button"
                            onClick={() => setFormWorkedGoals(prev => prev.filter((_, idx) => idx !== gi))}
                            className="text-rose-500 font-bold ml-0.5 cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Selección de áreas (máx 5) + desempeño Mejoró / Se mantuvo / Retrocedió */}
                <div className="space-y-2">
                  <label className="font-bold text-slate-700 text-[11px] block">
                    Áreas trabajadas hoy (toca para activar/desactivar, máx. 5) y desempeño:
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {CLINICAL_WORK_AREAS.map(area => {
                      const active = formAreaOutcomes.some(a => a.area === area);
                      return (
                        <button
                          key={area}
                          type="button"
                          onClick={() => toggleAreaOutcome(area)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border cursor-pointer transition-colors ${
                            active
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {area}
                        </button>
                      );
                    })}
                  </div>

                  {formAreaOutcomes.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {formAreaOutcomes.map(item => (
                        <div
                          key={item.area}
                          className="p-2.5 bg-white border border-emerald-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="flex-1 min-w-0">
                            <span className="font-bold text-slate-800 block truncate text-[11px]">{item.area}</span>
                            <input
                              type="text"
                              value={item.observation || ''}
                              onChange={e => updateAreaObservation(item.area, e.target.value)}
                              placeholder="Observación breve de esta área (opcional)"
                              className="w-full mt-1 px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded-md outline-hidden"
                            />
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {(['Mejoró', 'Se mantuvo', 'Retrocedió'] as SessionPerformanceRating[]).map(rating => (
                              <button
                                key={rating}
                                type="button"
                                onClick={() => updateAreaPerformance(item.area, rating)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition-colors ${
                                  (item.rating || (item as unknown as { performance?: SessionPerformanceRating }).performance) === rating
                                    ? rating === 'Mejoró'
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : rating === 'Retrocedió'
                                      ? 'bg-rose-600 text-white border-rose-600'
                                      : 'bg-amber-400 text-slate-950 border-amber-400'
                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                {rating}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="font-bold text-slate-700 text-[11px] block mb-1">
                    Observaciones de cierre para adaptar la Pauta Semanal:
                  </label>
                  <input
                    type="text"
                    value={formSessionObservations}
                    onChange={e => setFormSessionObservations(e.target.value)}
                    placeholder="Ej. Disfrutó el circuito de almohadones; cansancio leve en prono hacia el final."
                    className="w-full px-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs outline-hidden"
                  />
                </div>
              </div>

              {/* Form buttons */}
              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 font-semibold text-slate-600 hover:text-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const editingId = editingNote?.id;
                    if (persistCurrentModalNote()) {
                      handleOpenWeeklyPracticeModal(editingId);
                    }
                  }}
                  className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl shadow-xs cursor-pointer flex items-center gap-1.5"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Guardar y Abrir Pauta Semanal (WhatsApp)</span>
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl shadow-xs cursor-pointer"
                >
                  {editingNote ? 'Actualizar Nota' : 'Guardar en Plantilla'}
                </button>
              </div>

            </form>
            )}

          </div>
        </div>
      )}

      {/* Weekly Home Practice Modal */}
      {currentPatient && (
        <WeeklyHomePracticeModal
          patient={currentPatient}
          anamnesis={anamnesisData ? anamnesisData[currentPatient.id] : undefined}
          evaluations={evaluationsData ? evaluationsData[currentPatient.id] : undefined}
          progressNotes={progressNotes}
          selectedNoteId={selectedNoteIdForPractice}
          adaptivePlans={adaptiveWeeklyPlans}
          onSaveAdaptivePlan={onSaveAdaptivePlan}
          clinicianName={clinicianName}
          clinicianSpecialty={clinicianSpecialty}
          clinicianInstitution={clinicianInstitution}
          isOpen={showWeeklyPracticeModal}
          onClose={() => {
            setShowWeeklyPracticeModal(false);
            setSelectedNoteIdForPractice(undefined);
          }}
        />
      )}

      {showStoryModal && currentPatient && onSaveRelaxationStory && (
        <RelaxationStoryModal
          scope="individual"
          patient={currentPatient}
          patientNotes={patientNotes}
          savedStories={relaxationStories.filter(s => s.scope === 'individual' && s.patientId === currentPatient.id)}
          onSaveStory={onSaveRelaxationStory}
          onDeleteStory={onDeleteRelaxationStory}
          onClose={() => setShowStoryModal(false)}
        />
      )}

    </div>
  );
};
