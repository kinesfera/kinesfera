import { 
  collection, 
  doc, 
  getDocs, 
  setDoc, 
  deleteDoc 
} from 'firebase/firestore';
import { db, auth } from './firebase';
import { 
  SPMEvaluationRecord, 
  SPMAgeCategory, 
  SPMScaleScore 
} from '../types';
import { sanitizeForFirestore, sanitizeDocId, reportFirebaseErrorToUI } from './firebaseClinicalService';
import { SPMNormFormKey, SPMNormScaleKey } from '../data/spmNormativeTables';
import { scoreSingleSPMScaleRaw, resolveSPMNormKey } from '../utils/spmScoringHelper';

const LOCAL_STORAGE_SPM_KEY = 'kinesfera_spm_evaluations_v1';

/**
 * Determine SPM-2 Age Category based on age in months
 */
export function determineSPMFormByAge(ageMonths: number): {
  category: SPMAgeCategory;
  formTitle: string;
  recommendedEvaluator: string;
} {
  if (ageMonths < 10) {
    return {
      category: 'bebes_4_9',
      formTitle: 'SPM-2 Bebés (4 a 9 meses)',
      recommendedEvaluator: 'Padres / Cuidador principal'
    };
  } else if (ageMonths <= 30) {
    return {
      category: 'toddler_10_30',
      formTitle: 'SPM-2 Niños Pequeños (10 a 30 meses)',
      recommendedEvaluator: 'Padres / Cuidador principal'
    };
  } else if (ageMonths <= 60) {
    return {
      category: 'preescolar_2_5',
      formTitle: 'SPM-Preescolar (2 a 5 años)',
      recommendedEvaluator: 'Padres (Hogar) o Educadora (Jardín)'
    };
  } else if (ageMonths <= 144) {
    return {
      category: 'escolar_5_12',
      formTitle: 'SPM Escolar (5 a 12 años)',
      recommendedEvaluator: 'Padres (Hogar) o Profesor Jefe / PIE (Escuela)'
    };
  } else {
    return {
      category: 'adolescente_adulto',
      formTitle: 'SPM-2 Adolescente / Adulto',
      recommendedEvaluator: 'Autoinforme o Padres'
    };
  }
}

/**
 * Convert raw score to exact T-score and clinical range using official WPS SPM / SPM-2 normative tables
 */
export function calculateSPMScaleScore(
  raw: number,
  formKeyOrMaxRaw: SPMNormFormKey | number = 'escolar_hogar_5_12',
  scaleKey: SPMNormScaleKey = 'VIS'
): SPMScaleScore | null {
  const formKey: SPMNormFormKey =
    typeof formKeyOrMaxRaw === 'string'
      ? formKeyOrMaxRaw
      : resolveSPMNormKey('escolar_5_12', 84, 'hogar');

  return scoreSingleSPMScaleRaw(formKey, scaleKey, raw);
}

