/**
 * Types according to NeuroNexo Adventures domain and firebase-blueprint.json specification
 */

export type UserRole = 
  | 'Padre/Niño' 
  | 'Profesionales Clínicos' 
  | 'Educadores' 
  | 'Administrador (Neuronexin)';

export type SubscriptionPlan = 'Gratis' | 'Premium';

export type GenderType = 'Mujer' | 'Hombre' | 'Prefiero no decirlo';

export type ExerciseDifficulty = 'facil' | 'intermedio' | 'avanzado';

export interface EmergencyContact {
  name: string;
  relationship: string;
  phone: string;
}

export interface ConsultationAddress {
  region: string;
  commune: string;
  street: string;
  number: string;
}

export interface ContactInfo {
  whatsapp?: string;
  instagram?: string;
  facebook?: string;
  website?: string;
}

export interface AvatarConfig {
  skinTone: string;
  hairColor: string;
  shirtColor: string;
  accessory?: string;
  name?: string;
}

export interface User {
  id: string;
  email: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  rut: string; // Chilean RUT, e.g. 19.842.105-3
  birthDate?: string;
  gender: GenderType;
  biologicalSex?: 'male' | 'female' | 'other' | 'unknown';
  genderIdentity?: string;
  nationality?: string;
  maritalStatus?: string;
  emergencyContact?: EmergencyContact;
  plan: SubscriptionPlan;
  credits: number;
  assignedExercise?: 'squats' | 'kneeTouch' | 'armsUp';
  assignedAt?: string;
  students?: string[]; // student UIDs
  patients?: string[]; // patient UIDs
  professionals?: string[]; // professional UIDs
  educators?: string[]; // educator UIDs
  consultationAddress?: ConsultationAddress;
  institution?: string;
  specialty?: string; // e.g. Kinesióloga Pediátrica, Terapeuta Ocupacional, Educadora Diferencial PIE
  contactInfo?: ContactInfo;
  avatarConfig?: AvatarConfig;
  diagnosis?: string; // e.g., "TEA Grado 1 + Hipotonía axial", "TDAH combinado", "Síndrome de Down"
  medicalRecordNumber?: string;
  // Gestión de pagos por paciente (Regla Permanente 2)
  paymentStatus?: 'Pagado' | 'Pendiente';
  paymentMethodDefault?: PaymentMethod;
  sessionFee?: number;
  lastPaymentDate?: string;
  // Intervalo configurable de informe de progreso (por defecto 10 sesiones)
  progressReportIntervalSessions?: number;
}

export interface AnonymizedClinicalCase {
  id: string;
  timestamp: string;
  pathologyOrReason: string;
  ageCategory: string;
  observedProgress: string;
  treatmentApproach: string;
  clinicalResults: string;
}

export interface KeypointValidation {
  type: 'angulo' | 'posicion_relativa' | 'alineacion';
  joint: string; // e.g. 'rodilla', 'hombro', 'cadera'
  points?: string[]; // e.g. ['hip', 'knee', 'ankle']
  condition?: string;
  axis?: 'vertical' | 'horizontal';
  min?: number;
  max?: number;
  tolerance?: number;
  errorMessage?: string;
  successMessage?: string;
  priority: 'baja' | 'media' | 'alta';
}

export interface ExerciseDetection {
  requiredKeypoints: string[];
  validations: KeypointValidation[];
}

export interface ExerciseGamification {
  type: 'contador' | 'tiempo';
  objective: number; // reps or seconds
  starsMin: number;
  starsMed: number;
  starsMax: number;
  visualElement: string;
  sound: string;
  maxTime?: number;
  startMessage: string;
  progressMessage: string;
  midwayMessage: string;
  finalMessage: string;
}

export interface TEAAdaptations {
  waitTime: number;
  visualFeedback: string;
  audioFeedback: string;
  slowTransitions: boolean;
  predictability: string;
  immediateRewards: boolean;
}

export interface TDAHAdaptations {
  fastVariation: boolean;
  frequentRewards: boolean;
  maxTime: number;
  surpriseElements: boolean;
  visualChanges: string;
}

export interface DownAdaptations {
  visualAids: string;
  reducedSpeed: boolean;
  extraRest: boolean;
  simpleInstructions: boolean;
  visualDemonstration: boolean;
}

export interface MotorAdaptations {
  reducedRangeOfMotion: number; // e.g. percentage or angle offset
  extraTime: number;
  posturalAids: boolean;
  reducedObjective: number;
}

export interface ExerciseAdaptations {
  TEA?: TEAAdaptations;
  TDAH?: TDAHAdaptations;
  down?: DownAdaptations;
  motor_difficulty?: MotorAdaptations;
}

export interface ClinicalIndicators {
  rangeOfMotion: {
    normal: number[];
    attention: number[];
    alert: number[];
  };
  compensationPatterns: string[];
  therapeuticObjectives: string[];
}

export interface Exercise {
  id: string;
  name: string;
  friendlyName: string;
  description: string;
  category: 'fuerza_piernas' | 'coordinacion_bilateral' | 'equilibrio_tronco' | 'patrones_alcance';
  difficulty: ExerciseDifficulty;
  ageRange: { min: number; max: number };
  detection: ExerciseDetection;
  gamification: ExerciseGamification;
  adaptations: ExerciseAdaptations;
  clinicalIndicators: ClinicalIndicators;
  createdBy: string;
  createdAt: string;
  isPublic: boolean;
  thumbnailIcon: string;
}

export interface ClinicalReportContent {
  summary: string;
  progressObserved: string;
  achievements: string;
  areasToFocus: string;
  nextSteps: string;
  romAverage?: number;
  adherencePercentage?: number;
  compensationCount?: number;
}

export interface Report {
  id: string;
  patientId: string;
  patientName: string;
  patientRut: string;
  professionalId: string;
  professionalName: string;
  professionalSpecialty?: string;
  creatorRole: 'Profesionales Clínicos' | 'Educadores';
  generatedAt: string;
  content: ClinicalReportContent;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  timestamp: string;
}

export interface Chat {
  id: string;
  patientId: string;
  patientName: string;
  participants: string[]; // user IDs
  lastMessage?: {
    text: string;
    timestamp: string;
  };
  unreadCount?: number;
}

export interface SessionResult {
  exerciseId: string;
  repsCompleted: number;
  targetReps: number;
  accuracy: number;
  starsEarned: number;
  averageAngle: number;
  durationSeconds: number;
  compensationsAvoided: number;
  neurodiversityMode: 'standard' | 'TEA' | 'TDAH' | 'down' | 'motor';
  timestamp: string;
}

export type PaymentMethod = 
  | 'Efectivo' 
  | 'Transferencia' 
  | 'Tarjeta'
  | 'Otro' 
  | 'Fonasa' 
  | 'Isapre' 
  | 'Particular'
  | 'Pendiente'
  | 'Bono Web';

export type SessionPerformanceRating = 'Mejoró' | 'Se mantuvo' | 'Retrocedió';

export interface SessionAreaOutcome {
  area: string;
  goalWorked?: string;
  rating: SessionPerformanceRating;
  observation?: string;
}

export type ProgressNoteMode = 'libre' | 'guiada_fases';
export type SessionAttendanceStatus = 'presente' | 'ausente' | 'justificado';

export type GuidedCircleSitOption = 'si' | 'con_apoyo' | 'no';
export type GuidedAttentionLevel = 'alta' | 'media' | 'baja';
export type GuidedInstructionFollow = 'si' | 'a_veces' | 'no';
export type GuidedPlayModality = 'libre' | 'guiado' | 'estructurado';
export type GuidedMovementStatus = 'logrado' | 'en_proceso' | 'dificultad';
export type GuidedSocialPlayRelation = 'solo' | 'en_paralelo' | 'con_otros';
export type GuidedRepresentationType = 'dibujo' | 'construccion' | 'modelado' | 'juego_simbolico' | 'verbalizacion';
export type GuidedElaborationLevel = 'simple' | 'intermedio' | 'complejo';
export type GuidedRelaxationResult = 'logro' | 'con_ayuda' | 'no_logro';
export type GuidedTidyParticipation = 'activa' | 'con_ayuda' | 'no_participo';

export interface GuidedPhaseChildObservation {
  participantId: string;
  participantName: string;
  observation: string;
}

export interface GuidedSessionPhase1Circle {
  skipped?: boolean;
  satInCircle?: GuidedCircleSitOption;
  attentionLevel?: GuidedAttentionLevel;
  attentionDuration?: string;
  followedInstructions?: GuidedInstructionFollow;
  communicationModes?: Array<'verbal' | 'gestos' | 'escucha_a_otros'>;
  observation?: string;
  childObservations?: GuidedPhaseChildObservation[];
}

