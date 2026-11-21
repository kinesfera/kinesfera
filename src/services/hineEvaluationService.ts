import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc
} from 'firebase/firestore';
import { db, auth } from './firebase';
import { HammersmithHINE, HineEvaluationRecord } from '../types';
import { evaluateHINE } from '../utils/hineHelper';
import { OperationType, sanitizeDocId, sanitizeForFirestore, handleFirestoreError } from './firebaseClinicalService';

function getActiveUid(explicitUserId?: string): string {
  const uid = auth.currentUser?.uid || explicitUserId;
  if (!uid) {
    throw new Error('Sesión no autenticada en Firebase. Inicie sesión antes de acceder a evaluaciones HINE.');
  }
  return uid;
}

export function buildHineDocId(patientId: string, evaluationDate: string): string {
  const safePatient = sanitizeDocId(patientId);
  const safeDate = sanitizeDocId(evaluationDate || new Date().toISOString().split('T')[0]);
  return `${safePatient}__${safeDate}`;
}

export async function loadAllHineEvaluations(userId?: string): Promise<HineEvaluationRecord[]> {
  const uid = auth.currentUser?.uid || userId;
  if (!uid) return [];
  try {
    const colRef = collection(db, 'users', uid, 'hineEvaluations');
    const snap = await getDocs(colRef);
    const list: HineEvaluationRecord[] = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() as HineEvaluationRecord;
      if (data && data.patientId) {
        list.push({ ...data, id: data.id || docSnap.id });
      }
    });
    return list.sort((a, b) => (b.evaluationDate || '').localeCompare(a.evaluationDate || ''));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/hineEvaluations`);
    throw err;
  }
}

export async function loadHineEvaluationsForPatient(
  patientId: string,
  userId?: string
): Promise<HineEvaluationRecord[]> {
  if (!patientId) return [];
  const all = await loadAllHineEvaluations(userId);
  return all
    .filter((rec) => rec.patientId === patientId)
    .sort((a, b) => (b.evaluationDate || '').localeCompare(a.evaluationDate || ''));
}

export async function saveHineEvaluation(
  patientId: string,
  evaluationDate: string,
  hine: HammersmithHINE,
  userId?: string
): Promise<HineEvaluationRecord> {
  const uid = getActiveUid(userId);
  const dateStr = (evaluationDate || hine.evaluationDate || new Date().toISOString().split('T')[0]).slice(0, 10);
  const recordId = buildHineDocId(patientId, dateStr);
  const summary = evaluateHINE(hine);

  const normalizedHine: HammersmithHINE = {
    ...hine,
    id: recordId,
    patientId,
    evaluationDate: dateStr,
    cranialNervesScore: summary.sections.cranialNerves.score ?? undefined,
    postureScore: summary.sections.posture.score ?? undefined,
    movementsScore: summary.sections.movements.score ?? undefined,
    toneScore: summary.sections.tone.score ?? undefined,
    reflexesAndReactionsScore: summary.sections.reflexesAndReactions.score ?? undefined,
    globalScore: summary.totalScore ?? undefined,
    updatedAt: new Date().toISOString()
  };

  // No guardar legPosture como legsSupineProne duplicado en nuevos registros
  delete (normalizedHine as Partial<HammersmithHINE>).legsSupineProne;

  const record: HineEvaluationRecord = {
    id: recordId,
    patientId,
    evaluationDate: dateStr,
    hine: normalizedHine,
    isComplete: summary.isComplete,
    answeredItems: summary.answeredItems,
    totalScore: summary.totalScore,
    updatedAt: new Date().toISOString()
  };

  try {
    const docRef = doc(db, 'users', uid, 'hineEvaluations', recordId);
    await setDoc(docRef, sanitizeForFirestore(record), { merge: true });
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/hineEvaluations/${recordId}`);
    throw err;
  }
}

export async function deleteHineEvaluation(recordId: string, userId?: string): Promise<void> {
  const uid = getActiveUid(userId);
  const safeId = sanitizeDocId(recordId);
  try {
    const docRef = doc(db, 'users', uid, 'hineEvaluations', safeId);
    await deleteDoc(docRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/hineEvaluations/${safeId}`);
    throw err;
  }
}
