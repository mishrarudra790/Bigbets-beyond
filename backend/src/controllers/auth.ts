import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import type { CookieOptions } from 'express';
import { env, isProd } from '../config/env';
import { Admin } from '../models';
import { audit, COOKIE, readAdmin } from '../middleware';
import { sendMail } from '../services/email';
import { AppError, clientUrls, handler, ok, randomToken, sha256 } from '../utils';

export const BCRYPT_ROUNDS = env.NODE_ENV === 'test' ? 4 : 12;
// Compared against when the email is unknown so response timing does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProd || env.COOKIE_SAMESITE === 'none',
  sameSite: env.COOKIE_SAMESITE,
  path: '/',
};

export const login = handler(async (req, res) => {
  const { email, password } = req.body;
  const admin = await Admin.findOne({ email });
  const valid = await bcrypt.compare(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !valid) throw new AppError(401, 'Incorrect email or password', 'INVALID_CREDENTIALS');

  const csrf = randomToken(24);
  const token = jwt.sign({ sub: admin.id, v: admin.tokenVersion, csrf }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
  res.cookie(COOKIE, token, { ...cookieOptions, maxAge: 8 * 3600_000 });
  req.admin = { id: admin.id, email: admin.email, name: admin.name, role: admin.role as any, csrf };
  await audit(req, 'auth.login');
  ok(res, { name: admin.name, email: admin.email, role: admin.role, csrfToken: csrf });
});

export const logout = handler(async (req, res) => {
  // Bumping the version invalidates the token server-side, not just in this browser.
  await Admin.updateOne({ _id: req.admin!.id }, { $inc: { tokenVersion: 1 } });
  res.clearCookie(COOKIE, cookieOptions);
  await audit(req, 'auth.logout');
  ok(res, { loggedOut: true });
});

export const me = handler(async (req, res) => {
  const admin = await readAdmin(req);
  if (!admin) throw new AppError(401, 'Please sign in', 'UNAUTHENTICATED');
  ok(res, { name: admin.name, email: admin.email, role: admin.role, csrfToken: admin.csrf });
});

export const forgotPassword = handler(async (req, res) => {
  const admin = await Admin.findOne({ email: req.body.email });
  if (admin) {
    const token = randomToken(32);
    admin.resetTokenHash = sha256(token);
    admin.resetTokenExpires = new Date(Date.now() + 30 * 60_000);
    await admin.save();
    await sendMail(admin.email, 'password_reset', 'Reset your admin password', {
      title: 'Password reset',
      paragraphs: ['Use the button below within 30 minutes. If you did not ask for this, ignore this email.'],
      button: { label: 'Reset password', url: `${clientUrls[0]}/admin/reset-password#token=${token}` },
    });
  }
  ok(res, { message: 'If that account exists, a reset link has been sent.' });
});

export const resetPassword = handler(async (req, res) => {
  const passwordHash = await bcrypt.hash(req.body.password, BCRYPT_ROUNDS);
  const admin = await Admin.findOneAndUpdate(
    { resetTokenHash: sha256(req.body.token), resetTokenExpires: { $gt: new Date() } },
    { passwordHash, $unset: { resetTokenHash: 1, resetTokenExpires: 1 }, $inc: { tokenVersion: 1 } },
  );
  if (!admin) throw new AppError(400, 'This reset link is invalid or has expired', 'INVALID_TOKEN');
  ok(res, { message: 'Password updated. You can now sign in.' });
});
