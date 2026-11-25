import React, { useState, useEffect } from 'react';
import {
  MilestonePaceOption,
  PsychomotorBriefAnamnesis,
  PsychomotorParticipant,
  PsychomotorWorkshopGroup,
  User,
  WorkshopCommunicationMode,
  WorkshopInstructionFollowOption,
  WorkshopPregnancyOption,
  WorkshopSocialPlayOption,
  WorkshopTriState,
  WorkshopYesNoOption
} from '../types';
import {
  INSTRUCTION_FOLLOWING_AUTOMATIC_GOAL,
  psychomotorWorkshopService
} from '../services/psychomotorWorkshopService';
import { calculatePatientAge } from '../utils/ageHelper';
import { sanitizeWorkshopText, shouldAddInstructionGoalFromAnamnesis } from '../utils/psychomotorReportHelper';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
  UserCheck
} from 'lucide-react';

interface WorkshopBriefAnamnesisFormProps {
  currentUserId: string;
  participant: PsychomotorParticipant;
  group: PsychomotorWorkshopGroup;
  linkedPatient?: User;
  existingAnamnesis?: PsychomotorBriefAnamnesis | null;
  clinicianName: string;
  onSaved: (saved: PsychomotorBriefAnamnesis, advanceToScale?: boolean) => void;
  onCancel?: () => void;
}

const TRI_OPTIONS: { value: WorkshopTriState; label: string }[] = [
  { value: 'si', label: 'Sí' },
  { value: 'a_veces', label: 'A veces' },
  { value: 'no', label: 'No' },
  { value: 'no_sabe', label: 'No sabe' }
];

const INSTRUCTION_OPTIONS: { value: WorkshopInstructionFollowOption; label: string }[] = [
  { value: 'si', label: 'Sí' },
  { value: 'a_veces', label: 'A veces' },
  { value: 'no', label: 'No' }
];

const MILESTONE_OPTIONS: { value: MilestonePaceOption; label: string }[] = [
  { value: 'dentro_esperado', label: 'Dentro de lo esperado' },
  { value: 'mas_tarde', label: 'Más tarde' },
  { value: 'no_sabe', label: 'No sabe' }
];

const PREGNANCY_OPTIONS: { value: WorkshopPregnancyOption; label: string }[] = [
  { value: 'termino', label: 'Término' },
  { value: 'prematuro', label: 'Prematuro' },
  { value: 'no_sabe', label: 'No sabe' }
];

const SOCIAL_PLAY_OPTIONS: { value: WorkshopSocialPlayOption; label: string }[] = [
  { value: 'solo', label: 'Solo' },
  { value: 'con_otros_ninos', label: 'Con otros niños' },
  { value: 'con_adultos', label: 'Con adultos' },
  { value: 'mixto', label: 'Mixto / Cambiante' }
];

const COMM_MODE_OPTIONS: { value: WorkshopCommunicationMode; label: string }[] = [
  { value: 'gestos', label: 'Gestos' },
  { value: 'palabras', label: 'Palabras sueltas' },
  { value: 'frases', label: 'Frases' },
  { value: 'mixto', label: 'Mixto' }
];

