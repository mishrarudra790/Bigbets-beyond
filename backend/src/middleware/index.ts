import type { ErrorRequestHandler, Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { ZodError, ZodTypeAny } from 'zod';
import { env, isProd } from '../config/env';
import { Admin, AuditLog, Role } from '../models';
import { AppError, handler, safeEqual } from '../utils';

export const COOKIE = 'summit_admin';

export interface AdminContext {
  id: string;
  name: string;
  email: string;
  role: Role;
  csrf: string;
}
declare global {
  namespace Express {
    interface Request {
      admin?: AdminContext;
    }
  }
}

export async function readAdmin(req: Request): Promise<AdminContext | null> {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  try {
    const claims = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as { sub: string; v: number; csrf: string };
    const admin = await Admin.findById(claims.sub);
    if (!admin || admin.tokenVersion !== claims.v) return null;
    return { id: admin.id, name: admin.name, email: admin.email, role: admin.role as Role, csrf: claims.csrf };
  } catch {
    return null;
  }
}

/** Requires a valid session and, if given, one of the roles. superadmin always passes. */
export const requireAdmin = (...roles: Role[]): RequestHandler =>
  handler(async (req, _res, next) => {
    const admin = await readAdmin(req);
    if (!admin) throw new AppError(401, 'Please sign in', 'UNAUTHENTICATED');
    if (roles.length && admin.role !== 'superadmin' && !roles.includes(admin.role)) {
      throw new AppError(403, 'Your role does not allow this action', 'FORBIDDEN');
    }
    // CSRF: the header value must match the one sealed inside the signed cookie.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !safeEqual(req.get('x-csrf-token') ?? '', admin.csrf)) {
      throw new AppError(403, 'Security token missing or invalid. Reload and try again.', 'CSRF');
    }
    req.admin = admin;
    next();
  });

export const validate = (schema: ZodTypeAny, source: 'body' | 'query' | 'params' = 'body'): RequestHandler => (req, _res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) return next(result.error);
  req[source] = result.data;
  next();
};

export const objectIdParam: RequestHandler = (req, _res, next) => {
  next(/^[a-f0-9]{24}$/i.test(req.params.id) ? undefined : new AppError(400, 'Invalid id', 'INVALID_ID'));
};

export const audit = (req: Request, action: string, target = '', detail?: unknown) =>
  AuditLog.create({ adminId: req.admin?.id, adminEmail: req.admin?.email, action, target, detail, ip: req.ip });

export const limiter = (max: number, minutes = 15) =>
  rateLimit({
    windowMs: minutes * 60_000,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again later.' } },
  });

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  let status = 500;
  let code = 'INTERNAL';
  let message = 'Something went wrong';
  let details: unknown;

  if (err instanceof AppError) ({ status, code, message, details } = err);
  else if (err instanceof ZodError) {
    status = 422;
    code = 'VALIDATION';
    message = 'Please check the highlighted fields';
    details = err.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
  } else if (err?.code === 11000) {
    status = 409;
    code = 'DUPLICATE';
    message = 'A record with these details already exists';
  } else if (err?.type === 'entity.parse.failed' || err?.name === 'CastError') {
    status = 400;
    code = 'BAD_REQUEST';
    message = 'Malformed request';
  } else if (err?.name === 'MulterError' || err?.type === 'entity.too.large') {
    status = 413;
    code = 'TOO_LARGE';
    message = 'The upload is too large';
  } else {
    console.error(err);
    if (!isProd) details = String(err?.message ?? err);
  }
  res.status(status).json({ success: false, error: { code, message, details } });
};