export interface GuidedSessionPhase2Play {
  skipped?: boolean;
  modalities?: GuidedPlayModality[];
  playAndMaterials?: string;
  movementStatus?: GuidedMovementStatus;
  movementDetails?: string;
  socialRelation?: GuidedSocialPlayRelation;
  metSessionGoals?: SessionPerformanceRating;
  workedAndResponse?: string;
  emotionalRegulation?: string;
  frustrationTolerance?: 'adecuada' | 'en_proceso' | 'requiere_apoyo';
  activityTransitions?: 'fluida' | 'con_anticipacion' | 'con_dificultad';
  supportNeeded?: 'minimo' | 'moderado' | 'constante';
  observation?: string;
  childObservations?: GuidedPhaseChildObservation[];
}

export interface GuidedSessionPhase3Representation {
  skipped?: boolean;
  representationTypes?: GuidedRepresentationType[];
  couldExpressPlay?: 'si' | 'con_apoyo' | 'no';
  elaborationLevel?: GuidedElaborationLevel;
  observation?: string;
  childObservations?: GuidedPhaseChildObservation[];
}

export interface GuidedSessionPhase4Relaxation {
  skipped?: boolean;
  acceptedActivity?: GuidedRelaxationResult;
  calmDuration?: string;
  corporalEmotionalResponse?: string;
  observation?: string;
  childObservations?: GuidedPhaseChildObservation[];
}

export interface GuidedSessionPhase5TidyUp {
  skipped?: boolean;
  participation?: GuidedTidyParticipation;
  followedTidyInstruction?: 'si' | 'con_apoyo' | 'no';
  cooperationAndTransition?: string;
  observation?: string;
  childObservations?: GuidedPhaseChildObservation[];
}

export type GuidedClosingAreaKey =
  | 'movimiento'
  | 'posturaYTono'
  | 'relacionConObjetos'
  | 'espacioYTiempo'
  | 'relacionConElOtro'
  | 'lenguajeYComunicacion'
  | 'seguimientoDeInstrucciones';

export interface GuidedSessionClosing {
  areaPerformance: Record<GuidedClosingAreaKey, SessionPerformanceRating>;
  areaNotes?: Partial<Record<GuidedClosingAreaKey, string>>;
  highlightedAchievements: string;
  difficulties: string;
  nextSessionSuggestion: string;
  editableSummary: string;
}

export interface GuidedSessionData {
  targetType: 'paciente' | 'taller';
  groupId?: string;
  groupName?: string;
  sessionNumber: number;
  attendanceStatus?: SessionAttendanceStatus;
  selectedObjectives: string[];
  phase1Circle: GuidedSessionPhase1Circle;
  phase2Play: GuidedSessionPhase2Play;
  phase3Representation: GuidedSessionPhase3Representation;
  phase4Relaxation: GuidedSessionPhase4Relaxation;
  phase5TidyUp: GuidedSessionPhase5TidyUp;
  closing: GuidedSessionClosing;
  suggestedInstructionGoalAccepted?: boolean;
  draftUpdatedAt?: string;
}

export interface ProgressNote {
  id: string;
  patientId: string;
  date: string; // e.g. "28-07-2026" or YYYY-MM-DD
  paymentMethod: PaymentMethod;
  paymentStatus?: 'Pagado' | 'Pendiente' | 'En convenio';
  amount?: number;
  paymentDate?: string;
  sessionNumber?: number;
  attendanceStatus?: SessionAttendanceStatus;
  mode?: ProgressNoteMode; // undefined o 'libre' en notas antiguas; 'guiada_fases' en las nuevas guiadas
  guidedSession?: GuidedSessionData;
  notes: string;
  professionalName?: string;
  createdAt?: string;
  // Registro estructurado de cierre de sesión para Pauta Semanal Adaptativa
  workedGoals?: string[];
  areaOutcomes?: SessionAreaOutcome[];
  sessionObservations?: string;
  adaptivePlanId?: string;
}

export type LeadStatus = 
  | 'Nuevo Prospecto' 
  | 'Contactado' 
  | 'En Demostración' 
  | 'Venta Cerrada (Premium)' 
  | 'Seguimiento';

export interface LeadProspect {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  roleType: 'Padre/Niño' | 'Profesionales Clínicos' | 'Educadores' | 'Institución';
  institution?: string;
  region?: string;
  commune?: string;
  interestDetails?: string;
  estimatedPatients?: string;
  status: LeadStatus;
  commercialNotes?: string;
  registeredAt: string;
  consentContact: boolean;
}

export type AnamnesisAgeCategory = 'mayor_2_anos' | 'bebe_hasta_18_meses';

export interface CranialMeasurements {
  d1Mm?: number; // Diagonal 1
  d2Mm?: number; // Diagonal 2
  differenceMm?: number; // |d1 - d2|
  cvaiPercent?: number; // Cranial Vault Asymmetry Index (%)
  plagiocephalySeverity?: string;
  apMm?: number; // Diámetro anteroposterior (mm)
  bpMm?: number; // Diámetro biparietal (mm) (PP)
  intermediateApMm?: number;
  intermediateBpMm?: number;
  finalApMm?: number;
  finalBpMm?: number;
  cephalicIndex?: number; // (BP / AP) * 100 (%)
  brachycephalyClassification?: string;
  headCircumferenceCm?: number;
  treatmentIndication?: string;
  
  // Follow-up evaluations for comparative tables & charts
  intermediateD1Mm?: number;
  intermediateD2Mm?: number;
  intermediateDifferenceMm?: number;
  intermediateCvaiPercent?: number;
  finalD1Mm?: number;
  finalD2Mm?: number;
  finalDifferenceMm?: number;
  finalCvaiPercent?: number;
  cervicalRomRightDegInitial?: number;
  cervicalRomLeftDegInitial?: number;
  cervicalRomRightDegFinal?: number;
  cervicalRomLeftDegFinal?: number;
}

export interface EarlyInfantObservation {
  adultInteractionProps?: string; // Voz, Mirada, Caricias, Estimulación propioceptiva, Sostén
  childInitiative?: string; // Mantiene la mirada, Sonrisas, Vocalizaciones, Búsqueda de contacto
  rhythmAdjustment?: string; // Ajuste a ritmos de interacción
  childResponse?: string; // Movimientos lentos/relajados vs bruscos, Llanto, Sonrisas, Apatía, Ansiedad
  objectRelation?: string; // Patrones evolutivos, Interés sonoro/visual/táctil, Atención compartida
  posturalAndTonicDevelopment?: string; // Tono / diálogo tónico, Patrones evolutivos, Placer, Miedos
  communication?: string; // Funcionalidad, Vocalizaciones, Comprensión temprana
}

// ============================================================================
// LISTA DE CONTROL DE HABILIDADES DE COMUNICACIÓN CRÍTICAS Y FUNCIONALES (CAA)
// Para niños que no reciben instrucciones estructuradas / en desarrollo de comunicación
// ============================================================================
export interface CriticalCommunicationSkills {
  date?: string;
  evaluatorName?: string;
  
  // 1. Pedir reforzadores
  reinforcersAppropriate?: 'si' | 'no' | 'en_proceso';
  reinforcersFood?: string; // Comestibles / Comida
  reinforcersToys?: string; // Juguetes
  reinforcersActivities?: string; // Actividades

  // 2 al 7: Habilidades básicas
  askHelpAppropriate?: 'si' | 'no' | 'en_proceso';
  askHelpExample?: string; // Ej. Hace sonidos / Dice ayuda
  
  askBreaksAppropriate?: 'si' | 'no' | 'en_proceso';
  askBreaksExample?: string; // Ej. Se golpea con las manos / Dice cama o dormir
  
  rejectAppropriate?: 'si' | 'no' | 'en_proceso';
  rejectExample?: string; // Ej. Hace sonidos / Dice no
  
  affirmAcceptAppropriate?: 'si' | 'no' | 'en_proceso';
  affirmAcceptExample?: string; // Ej. Hace sonidos / Dice sí
  
  respondWaitAppropriate?: 'si' | 'no' | 'en_proceso';
  respondWaitExample?: string; // Ej. Antes era más inquieto
  
  transitionActivitiesAppropriate?: 'si' | 'no' | 'en_proceso';
  transitionActivitiesExample?: string; // Ej. Se pone a llorar / No tiene problema

  // 8. Responder a instrucciones: Direcciones Visuales (gestos/señales)
  visualOrientToName?: string; // Se orienta hacia el nombre señalado
  visualComeHere?: string; // "Ven aquí"
  visualStop?: string; // "Para"
  visualSitDown?: string; // "Siéntate"
  visualGiveItToMe?: string; // "Dámelo"
  visualGoForKnownObject?: string; // "Ve a por..." (objeto que conoce)
  visualGoToKnownPlace?: string; // "Ve a..." (lugar que conoce)
  visualLeaveOnPlace?: string; // "Déjalo en su sitio / suelo"
  visualComeWithMe?: string; // "Vamos / Ven conmigo"

