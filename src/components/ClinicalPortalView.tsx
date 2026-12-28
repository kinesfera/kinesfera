import React, { useState, useEffect } from 'react';
import { 
  User, 
  Exercise, 
  Report, 
  SessionResult, 
  ProgressNote, 
  PatientAnamnesis, 
  ClinicalEvaluations, 
  ComprehensiveReport,
  PsychomotorWorkshopGroup, 
  PsychomotorParticipant, 
  PsychomotorParticipantEvaluation, 
  PsychomotorWorkshopSession,
  PsychomotorBriefAnamnesis,
  PsychomotorFamilyReport,
  ProgressReportRecord,
  AdaptiveWeeklyPlanRecord,
  RelaxationStoryRecord,
  AutoMonthlyContentPlan,
  SchoolMeetingRecord,
  MeasurableGoalRecord,
  ScheduleEntry,
  SessionProposalRecord
} from '../types';
import { PatientProgressSheet } from './PatientProgressSheet';
import { PatientEvaluationForm } from './PatientEvaluationForm';
import { ComprehensiveReportViewer } from './ComprehensiveReportViewer';
import { ProgressReportView } from './ProgressReportView';
import { MarketingBusinessHub } from './MarketingBusinessHub';
import { NicheTrendsAndIntelligenceHub } from './NicheTrendsAndIntelligenceHub';
import { LibraryManagementView } from './LibraryManagementView';
import { SPMEvaluationSection } from './SPMEvaluationSection';
import { PsychomotorWorkshopsView } from './PsychomotorWorkshopsView';
import { SchoolMeetingsView } from './SchoolMeetingsView';
import { GoalEvolutionView } from './GoalEvolutionView';
import { TodaySessionView } from './TodaySessionView';
import { clinicalStorage } from '../utils/clinicalStorage';
import { formatDateDMY } from '../utils/ageHelper';
import { parseDateSortable } from '../utils/progressReportHelper';
import { evaluateCommitmentDeadlineStatus } from '../utils/schoolMeetingHelper';
import { auth } from '../services/firebase';
import { firebaseClinicalService } from '../services/firebaseClinicalService';
import { 
  FileText, 
  UserPlus, 
  ClipboardList, 
  Stethoscope, 
  Edit3, 
  Check, 
  MapPin, 
  Building2, 
  X,
  UserCheck, 
  TrendingUp,
  RotateCcw,
  Sparkles,
  Trash2,
  AlertTriangle,
  Brain,
  Download,
  Upload,
  Database,
  BookOpen,
  ClipboardCheck,
  Loader2,
  Activity,
  School,
  Target,
  Calendar
} from 'lucide-react';

interface ClinicalPortalViewProps {
  clinician: User;
  patients: User[];
  exercises: Exercise[];
  reports: Report[];
  sessionHistory: SessionResult[];
  progressNotes: ProgressNote[];
  anamnesisData: Record<string, PatientAnamnesis>;
  evaluationsData: Record<string, ClinicalEvaluations>;
  comprehensiveReports: ComprehensiveReport[];
  workshopGroups?: PsychomotorWorkshopGroup[];
  workshopParticipants?: PsychomotorParticipant[];
  workshopEvaluations?: PsychomotorParticipantEvaluation[];
  workshopSessions?: PsychomotorWorkshopSession[];
  workshopAnamnesis?: PsychomotorBriefAnamnesis[];
  workshopFamilyReports?: PsychomotorFamilyReport[];
  progressReports?: ProgressReportRecord[];
  adaptiveWeeklyPlans?: AdaptiveWeeklyPlanRecord[];
  relaxationStories?: RelaxationStoryRecord[];
  autoMonthlyPlans?: AutoMonthlyContentPlan[];
  schoolMeetings?: SchoolMeetingRecord[];
  measurableGoals?: MeasurableGoalRecord[];
  scheduleEntries?: ScheduleEntry[];
  sessionProposals?: SessionProposalRecord[];
  onAssignExercise: (patientId: string, exerciseId: 'squats' | 'kneeTouch' | 'armsUp') => void;
  onCreateReport: (newReport: Report) => void;
  onAddProgressNote: (note: Omit<ProgressNote, 'id'>) => void;
  onUpdateProgressNote: (note: ProgressNote) => void;
  onDeleteProgressNote: (noteId: string) => void;
  onAddNewPatient: (newPatient: User) => void;
  onUpdatePatient?: (updatedPatient: User) => void;
  onSaveAnamnesis: (patientId: string, data: PatientAnamnesis) => void;
  onSaveEvaluations: (patientId: string, data: ClinicalEvaluations) => void;
  onGenerateComprehensiveReport: (report: ComprehensiveReport) => void;
  onSaveProgressReport?: (report: ProgressReportRecord) => void;
  onDeleteProgressReport?: (reportId: string) => void;
  onSaveAdaptiveWeeklyPlan?: (plan: AdaptiveWeeklyPlanRecord) => void;
  onSaveRelaxationStory?: (story: RelaxationStoryRecord) => Promise<void> | void;
  onDeleteRelaxationStory?: (storyId: string) => Promise<void> | void;
  onSaveAutoMonthlyPlan?: (plan: AutoMonthlyContentPlan) => Promise<void> | void;
  onSaveSchoolMeeting?: (meeting: SchoolMeetingRecord) => Promise<void> | void;
  onDeleteSchoolMeeting?: (meetingId: string) => Promise<void> | void;
  onSaveMeasurableGoal?: (goal: MeasurableGoalRecord) => Promise<void> | void;
  onDeleteMeasurableGoal?: (goalId: string) => Promise<void> | void;
  onSaveScheduleEntry?: (entry: ScheduleEntry) => Promise<void> | void;
  onDeleteScheduleEntry?: (entryId: string) => Promise<void> | void;
  onSaveSessionProposal?: (proposal: SessionProposalRecord) => Promise<void> | void;
  onClearAllPatients?: () => void;
}

