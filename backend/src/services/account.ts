import bcrypt from 'bcrypt';
import type { Request } from 'express';
import { BCRYPT_ROUNDS } from '../controllers/auth';
import { Account, Registration } from '../models';
import { AppError } from '../utils';
import { logSecurity } from './security';

// One email, one password, for the summit and for temporary events. A summit booking's password comes first.

const LOCK_AFTER = 5;
// Compared against when there is no account, so timing does not reveal which emails are registered.
export const NO_ACCOUNT_HASH = bcrypt.hashSync('no-such-participant', BCRYPT_ROUNDS);

export async function findAccount(email: string) {
  const reg = await Registration.findOne({ email }).sort({ active: -1, createdAt: -1 }).select('+passwordHash +failedLogins +lockedUntil');
  if (reg?.passwordHash) return { reg, account: null };
  const account = await Account.findOne({ email }).select('+passwordHash +failedLogins +lockedUntil');
  return { reg, account: account?.passwordHash ? account : null };
}

/** Checks the password, slowing down guessing: five wrong tries lock the account for 15 minutes, then longer. */
export async function checkPassword(req: Request, email: string, password: string) {
  const { reg, account } = await findAccount(email);
  const holder = reg?.passwordHash ? reg : account;
  if (holder?.lockedUntil && holder.lockedUntil > new Date()) {
    const mins = Math.ceil((holder.lockedUntil.getTime() - Date.now()) / 60000);
    throw new AppError(429, `Too many incorrect attempts. Try again in ${mins} minute${mins > 1 ? 's' : ''}, or reset your password.`, 'ACCOUNT_LOCKED');
  }
  const valid = await bcrypt.compare(password, holder?.passwordHash ?? NO_ACCOUNT_HASH);
  const save = (set: object) => (reg?.passwordHash ? Registration.updateOne({ _id: reg._id }, { $set: set }) : Account.updateOne({ _id: account!._id }, { $set: set }));
  if (!holder || !valid) {
    await logSecurity('login_failed', { req, reg, email });
    if (holder) {
      const failed = (holder.failedLogins ?? 0) + 1;
      const lock = failed % LOCK_AFTER === 0 ? new Date(Date.now() + Math.min(24 * 60, 15 * 2 ** (failed / LOCK_AFTER - 1)) * 60_000) : null;
      await save({ failedLogins: failed, ...(lock ? { lockedUntil: lock } : {}) });
      if (lock) await logSecurity('login_locked', { req, reg, email, detail: { failed } });
    }
    throw new AppError(401, 'Incorrect email or password', 'INVALID_CREDENTIALS');
  }
  await save({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date(), ...(reg?.passwordHash ? { lastLoginIp: req.ip ?? '' } : {}) });
  return { reg: reg?.passwordHash ? reg : null, account };
}

/** Signing up with an email that already has an account needs that account's password. */
export async function requireSamePassword(req: Request, email: string, password: string) {
  try {
    await checkPassword(req, email, password);
  } catch (err) {
    if (err instanceof AppError && err.code === 'INVALID_CREDENTIALS') {
      throw new AppError(409, 'This email already has an account. Enter that account\u2019s password, or use \u201cForgot your password?\u201d on the login page.', 'ACCOUNT_EXISTS');
    }
    throw err;
  }
}