  // 8. Responder a instrucciones: Direcciones Verbales (sin apoyo visual)
  verbalOrientToName?: string; // Se orienta hacia el nombre señalado
  verbalComeHere?: string; // "Ven aquí" (ej. hay que llamarlo 3-5 veces)
  verbalStop?: string; // "Para"
  verbalSitDown?: string; // "Siéntate" (ej. hay que decirle unas 3-5 veces)
  verbalGiveItToMe?: string; // "Dámelo"
  verbalGoForKnownObject?: string; // "Ve a por..."
  verbalGoToKnownPlace?: string; // "Ve a..." (ej. no sigue más de 2 indicaciones)
  verbalLeaveOnPlace?: string; // "Déjalo en su sitio / suelo" (ej. le cuesta)
  verbalComeWithMe?: string; // "Vamos / Ven conmigo" (ej. le cuesta)

  // 9. Horario visual
  followsVisualSchedule?: 'si' | 'no' | 'en_proceso';
  visualScheduleNotes?: string;

  generalObservations?: string;
}

// ============================================================================
// EXAMEN NEUROLÓGICO INFANTIL DE HAMMERSMITH (HINE - VERSIÓN OFICIAL 78 PUNTOS)
// ============================================================================
export interface HammersmithHINE {
  id?: string;
  patientId?: string;
  evaluationDate?: string; // Fecha de la evaluación HINE (YYYY-MM-DD)
  evaluatorName?: string;
  updatedAt?: string;

  // SECCIÓN 1: EXAMEN NEUROLÓGICO (Puntuación de Optimalidad: 26 ítems, máx. 78 pts)
  
  // 1. Pares Craneales (5 ítems, máx. 15 pts)
  facialAppearance?: number; // Expresión facial (0-3)
  eyeMovements?: number; // Movimientos oculares (0-3)
  auditoryResponse?: number; // Respuesta auditiva (0-3)
  visualResponse?: number; // Respuesta visual (0-3)
  suckingSwallowing?: number; // Succión / Deglución (0-3)
  // Campos legacy opcionales de solo lectura
  facialAnimation?: number;
  visualFollow?: number;
  suckSwallow?: number;
  cranialNervesScore?: number; // máx 15 (null/undefined si incompleto)
  cranialNervesSubtotal?: number;

  // 2. Postura (6 ítems oficiales, máx. 18 pts)
  headPosture?: number; // Cabeza en sentado (0-3)
  trunkPosture?: number; // Tronco en sentado (0-3)
  armsPosture?: number; // Brazos en reposo (0-3)
  handsPosture?: number; // Manos (0-3)
  legPosture?: number; // Piernas (en sedente y supino) (0-3)
  feetPosture?: number; // Pies (0-3)
  /** @deprecated Consolidado en legPosture ("Piernas en sedente y supino"); mantenido opcional solo para compatibilidad de lectura de registros antiguos */
  legsSupineProne?: number;
  armPosture?: number; // Campo legacy opcional
  postureScore?: number; // máx 18 (undefined si incompleto)
  postureSubtotal?: number;

  // 3. Movimientos (2 ítems, máx. 6 pts)
  quantityMovements?: number; // Cantidad de movimientos (0-3)
  qualityMovements?: number; // Calidad de movimientos (0-3)
  movementsQuantity?: number; // Campo legacy opcional
  movementsQuality?: number; // Campo legacy opcional
  movementsScore?: number; // máx 6 (undefined si incompleto)
  movementsSubtotal?: number;

  // 4. Tono Muscular (8 ítems, máx. 24 pts)
  scarfSign?: number; // Signo de la bufanda (0-3)
  passiveShoulderElevation?: number; // Elevación pasiva de hombros (0-3)
  pronationSupination?: number; // Pronación / supinación (0-3)
  adductorsAngle?: number; // Ángulo de aductores (0-3)
  poplitealAngle?: number; // Ángulo poplíteo (0-3)
  ankleDorsiflexion?: number; // Dorsiflexión de tobillo (0-3)
  pullToSit?: number; // Tracción a sedente (0-3)
  ventralSuspension?: number; // Suspensión ventral (0-3)
  ankleDorsiflexionAngle?: number; // Campo legacy opcional
  toneScore?: number; // máx 24 (undefined si incompleto)
  toneSubtotal?: number;

  // 5. Reflejos y Reacciones (5 ítems, máx. 15 pts)
  tendonReflexes?: number; // Reflejos tendinosos (0-3)
  armProtection?: number; // Reacción protectora de brazos (0-3)
  verticalSuspension?: number; // Suspensión vertical (0-3)
  lateralTilting?: number; // Reacciones de inclinación lateral (0-3)
  forwardParachute?: number; // Paracaídas anterior (0-3)
  armProtectionReaction?: number; // Campo legacy opcional
  reflexesAndReactionsScore?: number; // máx 15 (undefined si incompleto)
  reflexesSubtotal?: number;

  // RESUMEN GLOBAL HINE
  globalScore?: number; // 0 a 78 (undefined si incompleto)
  totalScore?: number; // Campo legacy opcional
  asymmetriesCount?: number;
  asymmetryCount?: number;
  asymmetriesNotes?: string;
  riskLevel?: string;

  // SECCIÓN 2: HITOS MOTORES (No puntuado; registro de desarrollo)
  motorHeadControl?: string;
  motorSitting?: string;
  motorVoluntaryGrasp?: string;
  motorSupineKicking?: string;
  motorRolling?: string;
  motorCrawling?: string;
  motorStanding?: string;
  motorWalking?: string;
  motorMilestones?: {
    headControl?: string;
    headControlAge?: string;
    sitting?: string;
    sittingAge?: string;
    voluntaryGrasp?: string;
    voluntaryGraspAge?: string;
    supineKicking?: string;
    supineKickingAge?: string;
    rolling?: string;
    rollingAge?: string;
    crawling?: string;
    crawlingAge?: string;
    standing?: string;
    standingAge?: string;
    walking?: string;
    walkingAge?: string;
  };

  // SECCIÓN 3: COMPORTAMIENTO (No puntuado; escala de 1 a 6)
  behaviorConsciousState?: number;
  behaviorEmotionalState?: number;
  behaviorSocialOrientation?: number;
  behavior?: {
    consciousState?: number;
    consciousStateComments?: string;
    emotionalState?: number;
    emotionalStateComments?: string;
    socialOrientation?: number;
    socialOrientationComments?: string;
  };

  observations?: string;
  clinicalObservations?: string;
}

export interface HineEvaluationRecord {
  id: string;
  patientId: string;
  evaluationDate: string;
  hine: HammersmithHINE;
  isComplete: boolean;
  answeredItems: number;
  totalScore: number | null;
  updatedAt: string;
}

export interface PsychomotorObservationKinesfera {
  // Pauta de Parámetros Psicomotores de Pilar Arnaiz
  // 1. Motricidad y Movimiento
  movementsFrequent?: string; // Balanceos, Giros, Caídas, Volteretas, Caminar, Correr, Saltar, Rodar, Subir/Trepar
  movementsQuality?: string; // Coordinados, Armónicos, Abiertos, Cerrados, Rápidos, Lentos, Circulares, Rectilíneos, Torpes, Rígidos
  bodyMobilityLevel?: string; // Todo el cuerpo, Articulaciones, Tronco, Cabeza, Brazos, Piernas, Manos y dedos
  posturesFrequent?: string; // Abierta, De pie, Acostado, Cuclillas, Sentado, De rodillas, A pata coja, En equilibrio
  toneQuality?: string; // Relajado, Elástico, Hipertónico, Hipotónico, Fluctuante, Paratonía

  // 2. El Espacio
  spaceOccupancy?: string; // Con el cuerpo, voz, mirada, objetos, construye, delimita, invade, se aísla
  spaceTrajectory?: string; // Directas, circulares, periféricas, evitación del centro
  spaceLevels?: string; // Nivel bajo (suelo), Nivel medio (sedente/cuadrupedia), Nivel alto (bipedestación/trepas)

  // 3. El Tiempo
  rhythmQuality?: string; // Regular y armónico, Acelerado e impulsivo, Lento e inhibido, Arrítmico
  activityDuration?: string; // Sostenida y profunda, Fugaz y dispersa, Rigidez / dificultad de cambio

  // 4. Los Objetos
  objectUsage?: string; // Funcional/común, Creativo/simbólico, Hábil, Impulsivo, Agresivo, Obsesivo, Difícil abandono, Estereotipado
  objectsRelationWithOthers?: string; // Comparte, Quita, Rechaza lo ofrecido, Agrede con objetos, Intercambia

  // 5. Relación con los Demás
  companionsRelation?: string; // Juega solo/aislado, En paralelo, En parejas, En pequeños grupos, Con todos, Lidera, Se somete
  adultRelation?: string; // Lo acepta, Lo busca, Lo provoca, Le agradece, Espera aprobación, Espera órdenes, Colabora, Lo ignora, Rechaza

  globalSynthesis?: string; // Conclusiones de la observación clínica libre
}

export interface SensoryProcessingMeasureSPM2 {
  // Configuración del Cuestionario
  targetAgeGroup?: 'bebes_4_9' | '10_a_30_meses' | '2_a_5_anos' | 'mayor_5_anos'; // 4-9m (Bebés), 10-30m (Niños Pequeños), 2-5a (Preescolar), >5a (Escolar)
  questionnaireType?: 'hogar' | 'escuela'; // Cuestionario para Padres (Hogar) vs Cuestionario Escolar (Aula)