export const ClinicalPortalView: React.FC<ClinicalPortalViewProps> = ({
  clinician,
  patients,
  exercises,
  reports,
  sessionHistory,
  progressNotes,
  anamnesisData,
  evaluationsData,
  comprehensiveReports,
  workshopGroups = [],
  workshopParticipants = [],
  workshopEvaluations = [],
  workshopSessions = [],
  workshopAnamnesis = [],
  workshopFamilyReports = [],
  progressReports = [],
  adaptiveWeeklyPlans = [],
  relaxationStories = [],
  autoMonthlyPlans = [],
  schoolMeetings = [],
  measurableGoals = [],
  scheduleEntries = [],
  sessionProposals = [],
  onAssignExercise,
  onCreateReport,
  onAddProgressNote,
  onUpdateProgressNote,
  onDeleteProgressNote,
  onAddNewPatient,
  onUpdatePatient,
  onSaveAnamnesis,
  onSaveEvaluations,
  onGenerateComprehensiveReport,
  onSaveProgressReport,
  onDeleteProgressReport,
  onSaveAdaptiveWeeklyPlan,
  onSaveRelaxationStory,
  onDeleteRelaxationStory,
  onSaveAutoMonthlyPlan,
  onSaveSchoolMeeting,
  onDeleteSchoolMeeting,
  onSaveMeasurableGoal,
  onDeleteMeasurableGoal,
  onSaveScheduleEntry,
  onDeleteScheduleEntry,
  onSaveSessionProposal,
  onClearAllPatients
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'add_patient_eval' | 'workshops' | 'comprehensive_report' | 'progress_report' | 'spm_eval' | 'library' | 'progress_sheet' | 'niche_trends' | 'marketing_growth' | 'school_meetings' | 'goal_evolution' | 'today_session'>('add_patient_eval');
  const [preloadedNoteLaunch, setPreloadedNoteLaunch] = useState<{ patientId: string; goals: string[]; nonce: number } | null>(null);
  
  // Clinician customizable profile in localStorage (Starts blank or customized by the clinician)
  const [profName, setProfName] = useState(() => {
    return localStorage.getItem('kinesfera_clinician_name') || '';
  });
  const [profRut, setProfRut] = useState(() => {
    return localStorage.getItem('kinesfera_clinician_rut') || '';
  });
  const [profSpecialty, setProfSpecialty] = useState(() => {
    return localStorage.getItem('kinesfera_clinician_specialty') || 'Kinesiología Pediátrica · Neurorehabilitación';
  });
  const [profInstitution, setProfInstitution] = useState(() => {
    return localStorage.getItem('kinesfera_clinician_institution') || 'Centro Clínico Kinesfera';
  });
  const [profRegistry, setProfRegistry] = useState(() => {
    return localStorage.getItem('kinesfera_clinician_registry') || 'Registro SIS';
  });

  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [tempName, setTempName] = useState(profName);
  const [tempRut, setTempRut] = useState(profRut);
  const [tempSpecialty, setTempSpecialty] = useState(profSpecialty);
  const [tempInstitution, setTempInstitution] = useState(profInstitution);
  const [tempRegistry, setTempRegistry] = useState(profRegistry);

  const [selectedPatientId, setSelectedPatientId] = useState<string>(() => {
    const saved = clinicalStorage.getSelectedPatientId();
    if (saved && patients.some(p => p.id === saved)) {
      return saved;
    }
    return patients[0]?.id || '';
  });

  // Keep selectedPatientId synchronized and never lost
  useEffect(() => {
    if (selectedPatientId) {
      clinicalStorage.saveSelectedPatientId(selectedPatientId);
    } else if (patients.length > 0) {
      const saved = clinicalStorage.getSelectedPatientId();
      if (saved && patients.some(p => p.id === saved)) {
        setSelectedPatientId(saved);
      } else {
        setSelectedPatientId(patients[0].id);
        clinicalStorage.saveSelectedPatientId(patients[0].id);
      }
    }
  }, [selectedPatientId, patients]);

  const handleSelectPatientId = (newId: string) => {
    setSelectedPatientId(newId);
    if (newId) {
      clinicalStorage.saveSelectedPatientId(newId);
    }
  };

  const selectedPatient = patients.find(p => p.id === selectedPatientId) || patients[0];
  const isPatientDueForProgress = (p: User) => {
    const pNotes = progressNotes.filter(n => n.patientId === p.id);
    const latestRep = [...progressReports]
      .filter(r => r.patientId === p.id)
      .sort((a, b) => parseDateSortable(b.createdDate) - parseDateSortable(a.createdDate))[0];
    const cutoff = latestRep?.createdDate ? parseDateSortable(latestRep.createdDate) : 0;
    const periodCount = cutoff > 0 ? pNotes.filter(n => parseDateSortable(n.date) > cutoff).length : pNotes.length;
    return periodCount >= (p.progressReportIntervalSessions || 10);
  };
  const isSelectedPatientDueForProgressReport = selectedPatient
    ? isPatientDueForProgress(selectedPatient)
    : false;
  const dueProgressUsersCount = patients.filter(isPatientDueForProgress).length;
  const schoolAlertCommitmentsCount = schoolMeetings.reduce((acc, meeting) => {
    const alerts = (meeting.commitments || []).filter(c => {
      const st = evaluateCommitmentDeadlineStatus(c).state;
      return st === 'vencido' || st === 'proximo_vencer';
    }).length;
    return acc + alerts;
  }, 0);

  const handleSaveClinicianProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setProfName(tempName);
    setProfRut(tempRut);
    setProfSpecialty(tempSpecialty);
    setProfInstitution(tempInstitution);
    setProfRegistry(tempRegistry);

    localStorage.setItem('kinesfera_clinician_name', tempName);
    localStorage.setItem('kinesfera_clinician_rut', tempRut);
    localStorage.setItem('kinesfera_clinician_specialty', tempSpecialty);
    localStorage.setItem('kinesfera_clinician_institution', tempInstitution);
    localStorage.setItem('kinesfera_clinician_registry', tempRegistry);

    setShowEditProfileModal(false);
  };

  const [showConfirmClearModal, setShowConfirmClearModal] = useState(false);
  const [clearSuccessNotice, setClearSuccessNotice] = useState<string | null>(null);

  // Backup modal and state (Regla Permanente 1)
  const [showBackupModal, setShowBackupModal] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [isImportingBackup, setIsImportingBackup] = useState(false);

  const handleExportBackup = async () => {
    try {
      const uid = auth.currentUser?.uid || clinician?.id || 'offline';
      await firebaseClinicalService.exportFullCloudBackup(uid, {
        patients,
        anamnesis: anamnesisData,
        evaluations: evaluationsData,
        progressNotes,
        reports: comprehensiveReports
      });
      setBackupNotice('✓ Respaldo completo de la nube descargado en formato JSON con éxito.');
      setTimeout(() => setBackupNotice(null), 6000);
    } catch (err: any) {
      setBackupNotice(`✗ Error al exportar respaldo: ${err?.message || 'Error desconocido'}`);
    }
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const uid = auth.currentUser?.uid;
    if (!uid) {
      setBackupNotice('✗ Error: Debes haber iniciado sesión en Firebase para importar y guardar datos en la nube.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      const content = event.target?.result as string;
      if (!content) return;

      setIsImportingBackup(true);
      setBackupNotice('Creando respaldo automático de seguridad de la nube y guardando datos en Firebase Firestore...');

      try {
        const result = await firebaseClinicalService.importBackupToFirestore(uid, content);
        if (result.success) {
          setBackupNotice(`✓ ${result.message}`);
          setClearSuccessNotice(`✓ ${result.message}`);
        } else {
          setBackupNotice(`✗ ${result.message}`);
        }
      } catch (err: any) {
        console.error('Error en importación a Firestore:', err);
        setBackupNotice(`✗ Error de Firebase al importar: ${err?.message || 'No se pudo completar la escritura en Firestore'}`);
      } finally {
        setIsImportingBackup(false);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirmClearAll = () => {
    if (onClearAllPatients) {
      onClearAllPatients();
    }
    setSelectedPatientId('');
    clinicalStorage.saveSelectedPatientId('');
    setShowConfirmClearModal(false);
    setClearSuccessNotice('Todos los datos anteriores han sido eliminados con éxito. Base de datos limpia para comenzar desde 0.');
    setTimeout(() => setClearSuccessNotice(null), 5000);
    setActiveSubTab('add_patient_eval');
  };

  // Find or create on-the-fly comprehensive report for selected patient
  const selectedComprehensiveReport = comprehensiveReports.find(r => r.patientId === selectedPatientId) || (
    selectedPatient ? {
      id: `comprep_${selectedPatient.id}`,
      patientId: selectedPatient.id,
      patientName: `${selectedPatient.firstName} ${selectedPatient.lastName}`,
      patientRut: selectedPatient.rut,
      patientBirthDate: selectedPatient.birthDate || 'No registrada',
      medicalRecordNumber: selectedPatient.medicalRecordNumber || 'NN-01',
      professionalName: profName || 'Klgo. Profesional Tratante',
      professionalSpecialty: profSpecialty,
      professionalRegistry: profRegistry,
      institution: profInstitution,
      dateGenerated: new Date().toISOString().slice(0, 10),
      anamnesis: anamnesisData[selectedPatient.id] || {
        id: `anam_${selectedPatient.id}`,
        patientId: selectedPatient.id,
        evaluatorName: profName || 'Klgo. Profesional Tratante',
        evaluationDate: new Date().toISOString().slice(0, 10),
        caregiverName: selectedPatient.emergencyContact?.name || 'Tutor legal',
        caregiverPhone: selectedPatient.emergencyContact?.phone || '',
        schoolOrCenter: '',
        educationalLevel: '',
        pieSupport: false,
        consultationReason: selectedPatient.diagnosis || 'Evaluación inicial',
        familyExpectations: '',
        gestationalAgeWeeks: '39 semanas',
        birthWeightGrams: '',
        birthType: 'Parto normal',
        apgarScore: '9/10',
        neonatalComplications: 'Sin complicaciones',
        headControlMonths: '',
        independentSittingMonths: '',
        crawlingMonths: '',
        standingMonths: '',
        walkingMonths: '',
        currentMotorStatus: '',
        medicalDiagnoses: selectedPatient.diagnosis || '',
        surgeries: 'Ninguna',
        pharmacology: '',
        assistiveDevices: 'Ninguna',
        allergicConditions: 'Sin alergias'
      },
      evaluations: evaluationsData[selectedPatient.id] || {
        id: `eval_${selectedPatient.id}`,
        patientId: selectedPatient.id,
        evaluationDate: new Date().toISOString().slice(0, 10),
        evaluatorName: profName || 'Klgo. Profesional Tratante',
        gmfcsLevel: 'Nivel I',
        macsLevel: 'Nivel I',
        eedpOrTepsiScore: 'En evaluación',
        ashworthScore: '0',
        tonePattern: 'Normotonía',
        deepTendonReflexes: 'Normales ++/++++',
        hipFlexionExt: '120° / 0°',
        kneeFlexionExt: '130° / 0°',
        ankleDorsiflexion: '15° bilateral',
        shoulderMobility: '> 165° bilateral',
        headAndTrunkControl: 'Conservado',
        rightingReactions: 'Presentes',
        protectiveResponses: 'Conservadas',
        balanceSittingAndStanding: 'Funcional',
        transferAbility: 'Autónomo',
        gaitObservation: anamnesisData[selectedPatient.id]?.currentMotorStatus || '',
        sensoryProfile: 'Evaluado mediante SPM-2',
        functionalDiagnosisCIF: 'Evaluación funcional kinésica completada.',
        therapeuticGoalsShortTerm: '',
        therapeuticGoalsLongTerm: '',
        treatmentPlan: 'Kinesioterapia motora personalizada.',
        homeAndSchoolRecommendations: 'Pauta de estimulación en el hogar.'
      },
      clinicalSummary: `Evaluación neurokinesiológica integral de ${selectedPatient.firstName} ${selectedPatient.lastName}.`,
      planAndFollowUp: 'Continuar plan kinésico personalizado.'
    } : null
  );

  const handleReportGenerated = (report: ComprehensiveReport) => {
    onGenerateComprehensiveReport(report);
    setSelectedPatientId(report.patientId);
    setActiveSubTab('comprehensive_report');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      
      {/* Clinician Profile Strip (Customizable & Starts Blank for the Clinician) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="flex items-center gap-4 sm:gap-5">
          <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold text-xl shadow-xs shrink-0">
            <Stethoscope className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-blue-600">
              <span>{profSpecialty}</span>
              <span className="text-slate-300">·</span>
              <span className="text-slate-500 font-mono text-[11px]">{profRegistry}</span>
            </div>
            
            <div className="flex items-center gap-2.5 mt-0.5">
              <h1 className="text-lg sm:text-xl font-black text-slate-900">
                {profName ? profName : 'Perfil Profesional Clínico (Sin Configurar)'}
              </h1>
              
              <button
                onClick={() => {
                  setTempName(profName);
                  setTempRut(profRut);
                  setTempSpecialty(profSpecialty);
                  setTempInstitution(profInstitution);
                  setTempRegistry(profRegistry);
                  setShowEditProfileModal(true);
                }}
                className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                title="Editar mis datos profesionales (Nombre, RUT, Especialidad, Institución)"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1">
              <span>RUT: <strong className="font-mono text-slate-700">{profRut || 'Sin RUT registrado'}</strong></span>
              <span>·</span>
              <span>{profInstitution}</span>
            </div>
          </div>
        </div>

        {/* Action Shortcuts */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full md:w-auto justify-end">
          <button
            onClick={() => setShowConfirmClearModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            title="Eliminar todos los datos de usuarios anteriores para comenzar desde 0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
            <span>Comenzar desde 0</span>
          </button>

          <button
            onClick={() => setShowBackupModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            title="Exportar o importar respaldo completo de datos en JSON (Regla Permanente 1)"
          >
            <Database className="w-3.5 h-3.5 text-indigo-600" />
            <span>Respaldos (JSON)</span>
          </button>

          <button
            onClick={() => {
              setTempName(profName);
              setTempRut(profRut);
              setShowEditProfileModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Editar Mi Perfil</span>
          </button>

          <button
            onClick={() => setActiveSubTab('marketing_growth')}
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'marketing_growth'
                ? 'bg-amber-400 text-slate-950 shadow-xs'
                : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Marketing & Crecimiento</span>
          </button>

          <button
            onClick={() => setActiveSubTab('add_patient_eval')}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'add_patient_eval'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-blue-50 text-blue-700 hover:bg-blue-100'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>+ Ingresar Usuario / Anamnesis</span>
          </button>
        </div>
      </div>

      {/* Clean Database / Starting from 0 Banner */}
      {patients.length === 0 && (
        <div className="p-4 bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-slate-900 text-sm">
                Base de datos limpia: 0 usuarios anteriores
              </h4>
              <p className="text-xs text-slate-600">
                Todo listo para comenzar desde 0. Registra a tu primer usuario para iniciar su Ficha Clínica, Anamnesis y Evaluación Neuropsicomotriz.
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveSubTab('add_patient_eval')}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shrink-0 shadow-xs cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>+ Ingresar Primer Usuario</span>
          </button>
        </div>
      )}

      {/* Success Notification Alert */}
      {clearSuccessNotice && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-bold flex items-center justify-between animate-in fade-in">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-600" />
            <span>{clearSuccessNotice}</span>
          </span>
          <button onClick={() => setClearSuccessNotice(null)} className="text-emerald-700 hover:text-emerald-950 font-bold cursor-pointer">✕</button>
        </div>
      )}

      {/* Clinical Primary Sub-Navigation Tabs */}
      <div className="border-b border-slate-200 pb-2">
        <div className="flex flex-wrap items-center gap-2">
          
          {/* TAB 1: Ingreso de Usuario & Evaluación (Anamnesis y Pruebas Clínicas) */}
          <button
            onClick={() => setActiveSubTab('add_patient_eval')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'add_patient_eval'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <UserPlus className="w-4 h-4 text-blue-200" />
            <span>1. Usuarios & Evaluación</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-white/20 text-white">
              {patients.length}
            </span>
          </button>

          {/* TAB 2: Talleres de Psicomotricidad (NUEVO MÓDULO SOLICITADO) */}
          <button
            onClick={() => setActiveSubTab('workshops')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'workshops'
                ? 'bg-emerald-700 text-white shadow-xs ring-2 ring-emerald-400/50'
                : 'text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
            }`}
          >
            <Activity className="w-4 h-4 text-emerald-300" />
            <span>2. Talleres de Psicomotricidad</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-200 text-emerald-950 font-mono">
              {workshopGroups.length} Grupos
            </span>
          </button>

          {/* TAB 3: Informe Clínico Consolidado (Descarga en PDF y Word) */}
          <button
            onClick={() => setActiveSubTab('comprehensive_report')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'comprehensive_report'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-4 h-4 text-blue-200" />
            <span>3. Informe Consolidado</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-white/20 text-white">
              {comprehensiveReports.length}
            </span>
          </button>

          {/* TAB 4: Informe de Progreso Periódico */}
          <button
            onClick={() => setActiveSubTab('progress_report')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'progress_report'
                ? 'bg-emerald-700 text-white shadow-xs ring-2 ring-emerald-400/50'
                : 'text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200'
            }`}
          >
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <span>4. Informe de Progreso</span>
            {(isSelectedPatientDueForProgressReport || dueProgressUsersCount > 0) ? (
              <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-amber-300 text-amber-950 font-mono">
                Corresponde ({dueProgressUsersCount || 1})
              </span>
            ) : (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-emerald-200 text-emerald-950">
                {progressReports.length}
              </span>
            )}
          </button>

          {/* TAB 5: Evaluaciones SPM por Edad */}
          <button
            onClick={() => setActiveSubTab('spm_eval')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'spm_eval'
                ? 'bg-purple-700 text-white shadow-xs'
                : 'text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200'
            }`}
          >
            <ClipboardCheck className="w-4 h-4 text-purple-300" />
            <span>5. Evaluaciones SPM</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-purple-200/80 text-purple-900 font-mono">
              Por Edad
            </span>
          </button>

          {/* TAB 6: Biblioteca de Documentos y Listas de Habilidades */}
          <button
            onClick={() => setActiveSubTab('library')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'library'
                ? 'bg-indigo-700 text-white shadow-xs'
                : 'text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200'
            }`}
          >
            <BookOpen className="w-4 h-4 text-indigo-300" />
            <span>6. Biblioteca</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-200/80 text-indigo-900 font-mono">
              Archivos & Listas
            </span>
          </button>

          {/* TAB 7: Plantilla de Progreso (Seguimiento Diario) */}
          <button
            onClick={() => setActiveSubTab('progress_sheet')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'progress_sheet'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <ClipboardList className="w-4 h-4 text-emerald-300" />
            <span>7. Progreso Diario</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-white/20 text-white">
              {progressNotes.length}
            </span>
          </button>

          {/* TAB 8: Tendencias e Inteligencia del Nicho (Nutrición de Datos) */}
          <button
            onClick={() => setActiveSubTab('niche_trends')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'niche_trends'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <Brain className="w-4 h-4 text-teal-300" />
            <span>8. Inteligencia & Nicho</span>
          </button>

          {/* TAB 9: Marketing, Ventas & Crecimiento del Negocio */}
          <button
            onClick={() => setActiveSubTab('marketing_growth')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'marketing_growth'
                ? 'bg-gradient-to-r from-blue-700 to-indigo-700 text-white shadow-xs ring-2 ring-blue-400/50'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <TrendingUp className="w-4 h-4 text-amber-300" />
            <span>9. Marketing & Ventas</span>
          </button>

          {/* TAB 10: Reuniones con la Escuela (Acta, Compromisos e Informes) */}
          <button
            onClick={() => setActiveSubTab('school_meetings')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'school_meetings'
                ? 'bg-teal-700 text-white shadow-xs ring-2 ring-teal-400/50'
                : 'text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200'
            }`}
          >
            <School className="w-4 h-4 text-teal-400" />
            <span>10. Reuniones con la Escuela</span>
            {schoolAlertCommitmentsCount > 0 ? (
              <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-rose-500 text-white font-mono">
                {schoolAlertCommitmentsCount} alerta(s)
              </span>
            ) : (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-teal-200/80 text-teal-950">
                {schoolMeetings.length}
              </span>
            )}
          </button>

          {/* TAB 11: Evolución de objetivos (incluye vínculo HINE) */}
          <button
            onClick={() => setActiveSubTab('goal_evolution')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'goal_evolution'
                ? 'bg-indigo-700 text-white shadow-xs ring-2 ring-indigo-400/50'
                : 'text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200'
            }`}
          >
            <Target className="w-4 h-4 text-indigo-400" />
            <span>11. Evolución de objetivos</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-indigo-200/80 text-indigo-950">
              {measurableGoals.length}
            </span>
          </button>

          {/* TAB 12: Sesión de hoy (Agenda mínima + Propuestas por reglas) */}
          <button
            onClick={() => setActiveSubTab('today_session')}
            className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold rounded-xl transition-all cursor-pointer ${
              activeSubTab === 'today_session'
                ? 'bg-cyan-700 text-white shadow-xs ring-2 ring-cyan-400/50'
                : 'text-cyan-800 bg-cyan-50 hover:bg-cyan-100 border border-cyan-200'
            }`}
          >
            <Calendar className="w-4 h-4 text-cyan-500" />
            <span>12. Sesión de hoy</span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-cyan-200/80 text-cyan-950">
              {scheduleEntries.length}
            </span>
          </button>

        </div>
      </div>

      {/* ========================================================================= */}
      {/* VISTA 1: Ingreso de Usuarios, Anamnesis y Pruebas Clínicas                 */}
      {/* ========================================================================= */}
      {activeSubTab === 'add_patient_eval' && (
        <PatientEvaluationForm
          patients={patients}
          selectedPatientId={selectedPatientId}
          onSelectPatient={setSelectedPatientId}
          anamnesisData={anamnesisData}
          evaluationsData={evaluationsData}
          progressNotes={progressNotes}
          relaxationStories={relaxationStories}
          onSaveRelaxationStory={onSaveRelaxationStory}
          onDeleteRelaxationStory={onDeleteRelaxationStory}
          onSaveAnamnesis={onSaveAnamnesis}
          onSaveEvaluations={onSaveEvaluations}
          onAddNewPatient={onAddNewPatient}
          onUpdatePatient={onUpdatePatient}
          onGenerateReport={handleReportGenerated}
          onOpenProgressReport={() => setActiveSubTab('progress_report')}
          clinicianName={profName || 'Klgo. Profesional Tratante'}
          clinicianSpecialty={profSpecialty}
          clinicianInstitution={profInstitution}
          clinicianRegistry={profRegistry}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 2: Talleres de Psicomotricidad (Módulo Grupal Clínico)              */}
      {/* ========================================================================= */}
      {activeSubTab === 'workshops' && (
        <PsychomotorWorkshopsView
          currentUserId={auth.currentUser?.uid || clinician.id}
          clinicianName={profName || 'Klgo. Aldo Olivares Araya'}
          clinicianSpecialty={profSpecialty}
          clinicianRegistry={profRegistry}
          existingPatients={patients}
          groups={workshopGroups}
          participants={workshopParticipants}
          evaluations={workshopEvaluations}
          sessions={workshopSessions}
          briefAnamnesisList={workshopAnamnesis}
          familyReports={workshopFamilyReports}
          relaxationStories={relaxationStories}
          onSaveRelaxationStory={onSaveRelaxationStory}
          onDeleteRelaxationStory={onDeleteRelaxationStory}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 2: Informe Clínico Consolidado (Descarga en Word .doc y PDF)        */}
      {/* ========================================================================= */}
      {activeSubTab === 'comprehensive_report' && (
        <div className="space-y-6">
          
          {/* User Selector Bar for Report */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-bold text-slate-700">Ver Informe del Usuario:</label>
              <select
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                className="text-xs font-bold text-slate-800 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                {patients.length === 0 ? (
                  <option value="">(Sin usuarios registrados)</option>
                ) : (
                  patients.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.firstName} {p.lastName} — RUT: {p.rut} {p.birthDate ? `(Nac: ${formatDateDMY(p.birthDate)})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="text-xs text-slate-500">
              Documento clínico oficial descargable en Word (.doc) y PDF con logotipo institucional.
            </div>
          </div>

          {selectedComprehensiveReport ? (
            <ComprehensiveReportViewer
              report={{
                ...selectedComprehensiveReport,
                professionalName: profName || selectedComprehensiveReport.professionalName,
                professionalSpecialty: profSpecialty || selectedComprehensiveReport.professionalSpecialty,
                professionalRegistry: profRegistry || selectedComprehensiveReport.professionalRegistry,
                institution: profInstitution || selectedComprehensiveReport.institution
              }}
              progressNotes={progressNotes.filter(n => n.patientId === selectedComprehensiveReport.patientId)}
              onSaveReport={(updatedReport) => onGenerateComprehensiveReport(updatedReport)}
              onEditReport={() => setActiveSubTab('add_patient_eval')}
              onSelectAnotherPatient={() => setActiveSubTab('add_patient_eval')}
              onGoToLibrary={() => setActiveSubTab('library')}
              onGoToSPM={() => setActiveSubTab('spm_eval')}
            />
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 space-y-3">
              <FileText className="w-12 h-12 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold">
                {patients.length === 0 
                  ? 'Base de datos limpia: aún no has registrado ningún usuario.' 
                  : 'No se ha generado un informe para este usuario.'}
              </p>
              <button
                onClick={() => setActiveSubTab('add_patient_eval')}
                className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold shadow-xs hover:bg-blue-500 cursor-pointer"
              >
                {patients.length === 0 ? '+ Registrar Primer Usuario' : 'Ir a Evaluación para Generar Informe'}
              </button>
            </div>
          )}

        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA 4: Informe de Progreso Periódico (Antes vs Ahora + WhatsApp)        */}
      {/* ========================================================================= */}
      {activeSubTab === 'progress_report' && (
        <ProgressReportView
          patients={patients}
          selectedPatientId={selectedPatientId}
          onSelectPatient={setSelectedPatientId}
          anamnesisData={anamnesisData}
          evaluationsData={evaluationsData}
          progressNotes={progressNotes}
          comprehensiveReports={comprehensiveReports}
          progressReports={progressReports}
          measurableGoals={measurableGoals}
          onSaveProgressReport={(rep) => onSaveProgressReport?.(rep)}
          onDeleteProgressReport={(id) => onDeleteProgressReport?.(id)}
          onUpdatePatient={onUpdatePatient}
          clinicianName={profName || 'Klgo. Profesional Tratante'}
          clinicianSpecialty={profSpecialty}
          clinicianRegistry={profRegistry}
          institution={profInstitution}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA: Evaluaciones SPM por Rango de Edad (SPM-2 Estandarizado)          */}
      {/* ========================================================================= */}
      {activeSubTab === 'spm_eval' && (
        <div className="space-y-6">
          {/* User Selector Bar for SPM */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-bold text-slate-700">Seleccionar Usuario:</label>
              <select
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                className="text-xs font-bold text-slate-800 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 focus:ring-2 focus:ring-purple-500 cursor-pointer"
              >
                {patients.length === 0 ? (
                  <option value="">(Sin usuarios registrados)</option>
                ) : (
                  patients.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.firstName} {p.lastName} — RUT: {p.rut} {p.birthDate ? `(Nac: ${formatDateDMY(p.birthDate)})` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="flex items-center gap-2 text-xs text-purple-700 font-bold bg-purple-50 px-3 py-1.5 rounded-xl border border-purple-200">
              <ClipboardCheck className="w-4 h-4 text-purple-600" />
              <span>Formulario seleccionado automáticamente por edad cronológica</span>
            </div>
          </div>

          {selectedPatient ? (
            <SPMEvaluationSection
              patient={selectedPatient}
              onGoToReport={() => setActiveSubTab('comprehensive_report')}
            />
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 space-y-3">
              <ClipboardCheck className="w-12 h-12 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold">
                {patients.length === 0 
                  ? 'Base de datos limpia: aún no has registrado ningún usuario.' 
                  : 'Selecciona un usuario para ver su evaluación SPM.'}
              </p>
              <button
                onClick={() => setActiveSubTab('add_patient_eval')}
                className="px-4 py-2 bg-purple-700 text-white rounded-xl text-xs font-bold shadow-xs hover:bg-purple-600 cursor-pointer"
              >
                + Registrar Usuario
              </button>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* VISTA: Biblioteca (Documentos, Listas de Comunicación y Formularios)      */}
      {/* ========================================================================= */}
      {activeSubTab === 'library' && (
        <LibraryManagementView
          patients={patients}
          selectedPatientId={selectedPatientId}
          onSelectPatient={setSelectedPatientId}
          onNavigateToSPM={() => setActiveSubTab('spm_eval')}
          onNavigateToReport={() => setActiveSubTab('comprehensive_report')}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 3: Plantilla de Progreso (Seguimiento Diario en Planilla)            */}
      {/* ========================================================================= */}
      {activeSubTab === 'progress_sheet' && (
        <PatientProgressSheet
          patients={patients}
          selectedPatientId={selectedPatientId}
          onSelectPatient={setSelectedPatientId}
          progressNotes={progressNotes}
          onAddProgressNote={(note) => onAddProgressNote({
            ...note,
            professionalName: profName || 'Klgo. Profesional Tratante'
          })}
          onUpdateProgressNote={onUpdateProgressNote}
          onDeleteProgressNote={onDeleteProgressNote}
          onAddNewPatient={() => setActiveSubTab('add_patient_eval')}
          anamnesisData={anamnesisData}
          evaluationsData={evaluationsData}
          comprehensiveReports={comprehensiveReports}
          uid={auth.currentUser?.uid || clinician.id}
          onAcceptInstructionGoal={(patientId, goalText) => {
            const existingEval = evaluationsData[patientId];
            if (!existingEval) return;
            const prevGoals = existingEval.interventionGoals || [];
            if (prevGoals.some(g => g.toLowerCase().includes('siga instrucciones'))) return;
            onSaveEvaluations(patientId, {
              ...existingEval,
              interventionGoals: [...prevGoals, goalText],
              therapeuticGoalsShortTerm: existingEval.therapeuticGoalsShortTerm?.trim()
                ? `${existingEval.therapeuticGoalsShortTerm.trim()}\n• ${goalText}`
                : `• ${goalText}`
            });
          }}
          adaptiveWeeklyPlans={adaptiveWeeklyPlans}
          relaxationStories={relaxationStories}
          onSaveRelaxationStory={onSaveRelaxationStory}
          onDeleteRelaxationStory={onDeleteRelaxationStory}
          onSaveAdaptivePlan={onSaveAdaptiveWeeklyPlan}
          onOpenProgressReport={() => setActiveSubTab('progress_report')}
          preloadedLaunch={preloadedNoteLaunch}
          onPreloadedLaunchConsumed={() => setPreloadedNoteLaunch(null)}
          clinicianName={profName}
          clinicianSpecialty={profSpecialty}
          clinicianInstitution={profInstitution}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 8: Inteligencia Clínica, Nutrición de Datos & Tendencias del Nicho   */}
      {/* ========================================================================= */}
      {activeSubTab === 'niche_trends' && (
        <NicheTrendsAndIntelligenceHub
          patients={patients}
          anamnesisData={anamnesisData}
          evaluationsData={evaluationsData}
          progressNotes={progressNotes}
          comprehensiveReports={comprehensiveReports}
          progressReports={progressReports}
          adaptiveWeeklyPlans={adaptiveWeeklyPlans}
          workshopGroups={workshopGroups}
          workshopParticipants={workshopParticipants}
          workshopSessions={workshopSessions}
          sessionHistory={sessionHistory}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 9: Marketing, Derivadores, CRM y Crecimiento del Negocio (Kinesfera) */}
      {/* ========================================================================= */}
      {activeSubTab === 'marketing_growth' && (
        <MarketingBusinessHub
          patients={patients}
          anamnesisData={anamnesisData}
          evaluationsData={evaluationsData}
          progressNotes={progressNotes}
          progressReports={progressReports}
          adaptiveWeeklyPlans={adaptiveWeeklyPlans}
          workshopGroups={workshopGroups}
          workshopParticipants={workshopParticipants}
          workshopSessions={workshopSessions}
          autoMonthlyPlans={autoMonthlyPlans}
          onSaveAutoMonthlyPlan={onSaveAutoMonthlyPlan}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 10: Reuniones con la Escuela (Acta, Compromisos e Informes Privados)*/}
      {/* ========================================================================= */}
      {activeSubTab === 'school_meetings' && (
        <SchoolMeetingsView
          patients={patients}
          selectedPatientId={selectedPatientId}
          onSelectPatient={setSelectedPatientId}
          anamnesisData={anamnesisData}
          evaluationsData={evaluationsData}
          progressNotes={progressNotes}
          comprehensiveReports={comprehensiveReports}
          schoolMeetings={schoolMeetings}
          onSaveSchoolMeeting={(m) => onSaveSchoolMeeting?.(m)}
          onDeleteSchoolMeeting={(id) => onDeleteSchoolMeeting?.(id)}
          clinicianName={profName || 'Klgo. Profesional Tratante'}
          clinicianSpecialty={profSpecialty}
          institution={profInstitution}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 11: Evolución de objetivos (incluye bebés con HINE)                 */}
      {/* ========================================================================= */}
      {activeSubTab === 'goal_evolution' && (
        <GoalEvolutionView
          uid={auth.currentUser?.uid || clinician.id}
          patients={patients}
          selectedPatientId={selectedPatientId}
          onSelectPatient={setSelectedPatientId}
          evaluationsData={evaluationsData}
          comprehensiveReports={comprehensiveReports}
          progressNotes={progressNotes}
          measurableGoals={measurableGoals}
          onSaveGoal={(g) => onSaveMeasurableGoal?.(g)}
          onDeleteGoal={(id) => onDeleteMeasurableGoal?.(id)}
        />
      )}

      {/* ========================================================================= */}
      {/* VISTA 12: Sesión de hoy (Agenda mínima + Propuestas por reglas)           */}
      {/* ========================================================================= */}
      {activeSubTab === 'today_session' && (
        <TodaySessionView
          uid={auth.currentUser?.uid || clinician.id}
          patients={patients}
          evaluationsData={evaluationsData}
          comprehensiveReports={comprehensiveReports}
          progressNotes={progressNotes}
          measurableGoals={measurableGoals}
          workshopGroups={workshopGroups}
          workshopParticipants={workshopParticipants}
          workshopEvaluations={workshopEvaluations}
          workshopSessions={workshopSessions}
          relaxationStories={relaxationStories}
          scheduleEntries={scheduleEntries}
          sessionProposals={sessionProposals}
          onSaveScheduleEntry={(e) => onSaveScheduleEntry?.(e)}
          onDeleteScheduleEntry={(id) => onDeleteScheduleEntry?.(id)}
          onSaveSessionProposal={(p) => onSaveSessionProposal?.(p)}
          onStartIndividualGuidedNote={(patientId, goals) => {
            setSelectedPatientId(patientId);
            setPreloadedNoteLaunch({ patientId, goals, nonce: Date.now() });
            setActiveSubTab('progress_sheet');
          }}
          onOpenWorkshopTab={() => setActiveSubTab('workshops')}
        />
      )}

      {/* Edit Clinician Profile Modal */}
      {showEditProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5 animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Configurar Perfil Profesional</h3>
                  <p className="text-xs text-slate-500">Tus datos aparecerán en los informes clínicos y firmas</p>
                </div>
              </div>
              <button 
                onClick={() => setShowEditProfileModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveClinicianProfile} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nombre Completo y Título</label>
                <input
                  type="text"
                  required
                  placeholder="Tu Nombre Completo y Título Profesional"
                  value={tempName}
                  onChange={e => setTempName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-hidden text-xs"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">R.U.T. Profesional</label>
                <input
                  type="text"
                  placeholder="RUT Profesional"
                  value={tempRut}
                  onChange={e => setTempRut(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-hidden text-xs"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Especialidad</label>
                <input
                  type="text"
                  placeholder="Kinesiología Pediátrica · Neurorehabilitación"
                  value={tempSpecialty}
                  onChange={e => setTempSpecialty(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-hidden text-xs"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Institución / Centro Clínico</label>
                <input
                  type="text"
                  placeholder="Centro Clínico Kinesfera"
                  value={tempInstitution}
                  onChange={e => setTempInstitution(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-hidden text-xs"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Registro de Prestadores de Salud / SIS</label>
                <input
                  type="text"
                  placeholder="Registro SIS N° xxxxxx"
                  value={tempRegistry}
                  onChange={e => setTempRegistry(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 outline-hidden text-xs"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditProfileModal(false)}
                  className="px-4 py-2 font-semibold text-slate-600 hover:text-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-5 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Guardar Mi Perfil</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal to Clear All Patients to start from 0 */}
      {showConfirmClearModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="w-11 h-11 rounded-xl bg-rose-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6 text-rose-600" />
              </div>
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  ¿Comenzar desde 0 y eliminar usuarios?
                </h3>
                <p className="text-xs text-slate-500">
                  Esta acción reiniciará la base de datos eliminando todos los usuarios anteriores.
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              Se eliminarán las fichas de usuarios, notas de progreso y evaluaciones anteriores para que puedas ingresar tus usuarios y casos clínicos desde cero de forma completamente limpia.
            </p>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmClearModal(false)}
                className="px-4 py-2 border border-slate-300 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmClearAll}
                className="flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs shadow-xs cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sí, Comenzar desde 0</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* JSON Backup & Restore Modal (Regla Permanente 1) */}
      {showBackupModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-slate-200 space-y-5 animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Respaldo de Datos Clínicos (JSON)</h3>
                  <p className="text-xs text-slate-500">Exporta e importa fichas, evaluaciones, notas y pagos</p>
                </div>
              </div>
              <button 
                onClick={() => setShowBackupModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {backupNotice && (
              <div className={`p-3 rounded-xl text-xs font-semibold ${
                backupNotice.startsWith('✓') 
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' 
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}>
                {backupNotice}
              </div>
            )}

            <div className="space-y-4 text-xs">
              {/* Option 1: Export JSON */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <strong className="text-slate-800 font-bold flex items-center gap-2">
                    <Download className="w-4 h-4 text-indigo-600" />
                    <span>1. Exportar Respaldo Completo (.json)</span>
                  </strong>
                  <span className="text-[10px] font-semibold text-slate-500 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                    {patients.length} {patients.length === 1 ? 'usuario' : 'usuarios'}
                  </span>
                </div>
                <p className="text-slate-500 leading-relaxed text-[11px]">
                  Descarga un archivo JSON cifrado local con todos los usuarios, anamnesis, evaluaciones neuromotoras (HINE, Da Fonseca, Arnaiz, SPM-2), notas de evolución y estados de pago.
                </p>
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar Archivo JSON de Respaldo</span>
                </button>
              </div>

              {/* Option 2: Import JSON */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2.5">
                <strong className="text-slate-800 font-bold flex items-center gap-2">
                  <Upload className="w-4 h-4 text-emerald-600" />
                  <span>2. Restaurar Respaldo en la Nube (.json)</span>
                </strong>
                <p className="text-slate-500 leading-relaxed text-[11px]">
                  Antes de importar, el sistema realiza un respaldo automático de tus datos actuales en la nube. Luego fusiona y guarda los registros directamente en Firebase Firestore con confirmación en tiempo real.
                </p>
                <label className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 border font-bold rounded-xl transition-colors ${
                  isImportingBackup
                    ? 'bg-slate-100 border-slate-300 text-slate-400 cursor-wait'
                    : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700 cursor-pointer'
                }`}>
                  {isImportingBackup ? (
                    <>
                      <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                      <span>Guardando y confirmando en Firebase Firestore...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 text-slate-600" />
                      <span>Seleccionar Archivo JSON para Restaurar en la Nube</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleImportBackup}
                    disabled={isImportingBackup}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setShowBackupModal(false)}
                disabled={isImportingBackup}
                className="px-4 py-2 border border-slate-300 text-slate-700 font-bold rounded-xl text-xs hover:bg-slate-50 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