// Pre-seeded evaluation for Wagner (Escolar 5-12) and Miranda
export const DEFAULT_SPM_EVALUATIONS: Record<string, SPMEvaluationRecord> = {
  patient_wagner_vasquez: {
    id: 'spm_eval_wagner_01',
    patientId: 'patient_wagner_vasquez',
    patientName: 'Wagner Amir Vásquez Venegas',
    ageMonths: 116, // 9 años y 8 meses
    ageCategory: 'escolar_5_12',
    formTitle: 'SPM Escolar (5 a 12 años)',
    formContext: 'Hogar / Padres',
    evaluationDate: '2024-09-24',
    evaluatorName: 'Familia de Wagner',
    evaluatorRole: 'Padres / Hogar',
    includeInReport: true,
    notes: 'Completado por los padres. Se observan reactividades elevadas al tacto y conciencia corporal.',
    responses: {},
    scales: {
      vis: { raw: 16, tScore: 61, range: 'Dificultades Moderadas (60-69)', interpretation: 'Dificultades moderadas de filtrado visual.' },
      hea: { raw: 14, tScore: 50, range: 'Típico (40-59)', interpretation: 'Respuesta auditiva típica.' },
      tou: { raw: 22, tScore: 63, range: 'Dificultades Moderadas (60-69)', interpretation: 'Reactividad táctil con rechazo a texturas.' },
      ts: { raw: 13, tScore: 48, range: 'Típico (40-59)', interpretation: 'Rango típico en gusto y olfato.' },
      bod: { raw: 25, tScore: 67, range: 'Dificultades Moderadas (60-69)', interpretation: 'Desafíos en graduación de fuerza y propiocepción.' },
      bal: { raw: 21, tScore: 62, range: 'Dificultades Moderadas (60-69)', interpretation: 'Inseguridad en equilibrio dinámico.' },
      st: { raw: 98, tScore: 62, range: 'Dificultades Moderadas (60-69)', interpretation: 'Puntuación total que refleja necesidad de apoyo.' },
      pln: { raw: 21, tScore: 61, range: 'Dificultades Moderadas (60-69)', interpretation: 'Desafíos leves en planificación de secuencias motoras.' },
      soc: { raw: 22, tScore: 62, range: 'Dificultades Moderadas (60-69)', interpretation: 'Interacción social que requiere mediación del adulto.' }
    }
  },
  patient_mauro_mora: {
    id: 'spm_eval_mauro_01',
    patientId: 'patient_mauro_mora',
    patientName: 'Mauro Valentino Mora Cofre',
    ageMonths: 4,
    ageCategory: 'bebes_4_9',
    formTitle: 'SPM-2 Bebés (4 a 9 meses)',
    formContext: 'Hogar / Padres',
    evaluationDate: '2024-06-06',
    evaluatorName: 'Padres de Mauro',
    evaluatorRole: 'Padres / Cuidadores',
    includeInReport: true,
    notes: 'Lactante de 4 meses evaluado con SPM-2 Bebés. Destaca adecuado tono y vínculo con ligera preferencia postural derecha.',
    responses: {},
    scales: {
      vis: { raw: 14, tScore: 48, range: 'Típico (40-59)', interpretation: 'Seguimiento visual simétrico adecuado.' },
      hea: { raw: 12, tScore: 47, range: 'Típico (40-59)', interpretation: 'Respuesta auditiva a la voz materna normal.' },
      tou: { raw: 13, tScore: 49, range: 'Típico (40-59)', interpretation: 'Acepta contacto corporal y masoterapia.' },
      ts: { raw: 11, tScore: 46, range: 'Típico (40-59)', interpretation: 'Buena succión y deglución.' },
      bod: { raw: 15, tScore: 52, range: 'Típico (40-59)', interpretation: 'Conciencia corporal acorde al trimestre.' },
      bal: { raw: 18, tScore: 55, range: 'Típico (40-59)', interpretation: 'Control cefálico en proceso de consolidación.' },
      st: { raw: 83, tScore: 50, range: 'Típico (40-59)', interpretation: 'Desempeño global armónico.' },
      pln: { raw: 14, tScore: 48, range: 'Típico (40-59)', interpretation: 'Intentos tempranos de alcance y exploración.' },
      soc: { raw: 12, tScore: 45, range: 'Típico (40-59)', interpretation: 'Excelente sonrisa social y contacto visual.' }
    }
  }
};

export function buildSPMDocId(
  patientId: string,
  ageCategory: SPMAgeCategory,
  formContext: string,
  evaluationDate: string
): string {
  const safePid = sanitizeDocId(patientId, 'patient');
  const safeCat = sanitizeDocId(ageCategory, 'cat');
  const safeCtx = sanitizeDocId(formContext.toLowerCase().replace(/[^a-z0-9]+/g, '_'), 'ctx');
  const safeDate = sanitizeDocId((evaluationDate || new Date().toISOString().slice(0, 10)).slice(0, 10), 'date');
  return `${safePid}__${safeCat}__${safeCtx}__${safeDate}`;
}

export function isSPMEvaluationPopulated(record?: SPMEvaluationRecord | null): boolean {
  if (!record) return false;
  const responseCount = record.responses ? Object.keys(record.responses).length : 0;
  if (responseCount > 0) return true;
  if (!record.scales) return false;
  return Object.values(record.scales).some(
    (s) => Boolean(s && (typeof s.raw === 'number' && s.raw > 0) && typeof s.tScore === 'number')
  );
}