  // Puntajes estándar T o brutos por dimensión
  socialParticipationScore?: number;
  socialParticipationRange?: 'Típico (40-59)' | 'Dificultades Moderadas (60-69)' | 'Disfunción Severa (70-80)';
  visionScore?: number;
  visionRange?: 'Típico (40-59)' | 'Dificultades Moderadas (60-69)' | 'Disfunción Severa (70-80)';
  hearingScore?: number;
  hearingRange?: 'Típico (40-59)' | 'Dificultades Moderadas (60-69)' | 'Disfunción Severa (70-80)';
  touchScore?: number;
  touchRange?: 'Típico (40-59)' | 'Dificultades Moderadas (60-69)' | 'Disfunción Severa (70-80)';
  tasteSmellScore?: number;
  tasteSmellRange?: 'Típico (40-59)' | 'Dificultades Moderadas (60-69)' | 'Disfunción Severa (70-80)';
  bodyAwarenessScore?: number;
  bodyAwarenessRange?: 'Típico (40-59)' | 'Dificultades Moderadas (60-69)' | 'Disfunción Severa (70-80)';
  balanceMotionScore?: number;
  balanceMotionRange?: 'Típico (40-59)' | 'Dificultades Moderadas (60-69)' | 'Disfunción Severa (70-80)';
  planningIdeasScore?: number;
  planningIdeasRange?: 'Típico (40-59)' | 'Dificultades Moderadas (60-69)' | 'Disfunción Severa (70-80)';
  totalSensoryScore?: number;
  totalSensoryRange?: 'Típico (40-59)' | 'Dificultades Moderadas (60-69)' | 'Disfunción Severa (70-80)';
  difHomeSchoolScore?: number;
  difInterpretation?: 'Sin Diferencia' | 'Diferencia Probable' | 'Diferencia Definida';
  
  // Registro Ítem por Ítem (75 preguntas exactas: clave del ítem -> 1 a 4)
  itemAnswers?: Record<number, number>; // número de pregunta (1-75) -> valor (1: N, 2: O, 3: F, 4: S)
  totalAnsweredCount?: number;

  // Modalidad de aplicación
  applicationMethod?: 'presencial' | 'enlace_padres' | 'enlace_escuela';
  questionnaireFilledDate?: string;
  respondentName?: string;
  respondentRelationship?: string;
}

export interface DaFonsecaBPM {
  // 1. Tonicidad (1-4)
  tonicityExtensibility?: number;
  tonicityPassivity?: number;
  tonicityParatonia?: number;
  tonicityDiadochokinesia?: number;
  tonicitySynkinesia?: number;
  tonicityScore?: number; // 1-4

  // 2. Equilibrio (1-4)
  equilibriumImmobility?: number;
  equilibriumStatic?: number;
  equilibriumDynamic?: number;
  equilibriumScore?: number; // 1-4

  // 3. Lateralidad (1-4)
  lateralityOcular?: number;
  lateralityAuditory?: number;
  lateralityManual?: number;
  lateralityPodal?: number;
  lateralityProfile?: 'Diestro Completo' | 'Zurdo Completo' | 'Cruzado' | 'Ambidiestro / Indefinido';
  lateralityScore?: number; // 1-4

  // 4. Noción del Cuerpo (1-4)
  bodyNotionKinesthetic?: number;
  bodyNotionRightLeft?: number;
  bodyNotionAutoimage?: number;
  bodyNotionGesturesImitation?: number;
  bodyNotionScore?: number; // 1-4

  // 5. Estructuración Espacio-Temporal (1-4)
  spatialOrientation?: number;
  spatialOrganization?: number;
  spatialRhythmStructure?: number;
  spatialTemporalScore?: number; // 1-4

  // 6. Praxia Global (1-4)
  globalPraxiaOculomanual?: number;
  globalPraxiaOculopodal?: number;
  globalPraxiaDysmetria?: number;
  globalPraxiaDissociation?: number;
  globalPraxiaScore?: number; // 1-4

  // 7. Praxia Fina (1-4)
  finePraxiaDynamicCoordination?: number;
  finePraxiaDigitalDrumming?: number;
  finePraxiaGraphomotorSpeed?: number;
  finePraxiaScore?: number; // 1-4

  totalScore?: number; // 7-28
  profileResult?: string;
  conclusions?: string;
  generalObservation?: string;
  
  // Specific factor observations and interpretations for family report
  tonicityObservations?: string;
  tonicityInterpretation?: string;
  equilibriumObservations?: string;
  equilibriumInterpretation?: string;
  lateralityObservations?: string;
  lateralityInterpretation?: string;
  bodyNotionObservations?: string;
  bodyNotionInterpretation?: string;
  spatialTemporalObservations?: string;
  spatialTemporalInterpretation?: string;
  globalPraxiaObservations?: string;
  globalPraxiaInterpretation?: string;
  finePraxiaObservations?: string;
  finePraxiaInterpretation?: string;
}

export interface PatientAnamnesis {
  id: string;
  patientId: string;
  evaluatorName: string;
  evaluationDate: string;
  ageCategory?: AnamnesisAgeCategory; // 'mayor_2_anos' | 'bebe_hasta_18_meses'
  
  // General & Family
  caregiverName: string;
  caregiverPhone: string;
  caregiverAddress?: string;
  caregiverEmail?: string;
  schoolOrCenter: string;
  educationalLevel: string;
  pieSupport: boolean;
  householdMembers?: string; // Quiénes viven en el hogar, edad y profesión
  
  // Reason for consultation & evolution
  consultationReason: string;
  problemNoticedWhen?: string;
  specialistsVisited?: string; // Pediatra, neurólogo, etc.
  previousTreatments?: string; // Tratamientos previos (ej. Teletón, kinesiología)
  familyExpectations: string;
  
  // Perinatal, Pregnancy & Birth
  pregnancyHistory?: string; // Pérdidas previas, reposo absoluto, síntomas de pérdida
  gestationalAgeWeeks: string;
  birthWeightGrams: string;
  birthLengthCm?: string;
  birthType: string;
  birthPresentation?: string; // De cabeza, en pelvis
  apgarScore: string;
  neonatalComplications: string;
  feedingType?: string; // Lactancia materna, fórmula, mixta
  colic?: string;
  sleepPattern?: string; // Despertares, horas de noche, siestas
  hipXrayScreening?: string; // Radiografía de pelvis / Ecografía de caderas (Tamizaje 3 meses GES en lactantes)
  
  // Psychomotor milestones
  headControlMonths: string;
  independentSittingMonths: string;
  crawlingMonths: string;
  standingMonths: string;
  walkingMonths?: string;
  firstWords?: string;
  firstWordsMonths?: string;
  firstPhrases?: string;
  languageDifficulties?: string;
  currentMotorStatus: string;
  
  // Emotional & behavioral patterns (especialmente > 2 años)
  followsInstructions?: string;
  isRestless?: string;
  playsAloneOrAccompanied?: string;
  bedtimeRoutine?: string;
  nightmares?: string;
  hasFears?: string;
  strangerReaction?: string;
  tantrums?: string;
  appearsSad?: string;
  
  // Interpersonal relationships
  familyRelationships?: string;
  schoolRelationships?: string;
  leisureActivities?: string;
  
  // Family antecedents (TEA, TDAH, Asperger en familiares)
  familyDiagnoses?: string;
  
  // Medical history & Medications
  medicalDiagnoses: string;
  surgeries: string;
  pharmacology: string; // Melatonina, Risperidona, magnesio, melena de león, omega 3
  assistiveDevices: string;
  allergicConditions: string;
  
  // Infant cranial measurements (bebes hasta 18 meses)
  cranialMeasurements?: CranialMeasurements;
  earlyInfantObservation?: EarlyInfantObservation;
}

export interface ClinicalEvaluations {
  id: string;
  patientId: string;
  evaluationDate: string;
  evaluatorName: string;
  
  // Functional Scales
  gmfcsLevel: 'Nivel I' | 'Nivel II' | 'Nivel III' | 'Nivel IV' | 'Nivel V' | 'No aplica';
  macsLevel: 'Nivel I' | 'Nivel II' | 'Nivel III' | 'Nivel IV' | 'Nivel V' | 'No aplica';
  eedpOrTepsiScore: string;
  
  // Muscle tone (Ashworth)
  ashworthScore: '0' | '1' | '1+' | '2' | '3' | '4';
  tonePattern: string;
  deepTendonReflexes: string;
  
  // Range of Motion (ROM)
  hipFlexionExt: string;
  kneeFlexionExt: string;
  ankleDorsiflexion: string;
  shoulderMobility: string;
  
  // Postural control & balance
  headAndTrunkControl: string;
  rightingReactions: string;
  protectiveResponses: string;
  balanceSittingAndStanding: string;
  transferAbility: string;
  gaitObservation: string;
  
  // Sensory processing
  sensoryProfile: string;
  
