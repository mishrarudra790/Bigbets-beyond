import type { ClientSession } from 'mongoose';
import type { Request } from 'express';
import { ConsentRecord, POLICY_TYPES, Policy, PolicyType } from '../models';
import { AppError } from '../utils';
import { DEFAULT_POLICIES } from './policyDefaults';

/** Creates version 1 of any policy that does not exist yet. Safe to call repeatedly. */
async function ensurePolicies() {
  if ((await Policy.distinct('type')).length === POLICY_TYPES.length) return;
  await Promise.all(
    POLICY_TYPES.map((type) =>
      Policy.updateOne(
        { type, version: 1 },
        { $setOnInsert: { ...DEFAULT_POLICIES[type], type, version: 1, isDefault: true } },
        { upsert: true },
      ),
    ),
  );
}

export const currentPolicy = async (type: PolicyType) => {
  await ensurePolicies();
  return (await Policy.findOne({ type }).sort({ version: -1 }))!;
};

/** The oldest version a participant may have accepted without being asked again. */
async function requiredVersion(type: PolicyType) {
  const latest = await Policy.findOne({ type, requiresReacceptance: true }).sort({ version: -1 });
  return latest?.version ?? 1;
}

type Consented = { consent?: { termsVersion?: number | null; privacyVersion?: number | null } | null };

export async function needsAcceptance(reg: Consented) {
  const [terms, privacy] = await Promise.all([requiredVersion('terms'), requiredVersion('privacy')]);
  return (reg.consent?.termsVersion ?? 0) < terms || (reg.consent?.privacyVersion ?? 0) < privacy;
}

export async function assertConsent(reg: Consented) {
  if (await needsAcceptance(reg)) {
    throw new AppError(403, 'Please accept the current Terms & Conditions and Privacy Policy on your booking page', 'CONSENT_REQUIRED');
  }
}

/** The versions being accepted must be the ones now published, so we know what the person was shown. */
export async function assertCurrentVersions(termsVersion: number, privacyVersion: number) {
  const [terms, privacy] = await Promise.all([currentPolicy('terms'), currentPolicy('privacy')]);
  if (terms.version !== termsVersion || privacy.version !== privacyVersion) {
    throw new AppError(409, 'Our policies were just updated. Please review them and accept again.', 'POLICY_UPDATED');
  }
}

export interface ConsentChoice {
  termsVersion: number;
  privacyVersion: number;
  communication: boolean;
  recording: boolean;
}

export const requestMeta = (req: Request) => ({ ip: req.ip, userAgent: (req.get('user-agent') ?? '').slice(0, 300) });

/** Appends to the audit trail. Records are never updated or deleted by the application. */
export async function recordConsent(
  reg: { _id: unknown; registrationId: string; email: string },
  choice: ConsentChoice,
  action: 'registration' | 'reacceptance' | 'preferences_update',
  meta: { ip?: string; userAgent?: string },
  session?: ClientSession,
) {
  await ConsentRecord.create(
    [{
      userId: reg._id,
      registrationId: reg.registrationId,
      email: reg.email,
      termsVersion: choice.termsVersion,
      privacyVersion: choice.privacyVersion,
      communicationConsent: choice.communication,
      recordingConsent: choice.recording,
      action,
      acceptedAt: new Date(),
      ...meta,
    }],
    { session },
  );
}