export const spmEvaluationService = {
  /**
   * Load ALL saved SPM evaluation records from Firestore (sorted newest first)
   */
  async loadSPMEvaluationRecords(userId?: string): Promise<SPMEvaluationRecord[]> {
    try {
      const currentUid = userId || auth.currentUser?.uid;
      if (currentUid) {
        const colRef = collection(db, 'users', currentUid, 'spmEvaluations');
        const snap = await getDocs(colRef);
        const list: SPMEvaluationRecord[] = [];
        snap.forEach(docSnap => {
          const data = docSnap.data() as SPMEvaluationRecord;
          if (data && (data.patientId || docSnap.id)) {
            list.push({
              ...data,
              id: data.id || docSnap.id,
              patientId: data.patientId || docSnap.id
            });
          }
        });
        list.sort((a, b) => {
          const dateCmp = (b.evaluationDate || '').localeCompare(a.evaluationDate || '');
          if (dateCmp !== 0) return dateCmp;
          return (b.updatedAt || '').localeCompare(a.updatedAt || '');
        });
        localStorage.setItem(LOCAL_STORAGE_SPM_KEY, JSON.stringify(list));
        return list;
      }

      const cached = localStorage.getItem(LOCAL_STORAGE_SPM_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
        if (parsed && typeof parsed === 'object') return Object.values(parsed);
      }

      return [];
    } catch (err) {
      reportFirebaseErrorToUI('Error al cargar evaluaciones SPM desde Firebase Firestore.', err);
      throw err;
    }
  },

  /**
   * Load all SPM records belonging to one patient
   */
  async loadSPMEvaluationsForPatient(
    patientId: string,
    userId?: string
  ): Promise<SPMEvaluationRecord[]> {
    const all = await this.loadSPMEvaluationRecords(userId);
    return all.filter(r => r.patientId === patientId);
  },

  /**
   * Load latest SPM evaluation per patient (legacy convenience map keyed by patientId)
   */
  async loadSPMEvaluations(userId?: string): Promise<Record<string, SPMEvaluationRecord>> {
    try {
      const records = await this.loadSPMEvaluationRecords(userId);
      const result: Record<string, SPMEvaluationRecord> = {};
      for (const rec of records) {
        if (!rec.patientId) continue;
        // records are already sorted newest first; keep the newest populated or first record per patient
        if (!result[rec.patientId]) {
          result[rec.patientId] = rec;
        }
      }
      return result;
    } catch {
      return {};
    }
  },

  /**
   * Save an SPM evaluation keyed by patient + form + context + evaluationDate
   */
  async saveSPMEvaluation(
    evaluation: SPMEvaluationRecord,
    userId?: string
  ): Promise<SPMEvaluationRecord> {
    const currentUid = userId || auth.currentUser?.uid;
    if (!currentUid) {
      reportFirebaseErrorToUI('No se puede guardar la evaluación SPM: usuario no autenticado en Firebase.');
      throw new Error('Usuario no autenticado en Firebase.');
    }

    const pid = sanitizeDocId(evaluation.patientId, 'patient');
    const evalDate = (evaluation.evaluationDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const docId = evaluation.id && evaluation.id.includes('__')
      ? sanitizeDocId(evaluation.id, 'spm')
      : buildSPMDocId(pid, evaluation.ageCategory, evaluation.formContext, evalDate);

    const cleanEval = sanitizeForFirestore({
      ...evaluation,
      id: docId,
      patientId: pid,
      evaluationDate: evalDate,
      userId: currentUid,
      updatedAt: new Date().toISOString()
    });

    try {
      const docRef = doc(db, 'users', currentUid, 'spmEvaluations', docId);
      await setDoc(docRef, cleanEval, { merge: true });
    } catch (fsErr) {
      reportFirebaseErrorToUI('Error al guardar evaluación SPM en Firebase Firestore.', fsErr);
      throw fsErr;
    }

    await this.loadSPMEvaluationRecords(currentUid).catch(() => []);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kinesfera_spm_updated', { detail: cleanEval }));
    }

    return cleanEval;
  },

  /**
   * Delete a specific SPM evaluation by record ID (or patientId for legacy docs)
   */
  async deleteSPMEvaluation(docIdOrPatientId: string, userId?: string): Promise<boolean> {
    const currentUid = userId || auth.currentUser?.uid;
    if (!currentUid) {
      reportFirebaseErrorToUI('No se puede eliminar la evaluación SPM: usuario no autenticado.');
      throw new Error('Usuario no autenticado en Firebase.');
    }
    const targetId = sanitizeDocId(docIdOrPatientId, 'spm');
    try {
      const docRef = doc(db, 'users', currentUid, 'spmEvaluations', targetId);
      await deleteDoc(docRef);
    } catch (err) {
      reportFirebaseErrorToUI('Error al eliminar evaluación SPM en Firestore.', err);
      throw err;
    }

    await this.loadSPMEvaluationRecords(currentUid).catch(() => []);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kinesfera_spm_updated'));
    }

    return true;
  }
};