  // Decision Tree Flags
  patientAgeCategory?: 'menor_2_anos' | 'mayor_2_anos';
  followsCommands?: boolean; // ¿El niño recibe / sigue órdenes?
  
  // Real clinical evaluation protocols:
  hineExam?: HammersmithHINE; // Para < 2 años
  psychomotorObservation?: PsychomotorObservationKinesfera; // Para >= 2 años si NO recibe órdenes (Pilar Arnaiz)
  criticalCommunication?: CriticalCommunicationSkills; // Para >= 2 años si NO recibe órdenes (Habilidades de Comunicación Críticas)
  daFonsecaBpm?: DaFonsecaBPM; // Para >= 2 años si SÍ recibe órdenes
  spmSensoryMeasure?: SensoryProcessingMeasureSPM2; // Perfil sensorial (presencial o link padres/escuela)
  
  // Clinical conclusions
  cifCodes?: string[]; // Códigos específicos CIF OMS (ej. b730, b760, d450, d410, e115, etc.)
  functionalDiagnosisCIF: string;
  therapeuticGoalsShortTerm: string;
  therapeuticGoalsLongTerm: string;
  treatmentPlan: string;
  homeAndSchoolRecommendations?: string;
  homeRecommendations?: string; // Recomendaciones específicas para el hogar
  schoolRecommendations?: string; // Recomendaciones específicas para jardín/escuela si > 3 años
  
  // Family-friendly structured report fields (Kinesfera format)
  interventionGoals?: string[]; // Objetivos de intervención terapéutica
  sensoryProfileAnalysis?: string; // Análisis amigable del perfil sensorial para la familia
  initialConclusions?: string; // Conclusiones iniciales estructuradas
  functionalManifestations?: string[]; // Manifestaciones funcionales en aula y hogar (1 a 6)
  prognosis?: string; // Pronóstico y justificación terapéutica
  interventionNeeds?: string[]; // Áreas prioritarias de intervención kinésica
  // Relación editable entre lo que informa la familia y lo observado en evaluación
  familyObservationRelation?: FamilyObservationRelationSection;
}

export interface FamilyObservationComparisonRow {
  area: string;
  familyReportSummary: string;
  clinicalObservationSummary: string;
  status: 'Coincide' | 'Difiere' | 'Sin datos para comparar';
  interpretationNote: string;
}

export interface FamilyObservationRelationSection {
  overallStatus: 'Coincide' | 'Difiere' | 'Sin datos para comparar';
  rows: FamilyObservationComparisonRow[];
  plainLanguageExplanation: string;
  interventionSynthesis: string;
  updatedAt?: string;
}

export interface ComprehensiveReport {
  id: string;
  patientId: string;
  patientName: string;
  patientRut: string;
  patientBirthDate: string;
  medicalRecordNumber: string;
  professionalName: string;
  professionalSpecialty: string;
  professionalRegistry: string;
  institution: string;
  dateGenerated: string;
  anamnesis: PatientAnamnesis;
  evaluations: ClinicalEvaluations;
  clinicalSummary: string;
  planAndFollowUp: string;
  
  // Optional family report overrides
  interventionGoals?: string[];
  sensoryProfileAnalysis?: string;
  initialConclusions?: string;
  functionalManifestations?: string[];
  prognosis?: string;
  familyObservationRelation?: FamilyObservationRelationSection;
}

export interface WeeklyHomePracticePackage {
  id: string;
  patientId: string;
  weekNumber: number;
  weekLabel: string; // ej. "Semana 1", "Semana 2", etc.
  startDate: string;
  endDate: string;
  generatedDate: string;
  caregiverName: string;
  caregiverPhone: string;
  childName: string;
  childAgeText: string;
  isOlderThanThree: boolean;
  diagnosis: string;
  primaryWeeklyGoal: string;
  latestSessionProgressHighlight: string;
  activities: {
    id: string;
    dayLabel?: string; // "Lunes a Miércoles", "Diario", etc.
    title: string;
    description: string;
    durationMinutes: number;
    recommendedFrequency: string; // "2 veces al día", "1 vez al día", etc.
    sensoryOrMotorFocus: string;
    homeMaterialsNeeded: string; // "Cojines del sillón", "Pelota", etc.
  }[];
  schoolRecommendations?: string; // Solo si > 3 años
  homeEnvironmentTips: string[];
  kinesiologistNotes: string;
  whatsappFormattedMessage: string;
}

// ============================================================================
// MARKETING, CRM Y CRECIMIENTO DEL NEGOCIO (KINESFERA / NEUROXION)
// ============================================================================

export type ReferralStatus = 
  | 'Vigente / Alianza Activa' 
  | 'Solo recibe secretaria' 
  | 'Contacto Establecido' 
  | 'Prospecto Frío' 
  | 'No hay nadie / Reprogramar';

export interface MarketingReferralContact {
  id: string;
  name: string;
  specialty: string; // Pediatra, Neuróloga, Fonoaudiólogo, Psicóloga, etc.
  institutionOrAddress: string;
  zone: string;
  status: ReferralStatus;
  lastInteractionDate?: string;
  nextStep: string; // "Llevar más flyers", "Visita de presentación", "Envío de info clínica", etc.
  notes?: string;
  patientsReferredCount?: number;
}

export type DigitalChannel = 
  | 'WhatsApp' 
  | 'Instagram' 
  | 'Recomendación / Boca a Boca' 
  | 'Convenio Escolar' 
  | 'Sitio Web / Google' 
  | 'Flayer';

export type InquiryProcessStatus = 
  | 'Primer Contacto' 
  | 'Evaluación Agendada' 
  | 'En Espera / Seguimiento' 
  | 'En Tratamiento Activo' 
  | 'Pack de Sesiones Pagado'
  | 'Alta Terapéutica' 
  | 'No Interesado / Inactivo';

export interface DigitalInquiryCRM {
  id: string;
  contactDate: string;
  caregiverName: string;
  patientName: string;
  phone: string;
  channel: DigitalChannel;
  reason: string; // Estimulación Temprana, Plagiocefalia, Tortícolis, Respiratorio, etc.
  status: InquiryProcessStatus;
  scheduledDate?: string;
  sessionOrPackValue?: number;
  referredBy?: string; // Dr. Rojas, Dra. Edith, etc.
  notes?: string;
}

export type BusinessTaskArea = 
  | 'Gestión / Admin' 
  | 'Marketing Digital' 
  | 'Clínica / Atención' 
  | 'Proyectos / Redes' 
  | 'Finanzas';

export type BusinessTaskPriority = 'Alta' | 'Media' | 'Baja';
export type BusinessTaskStatus = 'Pendiente' | 'En Proceso' | 'Completada' | 'Cancelada';

export interface MarketingBusinessTask {
  id: string; // TK-001, etc.
  description: string;
  area: BusinessTaskArea;
  responsible: string; // Aldo, Asesor, etc.
  priority: BusinessTaskPriority;
  startDate: string;
  dueDate: string;
  status: BusinessTaskStatus;
  progressPercent: number; // 0-100%
  weekPhase?: 'Semana 1' | 'Semana 2' | 'Semana 3' | 'Semana 4' | 'General';
  notes?: string;
}

export interface Month1MarketingGoals {
  activePatientsTargetMin: number; // 6
  activePatientsTargetMax: number; // 8
  exPatientsFollowUpTargetPercent: number; // 100%
  referrersTargetContacted: number; // 10
  referrersTargetResponse: number; // 5
  referrersTargetActive: number; // 2
  publishedPostsTarget: number; // 12 (3/semana: lun, mié, vie)
  digitalInquiriesTargetMin: number; // 10
  digitalInquiriesTargetMax: number; // 20
  scheduledEvaluationsTargetMin: number; // 6
  scheduledEvaluationsTargetMax: number; // 10
  groupServiceProtocolReady: boolean;
}

export interface SessionPackageOffering {
  id: string;
  name: string;
  badge?: string;
  sessionCount: number;
  totalPriceCLP: number;
  pricePerSessionCLP: number;
  discountOrBonus: string;
  idealFor: string;
  includesHomeGuide: boolean;
  includesReevaluation: boolean;
  active: boolean;
}

export type ContentFormat = 'Reel' | 'Carrusel' | 'Post foto';
export type ContentCategoryType = 'Me Content' | 'You Content' | 'Conversión' | 'Referidos Médicos' | 'CTA Directo';

export interface ContentPlanPost {
  id: string;
  monthId: string; // 'mes_1_julio' | 'mes_2_agosto' | 'mes_3_noviembre' | string
  postNumber: number; // 1-12
  weekDay: string; // 'S1 – Lunes', 'S1 – Miércoles', etc.
  format: ContentFormat;
  topic: string;
  type: ContentCategoryType;
  hookVariants: string[];
  hookScript: string;
  needScript: string;
  valuePoints: string[];
  ctaScript: string;
  caption: string;
  hashtags: string[];
  productionNotes: string[];
  carouselSlides?: { slideNumber: number; title: string; bullets: string[] }[];
  dataDrivenReason: string; // Por qué funciona según datos de pacientes y nicho externo
  status?: 'Planificado' | 'Grabado' | 'Publicado';
}

