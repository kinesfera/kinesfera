// Re-export centralizado: la definición real vive en ./api/_lib/aiHelper.ts
// para que Vercel compile y empaquete toda la capa de IA dentro de /api.
export * from './api/_lib/aiHelper.js';
