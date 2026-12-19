import type { Request } from 'express';
import { Registration, Table } from '../models';
import { audit } from '../middleware';
import { isConfirmed } from '../services/booking';
import { assertConsent } from '../services/legal';
import { passAllows } from '../services/passes';
import { AppError, handler, notFound, ok } from '../utils';
import { tokenValid } from '../services/security';

/** Only a logged-in participant with a confirmed registration may see or join tables. */
async function requireParticipant(req: Request) {
  const id = req.get('x-registration-id') ?? '';
  const token = req.get('x-access-token') ?? '';
  const found = id && token ? await Registration.findOne({ registrationId: id }) : null;
  const reg = found && tokenValid(id, token, found.tokenEpoch ?? 0) ? found : null;
  if (!reg) throw new AppError(401, 'Please log in to visit the virtual rooms', 'UNAUTHENTICATED');
  if (!isConfirmed(reg)) throw new AppError(403, 'Your booking is not confirmed', 'NOT_ELIGIBLE');
  if (!(await passAllows(reg, 'experts'))) throw new AppError(403, 'Your pass does not include expert tables', 'NOT_ELIGIBLE');
  await assertConsent(reg);
}

const sort = { order: 1, createdAt: 1 } as const;

export const listTables = handler(async (req, res) => {
  await requireParticipant(req);
  const tables = await Table.find({ enabled: true }).sort(sort);
  // The meeting link itself is withheld until the participant chooses a table.
  ok(res, tables.map((t) => ({ _id: t._id, name: t.name, designation: t.designation, organization: t.organization, description: t.description, image: t.image, open: Boolean(t.meetingUrl) })));
});

export const joinTable = handler(async (req, res) => {
  await requireParticipant(req);
  const table = await Table.findOne({ _id: req.params.id, enabled: true });
  if (!table) throw notFound('Table');
  if (!table.meetingUrl) throw new AppError(409, 'The link for this table has not been published yet', 'NO_LINK');
  ok(res, { meetingUrl: table.meetingUrl });
});

export const listAllTables = handler(async (_req, res) => ok(res, await Table.find().sort(sort)));

export const createTable = handler(async (req, res) => {
  const table = await Table.create(req.body);
  await audit(req, 'table.create', table.id, { name: table.name });
  ok(res, table, 201);
});

export const updateTable = handler(async (req, res) => {
  const table = await Table.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!table) throw notFound('Table');
  await audit(req, 'table.update', table.id, { name: table.name });
  ok(res, table);
});

export const deleteTable = handler(async (req, res) => {
  const table = await Table.findByIdAndDelete(req.params.id);
  if (!table) throw notFound('Table');
  await audit(req, 'table.delete', table.id, { name: table.name });
  ok(res, { deleted: true });
});