export interface MonthlyContentPlan {
  id: string;
  monthKey: string;
  monthTitle: string; // e.g. "Noviembre 2026", "Mes 1 (Julio)", "Mes 2 (Agosto)"
  phase: string;
  objective: string;
  postsCount: number;
  nicheAnalysisSummary: {
    clinicDataFindings: string;
    patientTrends: string;
    seasonalNicheContext: string;
    bestFormatsRecommended: string;
  };
  posts: ContentPlanPost[];
}

// ============================================================================
// BIBLIOTECA INSTITUCIONAL & DOCUMENTOS DE REFERENCIA
// ============================================================================
export type LibraryFileScope = 'negocio' | 'paciente';
export type LibraryFileCategory = 
  | 'comunicacion_critica' 
  | 'evaluacion_spm' 
  | 'clinico_general' 
  | 'marketing' 
  | 'protocolo' 
  | 'otro';

export interface LibraryFileDocument {
  id: string;
  name: string;
  fileName: string;
  fileType: 'pdf' | 'doc' | 'docx' | 'xls' | 'xlsx' | 'image' | 'other';
  scope: LibraryFileScope;
  patientId?: string; // Si está asociado a un paciente específico
  patientName?: string;
  category: LibraryFileCategory;
  downloadUrl: string;
  storagePath?: string;
  fileSizeBytes: number;
  uploadedAt: string;
  uploadedBy?: string;
  // Resumen breve y datos clave para usar como contexto sin gastar tokens excesivos
  summary: string;
  keyPoints: string[];
  isChecklistActive?: boolean; // Marca si es la lista de control activa para CAA/Comunicación
  checklistItems?: {
    id: string;
    skillName: string;
    description: string;
    instructionsCheck?: boolean; // Indica si evalúa seguimiento de instrucciones
  }[];
}

// ============================================================================
// EVALUACIONES SPM POR RANGO DE EDAD
// ============================================================================
export type SPMAgeCategory = 
  | 'bebes_4_9' 
  | 'toddler_10_30' 
  | 'preescolar_2_5' 
  | 'escolar_5_12' 
  | 'adolescente_adulto';

export interface SPMScaleScore {
  raw: number;
  tScore: number;
  percentile?: number;
  range: 'Típico (40-59)' | 'Dificultades Moderadas (60-69)' | 'Dificultades Severas (≥ 70)';
  interpretation: string;
}

export interface SPMEvaluationRecord {
  id: string;
  patientId: string;
  patientName: string;
  patientBirthDate?: string;
  ageMonths: number;
  ageCategory: SPMAgeCategory;
  formTitle: string; // e.g. "SPM-2 Bebés (4-9 meses)", "SPM-2 Niños Pequeños (10-30 meses)"
  formContext: 'Hogar / Padres' | 'Escuela / Aula' | 'Autoinforme';
  evaluationDate: string;
  evaluatorName: string;
  evaluatorRole: string;
  includeInReport: boolean;
  notes?: string;
  updatedAt?: string;
  responses: Record<number, number>; // ítem 1..80, valor 1..4 (Nunca..Siempre)
  scales: {
    vis?: SPMScaleScore | null; // Visión
    hea?: SPMScaleScore | null; // Audición / Oído
    tou?: SPMScaleScore | null; // Tacto
    ts?: SPMScaleScore | null;  // Gusto y Olfato
    bod?: SPMScaleScore | null; // Conciencia Corporal
    bal?: SPMScaleScore | null; // Equilibrio y Movimiento
    st?: SPMScaleScore | null;  // Total Sensorial
    pln?: SPMScaleScore | null; // Planificación e Ideas / Praxis
    soc?: SPMScaleScore | null; // Participación Social
  };
}

// ============================================================================
// LISTA DE CONTROL DE HABILIDADES DE COMUNICACIÓN CRÍTICAS (RESUMEN INFORME)
// ============================================================================
export interface CommunicationChecklistItemEvaluation {
  id: string;
  skillName: string;
  statusInitial: 'si' | 'en_proceso' | 'no';
  statusFinal?: 'si' | 'en_proceso' | 'no';
  observations?: string;
  isInstructionFollowing?: boolean;
}

export interface PatientCommunicationEvaluation {
  id: string;
  patientId: string;
  sourceFileId?: string; // Documento de origen en la Biblioteca
  sourceFileName?: string;
  updatedAt: string;
  evaluatorName: string;
  hasInstructionFollowLimitation: boolean; // Flag para activar objetivo automático
  items: CommunicationChecklistItemEvaluation[];
}

// ============================================================================
// TALLERES DE PSICOMOTRICIDAD
// ============================================================================

export type WorkshopGroupStatus = 'activo' | 'finalizado' | 'archivado';

export interface PsychomotorWorkshopGroup {
  id: string;
  userId: string;
  name: string;
  minAgeMonths: number;
  maxAgeMonths: number;
  ageRangeLabel: string; // ej: "3 a 5 años"
  dayAndTime: string;    // ej: "Miércoles y Viernes 16:30 - 17:30"
  location: string;      // ej: "Sala Psicomotriz Kinesfera Copiapó"
  leadProfessional: string; // ej: "Klgo. Aldo Olivares Araya"
  maxCapacity: number;   // cupo máximo, ej: 8
  startDate: string;     // YYYY-MM-DD
  endDate: string;       // YYYY-MM-DD
  status: WorkshopGroupStatus;
  objectiveSummary?: string;
  createdAt: string;
  updatedAt: string;
}

export type WorkshopPaymentStatus = 'Pagado' | 'Pendiente';
export type WorkshopPaymentMethod = 'Particular' | 'Transferencia' | 'Efectivo' | 'Tarjeta / Débito' | 'Fonasa';

export interface ParentalConsent {
  granted: boolean;
  grantedBy: string; // Nombre y parentesco de quien dio el consentimiento
  consentDate: string; // Fecha en que se otorgó (DD-MM-YYYY o YYYY-MM-DD)
  rutOrId?: string;
  notes?: string;
}

export interface PsychomotorParticipant {
  id: string;
  userId: string;
  groupId: string;
  patientId?: string; // Vinculación con paciente existente para no duplicar datos
  firstName: string;
  lastName: string;
  birthDate: string;  // YYYY-MM-DD o DD-MM-YYYY
  caregiverName: string;
  caregiverPhone: string;
  caregiverEmail?: string;
  caregiverAddress?: string;
  enrollmentDate: string;
  consent: ParentalConsent;
  // Pagos del Taller
  paymentStatus: WorkshopPaymentStatus;
  paymentAmount: number; // Monto mensual o total
  paymentMethod: WorkshopPaymentMethod;
  paymentDate?: string;
  paymentNotes?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

// 7 Áreas clínicas evaluadas en escala simple de 1 a 4
export type PsychomotorAreaKey = 
  | 'movimiento'
  | 'posturaYTono'
  | 'relacionConObjetos'
  | 'espacioYTiempo'
  | 'relacionConElOtro'
  | 'lenguajeYComunicacion'
  | 'seguimientoDeInstrucciones';

export interface PsychomotorEvaluationAreaScore {
  key: PsychomotorAreaKey;
  label: string;
  score: number; // 1 = Dificultad severa / No observado, 2 = Con apoyo constante / En proceso inicial, 3 = Mayormente autónomo / Emergente, 4 = Consolidado / Óptimo
  notes?: string;
}

export interface PsychomotorParticipantEvaluation {
  id: string;
  userId: string;
  groupId: string;
  participantId: string;
  type: 'inicial' | 'final';
  evaluationDate: string;
  chronologicalAgeText: string;
  evaluatorName: string;
  scores: Record<PsychomotorAreaKey, PsychomotorEvaluationAreaScore>;
  generalObservations: string;
  hasInstructionFollowLimitation: boolean; // Si seguimientoDeInstrucciones <= 2 o anamnesis indica "no"
  recommendedGoals: string[];
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// ANAMNESIS BREVE DE TALLERES (5-8 MIN, PREVIA A LA ESCALA INICIAL)
// ============================================================================

export type MilestonePaceOption = 'dentro_esperado' | 'mas_tarde' | 'no_sabe';
export type WorkshopTriState = 'si' | 'a_veces' | 'no' | 'no_sabe';
export type WorkshopInstructionFollowOption = 'si' | 'a_veces' | 'no';
export type WorkshopYesNoOption = 'si' | 'no';
export type WorkshopSocialPlayOption = 'solo' | 'con_otros_ninos' | 'con_adultos' | 'mixto';
export type WorkshopCommunicationMode = 'gestos' | 'palabras' | 'frases' | 'mixto';
export type WorkshopPregnancyOption = 'termino' | 'prematuro' | 'no_sabe';

export interface PsychomotorBriefAnamnesis {
  id: string;
  userId: string;
  groupId: string;
  participantId: string;
  evaluationDate: string; // YYYY-MM-DD
  evaluatorName: string;
  filledBy: 'Apoderado' | 'Profesional';