export const WorkshopBriefAnamnesisForm: React.FC<WorkshopBriefAnamnesisFormProps> = ({
  currentUserId,
  participant,
  group,
  linkedPatient,
  existingAnamnesis,
  clinicianName,
  onSaved,
  onCancel
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  const [evaluationDate, setEvaluationDate] = useState(
    existingAnamnesis?.evaluationDate || todayIso
  );
  const [filledBy, setFilledBy] = useState<'Apoderado' | 'Profesional'>(
    existingAnamnesis?.filledBy || 'Apoderado'
  );

  // a) Datos del niño y la familia
  const [childFullName, setChildFullName] = useState(
    existingAnamnesis?.childFullName || `${participant.firstName} ${participant.lastName}`.trim()
  );
  const [birthDate, setBirthDate] = useState(
    existingAnamnesis?.birthDate || participant.birthDate || linkedPatient?.birthDate || ''
  );
  const [caregiverName, setCaregiverName] = useState(
    existingAnamnesis?.caregiverName || participant.caregiverName || linkedPatient?.emergencyContact?.name || ''
  );
  const [caregiverPhone, setCaregiverPhone] = useState(
    existingAnamnesis?.caregiverPhone || participant.caregiverPhone || linkedPatient?.emergencyContact?.phone || ''
  );
  const [caregiverEmail, setCaregiverEmail] = useState(
    existingAnamnesis?.caregiverEmail || participant.caregiverEmail || linkedPatient?.email || ''
  );
  const [caregiverAddress, setCaregiverAddress] = useState(
    existingAnamnesis?.caregiverAddress || participant.caregiverAddress || ''
  );
  const [livesWith, setLivesWith] = useState(existingAnamnesis?.livesWith || '');
  const [attendsSchool, setAttendsSchool] = useState<WorkshopYesNoOption>(
    existingAnamnesis?.attendsSchoolOrKindergarten || 'si'
  );
  const [schoolOrGrade, setSchoolOrGrade] = useState(existingAnamnesis?.schoolOrGrade || '');

  // b) Desarrollo y salud
  const [pregnancyAndBirth, setPregnancyAndBirth] = useState<WorkshopPregnancyOption>(
    existingAnamnesis?.pregnancyAndBirth || 'termino'
  );
  const [gestationalWeeks, setGestationalWeeks] = useState(existingAnamnesis?.gestationalWeeks || '');
  const [milestoneSitting, setMilestoneSitting] = useState<MilestonePaceOption>(
    existingAnamnesis?.milestones?.sitting || 'dentro_esperado'
  );
  const [milestoneCrawling, setMilestoneCrawling] = useState<MilestonePaceOption>(
    existingAnamnesis?.milestones?.crawling || 'dentro_esperado'
  );
  const [milestoneWalking, setMilestoneWalking] = useState<MilestonePaceOption>(
    existingAnamnesis?.milestones?.walking || 'dentro_esperado'
  );
  const [milestoneWords, setMilestoneWords] = useState<MilestonePaceOption>(
    existingAnamnesis?.milestones?.firstWords || 'dentro_esperado'
  );
  const [diagnoses, setDiagnoses] = useState(
    existingAnamnesis?.diagnoses || linkedPatient?.diagnosis || ''
  );
  const [allergies, setAllergies] = useState(existingAnamnesis?.allergies || '');
  const [medications, setMedications] = useState(existingAnamnesis?.medications || '');
  const [currentTherapies, setCurrentTherapies] = useState(existingAnamnesis?.currentTherapies || '');
  const [relevantSurgeriesOrIllnesses, setRelevantSurgeriesOrIllnesses] = useState(
    existingAnamnesis?.relevantSurgeriesOrIllnesses || ''
  );

  // c) Movimiento y juego
  const [skillRuns, setSkillRuns] = useState<WorkshopTriState>(existingAnamnesis?.motorSkills?.runs || 'si');
  const [skillJumps, setSkillJumps] = useState<WorkshopTriState>(existingAnamnesis?.motorSkills?.jumps || 'si');
  const [skillClimbs, setSkillClimbs] = useState<WorkshopTriState>(
    existingAnamnesis?.motorSkills?.climbsStairs || 'si'
  );
  const [skillBike, setSkillBike] = useState<WorkshopTriState>(
    existingAnamnesis?.motorSkills?.ridesTricycleOrBike || 'a_veces'
  );
  const [skillBall, setSkillBall] = useState<WorkshopTriState>(
    existingAnamnesis?.motorSkills?.catchesOrThrowsBall || 'a_veces'
  );
  const [favoritePlay, setFavoritePlay] = useState(existingAnamnesis?.favoritePlay || '');
  const [enjoyedActivities, setEnjoyedActivities] = useState(existingAnamnesis?.enjoyedActivities || '');
  const [avoidedActivities, setAvoidedActivities] = useState(existingAnamnesis?.avoidedActivities || '');
  const [socialPlayPattern, setSocialPlayPattern] = useState<WorkshopSocialPlayOption>(
    existingAnamnesis?.socialPlayPattern || 'con_otros_ninos'
  );

  // d) Comunicación y conducta
  const [followsSimpleInstructions, setFollowsSimpleInstructions] = useState<WorkshopInstructionFollowOption>(
    existingAnamnesis?.followsSimpleInstructions || 'si'
  );
  const [followsTwoStepInstructions, setFollowsTwoStepInstructions] = useState<WorkshopInstructionFollowOption>(
    existingAnamnesis?.followsTwoStepInstructions || 'a_veces'
  );
  const [communicationMode, setCommunicationMode] = useState<WorkshopCommunicationMode>(
    existingAnamnesis?.communicationMode || 'frases'
  );
  const [reactionNoises, setReactionNoises] = useState(existingAnamnesis?.sensoryReactions?.noises || '');
  const [reactionTextures, setReactionTextures] = useState(existingAnamnesis?.sensoryReactions?.textures || '');
  const [reactionRoutine, setReactionRoutine] = useState(
    existingAnamnesis?.sensoryReactions?.routineChanges || ''
  );
  const [reactionSeparation, setReactionSeparation] = useState(
    existingAnamnesis?.sensoryReactions?.parentSeparation || ''
  );
  const [sleepDifficulties, setSleepDifficulties] = useState<WorkshopYesNoOption>(
    existingAnamnesis?.sleepDifficulties || 'no'
  );
  const [sleepComment, setSleepComment] = useState(existingAnamnesis?.sleepComment || '');
  const [feedingDifficulties, setFeedingDifficulties] = useState<WorkshopYesNoOption>(
    existingAnamnesis?.feedingDifficulties || 'no'
  );
  const [feedingComment, setFeedingComment] = useState(existingAnamnesis?.feedingComment || '');

  // e) Expectativas de la familia
  const [expectedGoalFromWorkshop, setExpectedGoalFromWorkshop] = useState(
    existingAnamnesis?.expectedGoalFromWorkshop || ''
  );
  const [mainConcernOrImprovement, setMainConcernOrImprovement] = useState(
    existingAnamnesis?.mainConcernOrImprovement || ''
  );

  // f) Consentimiento del apoderado (prellenado desde inscripción si ya fue otorgado)
  const [consentGranted, setConsentGranted] = useState<boolean>(
    existingAnamnesis?.consent?.granted ?? participant.consent?.granted ?? false
  );
  const [consentBy, setConsentBy] = useState<string>(
    existingAnamnesis?.consent?.grantedBy || participant.consent?.grantedBy || ''
  );
  const [consentDate, setConsentDate] = useState<string>(
    existingAnamnesis?.consent?.consentDate || participant.consent?.consentDate || todayIso
  );
  const [observations, setObservations] = useState(existingAnamnesis?.observations || '');

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!existingAnamnesis) {
      setChildFullName(`${participant.firstName} ${participant.lastName}`.trim());
      setBirthDate(participant.birthDate || linkedPatient?.birthDate || '');
      setCaregiverName(participant.caregiverName || '');
      setCaregiverPhone(participant.caregiverPhone || '');
      setCaregiverEmail(participant.caregiverEmail || '');
      setCaregiverAddress(participant.caregiverAddress || '');
      setConsentGranted(participant.consent?.granted ?? false);
      setConsentBy(participant.consent?.grantedBy || '');
      setConsentDate(participant.consent?.consentDate || todayIso);
    }
  }, [participant.id, existingAnamnesis, linkedPatient, todayIso]);

  const ageInfo = calculatePatientAge(birthDate || participant.birthDate);
  const autoGoalTriggered =
    followsSimpleInstructions === 'no' || followsTwoStepInstructions === 'no';

  const handleSubmit = async (advanceToScale: boolean) => {
    setErrorMsg(null);
    if (!consentGranted || !consentBy.trim() || !consentDate.trim()) {
      setErrorMsg(
        'Consentimiento obligatorio: debes confirmar la autorización del apoderado, indicar quién la dio y la fecha antes de guardar los datos clínicos.'
      );
      return;
    }

    setIsSaving(true);
    try {
      const payload: PsychomotorBriefAnamnesis = {
        id: existingAnamnesis?.id || `panam_${participant.id}`,
        userId: currentUserId,
        groupId: group.id,
        participantId: participant.id,
        evaluationDate,
        evaluatorName: clinicianName,
        filledBy,
        childFullName: childFullName.trim() || `${participant.firstName} ${participant.lastName}`.trim(),
        birthDate: birthDate || participant.birthDate,
        chronologicalAgeText: ageInfo.ageText,
        caregiverName: caregiverName.trim(),
        caregiverPhone: caregiverPhone.trim(),
        caregiverEmail: caregiverEmail.trim() || undefined,
        caregiverAddress: caregiverAddress.trim() || undefined,
        livesWith: sanitizeWorkshopText(livesWith),
        attendsSchoolOrKindergarten: attendsSchool,
        schoolOrGrade: attendsSchool === 'si' ? sanitizeWorkshopText(schoolOrGrade) : undefined,
        pregnancyAndBirth,
        gestationalWeeks: gestationalWeeks.trim() || undefined,
        milestones: {
          sitting: milestoneSitting,
          crawling: milestoneCrawling,
          walking: milestoneWalking,
          firstWords: milestoneWords
        },
        diagnoses: sanitizeWorkshopText(diagnoses),
        allergies: sanitizeWorkshopText(allergies),
        medications: sanitizeWorkshopText(medications),
        currentTherapies: sanitizeWorkshopText(currentTherapies),
        relevantSurgeriesOrIllnesses: sanitizeWorkshopText(relevantSurgeriesOrIllnesses),
        motorSkills: {
          runs: skillRuns,
          jumps: skillJumps,
          climbsStairs: skillClimbs,
          ridesTricycleOrBike: skillBike,
          catchesOrThrowsBall: skillBall
        },
        favoritePlay: sanitizeWorkshopText(favoritePlay),
        enjoyedActivities: sanitizeWorkshopText(enjoyedActivities),
        avoidedActivities: sanitizeWorkshopText(avoidedActivities),
        socialPlayPattern,
        followsSimpleInstructions,
        followsTwoStepInstructions,
        communicationMode,
        sensoryReactions: {
          noises: sanitizeWorkshopText(reactionNoises),
          textures: sanitizeWorkshopText(reactionTextures),
          routineChanges: sanitizeWorkshopText(reactionRoutine),
          parentSeparation: sanitizeWorkshopText(reactionSeparation)
        },
        sleepDifficulties,
        sleepComment: sleepDifficulties === 'si' ? sanitizeWorkshopText(sleepComment) : undefined,
        feedingDifficulties,
        feedingComment: feedingDifficulties === 'si' ? sanitizeWorkshopText(feedingComment) : undefined,
        expectedGoalFromWorkshop: sanitizeWorkshopText(expectedGoalFromWorkshop),
        mainConcernOrImprovement: sanitizeWorkshopText(mainConcernOrImprovement),
        consent: {
          granted: true,
          grantedBy: consentBy.trim(),
          consentDate
        },
        observations: sanitizeWorkshopText(observations) || undefined,
        autoFollowInstructionsGoalAdded: autoGoalTriggered,
        createdAt: existingAnamnesis?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      const saved = await psychomotorWorkshopService.saveBriefAnamnesis(currentUserId, payload);
      onSaved(saved, advanceToScale);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error al guardar la anamnesis breve en Firebase.');
    } finally {
      setIsSaving(false);
    }
  };

  const renderSegmented = <T extends string>(
    options: { value: T; label: string }[],
    current: T,
    onChange: (val: T) => void,
    warnValue?: T
  ) => (
    <div className="flex flex-wrap gap-1.5">
      {options.map(opt => {
        const active = current === opt.value;
        const isWarn = warnValue && opt.value === warnValue && active;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
              active
                ? isWarn
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-emerald-700 text-white border-emerald-700'
                : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4 text-xs">
      {/* Encabezado rápido */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="w-4 h-4 text-emerald-700 shrink-0" />
          <div>
            <span className="font-bold text-slate-900 block">
              Anamnesis Breve de Ingreso (5–8 min)
            </span>
            <span className="text-[11px] text-slate-500">
              Taller: {group.name} · Privacidad estricta (solo bajo cuenta clínica)
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase block">Fecha</label>
            <input
              type="date"
              value={evaluationDate}
              onChange={e => setEvaluationDate(e.target.value)}
              className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs tabular-nums"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase block">Completa</label>
            <select
              value={filledBy}
              onChange={e => setFilledBy(e.target.value as 'Apoderado' | 'Profesional')}
              className="px-2 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold"
            >
              <option value="Apoderado">Apoderado</option>
              <option value="Profesional">Profesional</option>
            </select>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-rose-50 border border-rose-300 rounded-xl text-rose-900 flex items-center gap-2 font-semibold">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* A) DATOS DEL NIÑO Y LA FAMILIA */}
      <div className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-white">
        <h4 className="font-black text-slate-900 text-xs uppercase tracking-wide border-b border-slate-100 pb-1.5">
          a) Datos del niño y la familia
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Nombre completo</label>
            <input
              type="text"
              value={childFullName}
              onChange={e => setChildFullName(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Fecha de nacimiento</label>
            <input
              type="date"
              value={birthDate}
              onChange={e => setBirthDate(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs tabular-nums"
            />
            <span className="text-[10px] font-bold text-emerald-700 mt-0.5 block">
              Edad calculada: {ageInfo.ageText}
            </span>
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Apoderado</label>
            <input
              type="text"
              value={caregiverName}
              onChange={e => setCaregiverName(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Teléfono</label>
            <input
              type="text"
              value={caregiverPhone}
              onChange={e => setCaregiverPhone(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Correo electrónico</label>
            <input
              type="email"
              placeholder="correo@ejemplo.cl"
              value={caregiverEmail}
              onChange={e => setCaregiverEmail(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Dirección</label>
            <input
              type="text"
              placeholder="Calle, número, comuna"
              value={caregiverAddress}
              onChange={e => setCaregiverAddress(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Con quién vive</label>
            <input
              type="text"
              placeholder="ej: Mamá, papá y hermana mayor"
              value={livesWith}
              onChange={e => setLivesWith(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">¿Asiste a jardín o colegio?</label>
            {renderSegmented(
              [
                { value: 'si', label: 'Sí' },
                { value: 'no', label: 'No' }
              ],
              attendsSchool,
              setAttendsSchool
            )}
          </div>
          {attendsSchool === 'si' && (
            <div>
              <label className="font-bold text-slate-700 block mb-1">Jardín / Colegio y curso</label>
              <input
                type="text"
                placeholder="ej: Jardín Arcoíris · Medio Mayor"
                value={schoolOrGrade}
                onChange={e => setSchoolOrGrade(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {/* B) DESARROLLO Y SALUD */}
      <div className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-white">
        <h4 className="font-black text-slate-900 text-xs uppercase tracking-wide border-b border-slate-100 pb-1.5">
          b) Desarrollo y salud
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Embarazo y parto</label>
            {renderSegmented(PREGNANCY_OPTIONS, pregnancyAndBirth, setPregnancyAndBirth)}
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Semanas de gestación (si las conoce)</label>
            <input
              type="text"
              placeholder="ej: 39 semanas"
              value={gestationalWeeks}
              onChange={e => setGestationalWeeks(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
          <div>
            <span className="font-bold text-slate-700 block mb-1">Se sentó sin apoyo:</span>
            {renderSegmented(MILESTONE_OPTIONS, milestoneSitting, setMilestoneSitting)}
          </div>
          <div>
            <span className="font-bold text-slate-700 block mb-1">Gateó:</span>
            {renderSegmented(MILESTONE_OPTIONS, milestoneCrawling, setMilestoneCrawling)}
          </div>
          <div>
            <span className="font-bold text-slate-700 block mb-1">Caminó:</span>
            {renderSegmented(MILESTONE_OPTIONS, milestoneWalking, setMilestoneWalking)}
          </div>
          <div>
            <span className="font-bold text-slate-700 block mb-1">Dijo primeras palabras:</span>
            {renderSegmented(MILESTONE_OPTIONS, milestoneWords, setMilestoneWords)}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Diagnósticos conocidos</label>
            <input
              type="text"
              placeholder="ej: Ninguno / TEA / Retraso del lenguaje..."
              value={diagnoses}
              onChange={e => setDiagnoses(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Alergias relevantes</label>
            <input
              type="text"
              placeholder="ej: Ninguna / Látex / Alimentaria..."
              value={allergies}
              onChange={e => setAllergies(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Medicamentos actuales</label>
            <input
              type="text"
              placeholder="ej: Ninguno"
              value={medications}
              onChange={e => setMedications(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Terapias actuales (Fono, TO, etc.)</label>
            <input
              type="text"
              placeholder="ej: Fonoaudiología 1 vez/sem"
              value={currentTherapies}
              onChange={e => setCurrentTherapies(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="font-bold text-slate-700 block mb-1">Cirugías o enfermedades relevantes</label>
            <input
              type="text"
              placeholder="ej: Ninguna / Otitis recurrentes / Adenoidectomía..."
              value={relevantSurgeriesOrIllnesses}
              onChange={e => setRelevantSurgeriesOrIllnesses(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
        </div>
      </div>

      {/* C) MOVIMIENTO Y JUEGO */}
      <div className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-white">
        <h4 className="font-black text-slate-900 text-xs uppercase tracking-wide border-b border-slate-100 pb-1.5">
          c) Movimiento y juego
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
          <div>
            <span className="font-bold text-slate-700 block mb-1">Corre:</span>
            {renderSegmented(TRI_OPTIONS, skillRuns, setSkillRuns)}
          </div>
          <div>
            <span className="font-bold text-slate-700 block mb-1">Salta:</span>
            {renderSegmented(TRI_OPTIONS, skillJumps, setSkillJumps)}
          </div>
          <div>
            <span className="font-bold text-slate-700 block mb-1">Sube escaleras:</span>
            {renderSegmented(TRI_OPTIONS, skillClimbs, setSkillClimbs)}
          </div>
          <div>
            <span className="font-bold text-slate-700 block mb-1">Anda en triciclo o bicicleta:</span>
            {renderSegmented(TRI_OPTIONS, skillBike, setSkillBike)}
          </div>
          <div>
            <span className="font-bold text-slate-700 block mb-1">Atrapa o lanza pelota:</span>
            {renderSegmented(TRI_OPTIONS, skillBall, setSkillBall)}
          </div>
          <div>
            <span className="font-bold text-slate-700 block mb-1">Cómo suele jugar:</span>
            {renderSegmented(SOCIAL_PLAY_OPTIONS, socialPlayPattern, setSocialPlayPattern)}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Juego favorito</label>
            <input
              type="text"
              placeholder="ej: Pelotas, carreras, bloques"
              value={favoritePlay}
              onChange={e => setFavoritePlay(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Juguetes / actividades que disfruta</label>
            <input
              type="text"
              placeholder="ej: Columpio, túneles, plastilina"
              value={enjoyedActivities}
              onChange={e => setEnjoyedActivities(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Actividades que evita</label>
            <input
              type="text"
              placeholder="ej: Equilibrio alto, juegos de manos"
              value={avoidedActivities}
              onChange={e => setAvoidedActivities(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
        </div>
      </div>

      {/* D) COMUNICACIÓN Y CONDUCTA */}
      <div className="border border-slate-200 rounded-xl p-3.5 space-y-3 bg-white">
        <h4 className="font-black text-slate-900 text-xs uppercase tracking-wide border-b border-slate-100 pb-1.5">
          d) Comunicación y conducta
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-2.5 rounded-lg border border-slate-200">
          <div>
            <span className="font-bold text-slate-700 block mb-1">Sigue instrucciones simples:</span>
            {renderSegmented(
              INSTRUCTION_OPTIONS,
              followsSimpleInstructions,
              setFollowsSimpleInstructions,
              'no'
            )}
          </div>
          <div>
            <span className="font-bold text-slate-700 block mb-1">Sigue instrucciones de 2 pasos:</span>
            {renderSegmented(
              INSTRUCTION_OPTIONS,
              followsTwoStepInstructions,
              setFollowsTwoStepInstructions,
              'no'
            )}
          </div>
          <div>
            <span className="font-bold text-slate-700 block mb-1">Cómo se comunica:</span>
            {renderSegmented(COMM_MODE_OPTIONS, communicationMode, setCommunicationMode)}
          </div>
        </div>

        {autoGoalTriggered && (
          <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-amber-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="text-[11px]">
              <strong>Objetivo automático detectado:</strong> al registrar "No" en seguimiento de instrucciones, se agregará el objetivo{' '}
              <strong>"{INSTRUCTION_FOLLOWING_AUTOMATIC_GOAL}"</strong> en su evaluación inicial e informe.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Reacción a ruidos</label>
            <input
              type="text"
              placeholder="ej: Tolera bien / Se tapa los oídos con licuadora"
              value={reactionNoises}
              onChange={e => setReactionNoises(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Reacción a texturas</label>
            <input
              type="text"
              placeholder="ej: Sin inconvenientes / Evita arena o pintura"
              value={reactionTextures}
              onChange={e => setReactionTextures(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Cambios de rutina</label>
            <input
              type="text"
              placeholder="ej: Se adapta con anticipación"
              value={reactionRoutine}
              onChange={e => setReactionRoutine(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">Separación de los padres</label>
            <input
              type="text"
              placeholder="ej: Se queda tranquilo / Requiere 5 min de apego"
              value={reactionSeparation}
              onChange={e => setReactionSeparation(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-700">Sueño: ¿dificultades relevantes?</span>
              {renderSegmented(
                [
                  { value: 'no', label: 'No' },
                  { value: 'si', label: 'Sí' }
                ],
                sleepDifficulties,
                setSleepDifficulties
              )}
            </div>
            {sleepDifficulties === 'si' && (
              <input
                type="text"
                placeholder="Breve comentario sobre el sueño..."
                value={sleepComment}
                onChange={e => setSleepComment(e.target.value)}
                className="w-full px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs"
              />
            )}
          </div>

          <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-slate-700">Alimentación: ¿dificultades relevantes?</span>
              {renderSegmented(
                [
                  { value: 'no', label: 'No' },
                  { value: 'si', label: 'Sí' }
                ],
                feedingDifficulties,
                setFeedingDifficulties
              )}
            </div>
            {feedingDifficulties === 'si' && (
              <input
                type="text"
                placeholder="Breve comentario sobre alimentación..."
                value={feedingComment}
                onChange={e => setFeedingComment(e.target.value)}
                className="w-full px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs"
              />
            )}
          </div>
        </div>
      </div>

      {/* E) EXPECTATIVAS DE LA FAMILIA */}
      <div className="border border-slate-200 rounded-xl p-3.5 space-y-2.5 bg-white">
        <h4 className="font-black text-slate-900 text-xs uppercase tracking-wide border-b border-slate-100 pb-1.5">
          e) Expectativas de la familia
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="font-bold text-slate-700 block mb-1">¿Qué espera lograr con el taller?</label>
            <textarea
              rows={2}
              placeholder="ej: Que gane confianza al moverse y comparta con niños de su edad..."
              value={expectedGoalFromWorkshop}
              onChange={e => setExpectedGoalFromWorkshop(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-slate-700 block mb-1">
              ¿Qué le preocupa o qué le gustaría que mejorara?
            </label>
            <textarea
              rows={2}
              placeholder="ej: Que se tropieza seguido y le cuesta seguir turnos..."
              value={mainConcernOrImprovement}
              onChange={e => setMainConcernOrImprovement(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
            />
          </div>
        </div>
        <div>
          <label className="font-bold text-slate-700 block mb-1">Observaciones adicionales (opcional)</label>
          <input
            type="text"
            placeholder="Nota breve adicional para el equipo del taller..."
            value={observations}
            onChange={e => setObservations(e.target.value)}
            className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
          />
        </div>
      </div>

      {/* F) CONSENTIMIENTO DEL APODERADO (BLOQUEANTE) */}
      <div className="p-3.5 bg-emerald-50/70 border border-emerald-300 rounded-xl space-y-2.5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0" />
          <strong className="text-emerald-950 font-bold text-xs">
            f) Consentimiento Informado del Apoderado (Obligatorio antes de guardar)
          </strong>
        </div>

        <label className="flex items-start gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={consentGranted}
            onChange={e => setConsentGranted(e.target.checked)}
            className="mt-0.5 w-4 h-4 text-emerald-600 rounded cursor-pointer"
          />
          <span className="text-[11px] text-emerald-950 leading-tight">
            Confirmo que el apoderado otorgó su consentimiento para registrar esta anamnesis breve e información clínica del menor bajo privacidad clínica.
          </span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="font-bold text-emerald-900 text-[11px] block mb-0.5">
              Quién otorgó el consentimiento *
            </label>
            <input
              type="text"
              placeholder="ej: Camila Pérez (Madre)"
              value={consentBy}
              onChange={e => setConsentBy(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="font-bold text-emerald-900 text-[11px] block mb-0.5">
              Fecha del consentimiento *
            </label>
            <input
              type="date"
              value={consentDate}
              onChange={e => setConsentDate(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white border border-emerald-300 rounded-lg text-xs tabular-nums"
            />
          </div>
        </div>
      </div>

      {/* BOTONES DE ACCIÓN */}
      <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-slate-600 font-bold hover:text-slate-900 cursor-pointer"
          >
            Cancelar
          </button>
        ) : (
          <div />
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => handleSubmit(false)}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Guardar Anamnesis</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => handleSubmit(true)}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            <span>Guardar y Pasar a Escala (1–4)</span>
          </button>
        </div>
      </div>
    </div>
  );
};