  // a) Datos del niño y la familia
  childFullName: string;
  birthDate: string;
  chronologicalAgeText: string;
  caregiverName: string;
  caregiverPhone: string;
  caregiverEmail?: string;
  caregiverAddress?: string;
  livesWith: string;
  attendsSchoolOrKindergarten: WorkshopYesNoOption;
  schoolOrGrade?: string;

  // b) Desarrollo y salud
  pregnancyAndBirth: WorkshopPregnancyOption;
  gestationalWeeks?: string;
  milestones: {
    sitting: MilestonePaceOption;
    crawling: MilestonePaceOption;
    walking: MilestonePaceOption;
    firstWords: MilestonePaceOption;
  };
  diagnoses: string;
  allergies: string;
  medications: string;
  currentTherapies: string;
  relevantSurgeriesOrIllnesses: string;

  // c) Movimiento y juego
  motorSkills: {
    runs: WorkshopTriState;
    jumps: WorkshopTriState;
    climbsStairs: WorkshopTriState;
    ridesTricycleOrBike: WorkshopTriState;
    catchesOrThrowsBall: WorkshopTriState;
  };
  favoritePlay: string;
  enjoyedActivities: string;
  avoidedActivities: string;
  socialPlayPattern: WorkshopSocialPlayOption;

  // d) Comunicación y conducta
  followsSimpleInstructions: WorkshopInstructionFollowOption;
  followsTwoStepInstructions: WorkshopInstructionFollowOption;
  communicationMode: WorkshopCommunicationMode;
  sensoryReactions: {
    noises: string;
    textures: string;
    routineChanges: string;
    parentSeparation: string;
  };
  sleepDifficulties: WorkshopYesNoOption;
  sleepComment?: string;
  feedingDifficulties: WorkshopYesNoOption;
  feedingComment?: string;

  // e) Expectativas de la familia
  expectedGoalFromWorkshop: string;
  mainConcernOrImprovement: string;

  // f) Consentimiento del apoderado (obligatorio antes de guardar datos clínicos)
  consent: ParentalConsent;

  observations?: string;
  autoFollowInstructionsGoalAdded?: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// INFORME BREVE PARA FAMILIAS (1 PÁGINA) EN TALLERES DE PSICOMOTRICIDAD
// ============================================================================

export type WorkshopTrafficLightColor = 'verde' | 'amarillo' | 'rojo';

export interface WorkshopFamilyAreaItem {
  key: PsychomotorAreaKey;
  label: string;
  score: number; // 1 a 4
  trafficLight: WorkshopTrafficLightColor;
  levelLabel: string;
  note?: string;
}

export interface PsychomotorFamilyReport {
  id: string;
  userId: string;
  groupId: string;
  participantId: string;
  sourceEvalId: string;
  sourceAnamnesisId?: string;
  reportDate: string; // YYYY-MM-DD
  childName: string;
  childBirthDate: string;
  chronologicalAgeText: string;
  workshopName: string;
  workshopSchedule: string;
  workshopLocation: string;
  professionalName: string;
  professionalSpecialty?: string;
  professionalRegistry?: string;
  loQueObservamos: string; // 3 a 5 líneas en lenguaje cercano
  fortalezas: string[]; // 2 a 3
  areasAPotenciar: WorkshopFamilyAreaItem[]; // 2 a 3 con semáforo
  objetivosTaller: string[];
  recomendacionesHogar: string[]; // Máximo 3, concretas y basadas en juego
  areaChartScores: WorkshopFamilyAreaItem[]; // 7 áreas evaluadas
  chartExplanation: string;
  preferredChartType?: 'bar' | 'radar';
  attendancePercent?: number;
  createdAt: string;
  updatedAt: string;
}

export type AttendanceStatus = 'presente' | 'ausente' | 'justificado';

export interface SessionParticipantRecord {
  participantId: string;
  attendance: AttendanceStatus;
  observation?: string;
  // Puntuación rápida por sesión si se evalúa
  sessionScore?: number; // 1 a 4 opcional para ver evolución continua
}

export interface PsychomotorWorkshopSession {
  id: string;
  userId: string;
  groupId: string;
  sessionNumber: number;
  date: string;
  topicOrActivity: string; // tema o actividad planificada
  mode?: ProgressNoteMode;
  workedGoals?: string[];
  guidedSession?: GuidedSessionData;
  generalNotes?: string;
  participants: SessionParticipantRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface AggregatedWorkshopMarketingPayload {
  groupId: string;
  groupName: string;
  averageAgeMonths: number;
  averageAgeYearsText: string;
  participantCount: number;
  topProgressAreas: string[];
  successfulActivities: string[];
  averageAttendancePercent: number;
  generatedDate: string;
}

// ============================================================================
// INFORME DE PROGRESO PERIÓDICO & PAUTA SEMANAL ADAPTATIVA (KINESFERA)
// ============================================================================

export type ProgressOutcomeStatus = 'mejora' | 'igual' | 'retroceso';
export type ProgressDirectionArrow = 'up' | 'down' | 'equal';

export interface ProgressMetricRow {
  id: string;
  domain: 'craneal' | 'cervical' | 'psicomotriz' | 'hine' | 'spm';
  metricLabel: string;
  unit?: string;
  initialValue: string;
  previousValue: string;
  currentValue: string;
  changeLabel: string;
  direction: ProgressDirectionArrow;
  clinicalOutcome: ProgressOutcomeStatus;
  notes?: string;
}

export interface ProgressChartPoint {
  label: string;
  initialNumeric: number | null;
  previousNumeric?: number | null;
  currentNumeric: number | null;
}

export interface ProgressChartSeries {
  id: string;
  title: string;
  chartType: 'line' | 'bar';
  unit: string;
  higherIsBetter: boolean;
  points: ProgressChartPoint[];
  parentExplanation: string;
}

export type GoalAchievementStatus =
  | 'Logrado'
  | 'En progreso'
  | 'Sin cambios'
  | 'Retroceso'
  | 'Sin datos suficientes';

export interface ProgressGoalAnalysis {
  id: string;
  goalText: string;
  source: 'Informe Inicial' | 'Evaluación Corto Plazo' | 'Evaluación Largo Plazo' | 'Sesiones';
  status: GoalAchievementStatus;
  evidenceFromNotes: string;
  sessionDatesMatched: string[];
  whatRemains: string;
}

export interface SessionPatternInsights {
  sustainedProgress: string[];
  stagnations: string[];
  regressions: string[];
  unworkedAreas: string[];
}

export interface AreaComparisonStatus {
  domainKey: 'craneal' | 'cervical' | 'psicomotriz' | 'hine' | 'spm';
  domainLabel: string;
  comparable: boolean;
  initialDate?: string;
  currentDate?: string;
  detail: string;
}

export interface ProgressReportNarrative {
  resumenGeneral?: string;
  logros: string;
  aspectosPorTrabajar: string;
  objetivosProximoPeriodo: string;
  ajustesAlPlan?: string;
  recomendacionesHogar?: string;
  observacionesAdicionales?: string;
}

export interface ProgressReportRecord {
  id: string;
  userId?: string;
  patientId: string;
  patientName: string;
  patientRut: string;
  patientBirthDate?: string;
  medicalRecordNumber?: string;
  diagnosis?: string;
  createdDate: string; // YYYY-MM-DD
  periodStartDate?: string; // Fecha evaluación inicial o último informe de progreso
  periodEndDate?: string; // Fecha corte actual
  previousReportId?: string;
  previousReportDate?: string;
  initialEvaluationDate?: string;
  initialInterventionPlan?: string;
  sessionsCompleted: number;
  totalSessionsAllTime?: number;
  scheduledTargetSessions?: number;
  attendancePercent: number;
  configuredIntervalSessions: number;
  goalAnalyses?: ProgressGoalAnalysis[];
  sessionPatterns?: SessionPatternInsights;
  areaComparisonStatuses?: AreaComparisonStatus[];
  tables: ProgressMetricRow[];
  charts: ProgressChartSeries[]; // Máximo 4 gráficos
  narrative: ProgressReportNarrative;
  professionalName: string;
  professionalSpecialty?: string;
  professionalRegistry?: string;
  institution?: string;
  updatedAt?: string;
}

export interface AdaptiveWeeklyActivity {
  id: string;
  area: string;
  dayLabel?: string;
  title: string;
  description: string;
  durationMinutes: number;
  recommendedFrequency: string;
  motorFocus: string;
  homeMaterialsNeeded: string;
  adaptationStatus: SessionPerformanceRating;
  adaptationReason: string;
}

export interface AdaptiveWeeklyPlanRecord {
  id: string;
  userId?: string;
  patientId: string;
  sourceProgressNoteId?: string;
  sourceSessionDate?: string;
  generatedDate: string; // YYYY-MM-DD
  weekNumber: number;
  childName: string;
  childAgeText: string;
  diagnosis?: string;
  followsCommands?: boolean;
  primaryWeeklyGoal: string;
  workedGoals: string[];
  areaOutcomes: SessionAreaOutcome[];
  sessionObservations?: string;
  activities: AdaptiveWeeklyActivity[]; // Máximo 5 actividades con materiales caseros
  schoolRecommendations?: string;
  homeEnvironmentTips: string[];
  kinesiologistNotes: string;
  whatsappFormattedMessage: string;
  updatedAt?: string;
}

// ============================================================================
// GENERADOR DE CUENTOS PARA RELAJACIÓN (FASE 4 DE PSICOMOTRICIDAD)
// ============================================================================

export type RelaxationStoryScope = 'individual' | 'grupal';
export type RelaxationStoryDuration = 'corto' | 'medio';
export type RelaxationStoryLanguageLevel = 'inicial' | 'simple' | 'expresivo';

export interface RelaxationStoryRecord {
  id: string;
  userId: string;
  scope: RelaxationStoryScope;
  patientId?: string;
  groupId?: string;
  targetLabel: string;
  sourceSessionId?: string;
  sourceSessionDate?: string;
  customTopicUsed?: string;
  characterMode: 'ficticio' | 'primer_nombre';
  characterDisplayName: string;
  ageReferenceText: string;
  duration: RelaxationStoryDuration;
  languageLevel: RelaxationStoryLanguageLevel;
  readAloudMode: boolean;
  title: string;
  storyText: string;
  wordCount: number;
  breathingClosingCue?: string;
  createdDate: string; // YYYY-MM-DD
  generatedWithoutAI?: boolean;
  pendingGeneration?: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// PLANIFICACIÓN MENSUAL AUTOMÁTICA DE CONTENIDOS (MARKETING CON BÚSQUEDA WEB)
// ============================================================================

export interface AutoMonthlyContentPiece {
  id: string;
  weekLabel?: string;
  dayAndChannel?: string;
  channel?: string;
  title: string;
  objective: string;
  format: string;
  suggestedText: string;
  audience: string;
  basedOnSource?: string;
  backingMetric?: string;
  status?: 'Planificado' | 'Editado' | 'Publicado';
}

export interface AutoMonthlyWebSource {
  title: string;
  url: string;
}

export interface AutoMonthlyContentPlan {
  id: string; // e.g. "2026-12"
  userId: string;
  monthKey: string; // YYYY-MM
  monthLabel: string;
  generatedDate: string; // YYYY-MM-DD
  generationMode: 'automatico' | 'regenerado';
  monthSummary: string;
  seasonalAndTrendInsights: { insight: string; sourceHint?: string }[];
  competitorGapAnalysis: { observation: string; kinesferaDifferentiator: string }[];
  weeklyCalendar: AutoMonthlyContentPiece[];
  educationalFamilyThemes: AutoMonthlyContentPiece[];
  seasonalWorkshopIdeas: AutoMonthlyContentPiece[];
  videoReelIdeas: AutoMonthlyContentPiece[];
  acquisitionMessages: AutoMonthlyContentPiece[];
  anonymousAchievementPosts: AutoMonthlyContentPiece[];
  webSources: AutoMonthlyWebSource[];
  libraryDocsUsed: string[];
  priorMonthsAvoided: string[];
  customNotes?: string;
  generatedWithoutAI?: boolean;
  pendingGeneration?: boolean;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// REUNIONES CON LA ESCUELA (ACTA, COMPROMISOS E INFORMES PRIVADOS)
// ============================================================================

export type SchoolCommitmentResponsible = 'escuela' | 'familia' | 'kinesiólogo';
export type SchoolCommitmentStatus = 'pendiente' | 'en_proceso' | 'cumplido';

export interface SchoolMeetingParticipant {
  id: string;
  name: string;
  role: string;
  rut: string;
  phone: string;
  signatureDataUrl?: string;
}

export interface SchoolMeetingCommitment {
  id: string;
  description: string;
  responsible: SchoolCommitmentResponsible;
  dueDate: string; // YYYY-MM-DD
  status: SchoolCommitmentStatus;
}

export interface SchoolMeetingMotives {
  sensoryProfileDelivery: boolean;
  classroomApproachStrategies: boolean;
  schoolInclusionStrategies: boolean;
  otherMotiveChecked: boolean;
  otherMotiveText: string;
}

export interface SchoolGuardianAuthorization {
  authorized: boolean;
  authorizedBy: string;
  relationship: string;
  authorizationDate: string;
  scopeNote?: string;
}

export interface SchoolSuggestedStrategyItem {
  strategyText: string;
  sourceCitation: string;
}

export interface SchoolMeetingRecord {
  id: string;
  userId: string;
  patientId: string;
  patientName: string;
  schoolName: string;
  meetingDate: string; // YYYY-MM-DD
  participants: SchoolMeetingParticipant[];
  signedActaAttachmentDataUrl?: string;
  signedActaAttachmentName?: string;
  motives: SchoolMeetingMotives;
  problemDescription: string;
  schoolStrengths: string;
  teacherStrategiesUsed: string;
  agreements: string[];
  commitments: SchoolMeetingCommitment[];
  includeInFamilyReport: boolean;
  guardianAuthorization: SchoolGuardianAuthorization;
  generatedReportText?: string;
  generatedReportDate?: string;
  generatedFollowUpReportText?: string;
  suggestedStrategiesUsed?: SchoolSuggestedStrategyItem[];
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// EVOLUCIÓN POR OBJETIVOS MEDIBLES (PARTE B)
// ============================================================================

export type GoalTrackingIndicatorType =
  | 'hine_section'
  | 'hine_item'
  | 'motor_milestone'
  | 'psychomotor_area'
  | 'progress_note';

export type GoalAreaCategory =
  | 'Tono muscular'
  | 'Movimiento'
  | 'Simetría'
  | 'Control cefálico'
  | 'Postura'
  | 'Reflejos y reacciones'
  | 'Pares craneales'
  | 'Seguimiento de instrucciones'
  | 'Juego y representación'
  | 'Comunicación'
  | 'Equilibrio y espacio-tiempo'
  | 'Otro';

export interface MeasurableGoalRecord {
  id: string;
  userId: string;
  patientId: string;
  text: string;
  area: GoalAreaCategory | string;
  trackingIndicatorType: GoalTrackingIndicatorType;
  linkedHineSectionKeys?: string[];
  linkedHineItemKeys?: string[];
  linkedMilestoneKey?: string;
  linkedPsychomotorArea?: string;
  source?: 'informe_inicial' | 'manual';
  statusOverride?: GoalAchievementStatus | null;
  statusOverrideNote?: string;
  statusOverrideDate?: string;
  active?: boolean;
  createdDate: string; // YYYY-MM-DD
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// AGENDA MÍNIMA Y "SESIÓN DE HOY" (PARTE C)
// ============================================================================

export type ScheduleSessionStatus =
  | 'programada'
  | 'en_curso'
  | 'realizada'
  | 'reprogramada'
  | 'cancelada';

export interface ScheduleEntry {
  id: string;
  userId: string;
  targetType: 'paciente' | 'taller';
  patientId?: string;
  groupId?: string;
  targetName: string;
  dayOfWeek: number; // 0=Dom, 1=Lun, ..., 6=Sab
  specificDate?: string; // YYYY-MM-DD opcional para sesiones puntuales
  time: string; // HH:MM
  durationMinutes: number;
  weeklyFrequency: number; // sesiones por semana
  sessionStatus: ScheduleSessionStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type PsychomotorPhaseKey =
  | 'circulo'
  | 'juego'
  | 'representacion'
  | 'relajacion'
  | 'ordenar';

export interface SessionProposalGoalItem {
  goalId?: string;
  goalText: string;
  area?: string;
  status: GoalAchievementStatus;
  priorityLabel: 'Prioridad alta' | 'Continuidad' | 'Mantención breve';
}

export interface SessionProposalActivity {
  id: string;
  phase: PsychomotorPhaseKey;
  phaseLabel: string;
  title: string;
  description: string;
  materials: string;
  durationMinutes: number;
  source: string; // Biblioteca, Banco base, Ajuste por desempeño, IA
}

export interface SessionProposalComplexityAdjustment {
  direction: 'sube' | 'variacion' | 'simplifica' | 'mantiene';
  label: string;
  reason: string;
}

export interface SessionProposalRecord {
  id: string;
  userId: string;
  scheduleEntryId?: string;
  date: string; // YYYY-MM-DD
  targetType: 'paciente' | 'taller';
  patientId?: string;
  groupId?: string;
  targetName: string;
  lastSessionSummary: string;
  prioritizedGoals: SessionProposalGoalItem[];
  complexityAdjustment: SessionProposalComplexityAdjustment;
  activitiesByPhase: SessionProposalActivity[];
  suggestedStoryId?: string;
  suggestedStoryTitle?: string;
  groupAdaptations?: string[];
  enrichedWithAI?: boolean;
  status: 'activa' | 'editada' | 'descartada';
  clinicianNotes?: string;
  createdAt: string;
  updatedAt: string;
}
